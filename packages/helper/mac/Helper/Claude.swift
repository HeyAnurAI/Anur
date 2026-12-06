// A turn of the person's own Claude Code, as installed and signed in by them,
// at full power (32.5): their own tools, connectors, settings and skills, the
// map's tools beside them, and the mode they picked on the page deciding what
// asks first. What would ask is relayed to the page (32.6).
import Foundation

enum TurnEvent { case message, text(String), step(id: String, title: String, status: String) }
enum TurnEnd { case done, stopped, noSession, error(String) }

/// A run that emails, posts or builds can take a while; one that waits on the person, longer.
private let TURN_S = 30.0 * 60
private let SIGN_IN_S = 5.0 * 60
let work = DispatchQueue(label: "anur.connect.agent", attributes: .concurrent)

/// Runs a program to its end, off the main queue; nil when it couldn't start.
func capture(_ file: String, _ args: [String], env: [String: String]? = nil, timeout: Double) -> (status: Int32, out: String)? {
  let process = Process()
  process.executableURL = URL(fileURLWithPath: file)
  process.arguments = args
  if let env { process.environment = env }
  let out = Pipe()
  process.standardOutput = out
  process.standardError = FileHandle.nullDevice
  process.standardInput = FileHandle.nullDevice
  do { try process.run() } catch { return nil }
  let limit = DispatchWorkItem { if process.isRunning { process.terminate() } }
  work.asyncAfter(deadline: .now() + timeout, execute: limit)
  let data = out.fileHandleForReading.readDataToEndOfFile()
  process.waitUntilExit()
  limit.cancel()
  return (process.terminationStatus, String(decoding: data, as: UTF8.self))
}

/// The PATH the person's login shell sets: an app opened from Finder has no terminal's.
func loginPath() -> String {
  let env = ProcessInfo.processInfo.environment
  let shell = env["SHELL"] ?? "/bin/zsh"
  if let run = capture(shell, ["-ilc", "printf \"__ANUR__%s__ANUR__\" \"$PATH\""], timeout: 8),
    let start = run.out.range(of: "__ANUR__"),
    let end = run.out.range(of: "__ANUR__", range: start.upperBound..<run.out.endIndex),
    start.upperBound < end.lowerBound
  {
    return String(run.out[start.upperBound..<end.lowerBound])
  }
  return env["PATH"] ?? "/usr/bin:/bin"
}

/// Where `claude` is, or nil when it isn't installed.
func findClaude(_ pathEnv: String) -> String? {
  let fm = FileManager.default
  if let forced = ProcessInfo.processInfo.environment["ANUR_CLAUDE"] {
    return fm.isExecutableFile(atPath: forced) ? forced : nil
  }
  let home = fm.homeDirectoryForCurrentUser.path
  let candidates =
    pathEnv.split(separator: ":").map { "\($0)/claude" } + [
      "\(home)/.local/bin/claude", "\(home)/.claude/local/claude", "/opt/homebrew/bin/claude", "/usr/local/bin/claude",
    ]
  return candidates.first { fm.isExecutableFile(atPath: $0) }
}

/// A helper started from inside another agent's session mustn't be taken for part of it.
func agentEnv(_ env: [String: String], path: String?) -> [String: String] {
  var out = env.filter { !$0.key.hasPrefix("CLAUDE") || $0.key == "CLAUDE_CONFIG_DIR" }
  if let path { out["PATH"] = path }
  out["CLAUDE_CODE_DISABLE_AUTO_MEMORY"] = "1"
  return out
}

/// The modes the page may pick, as Claude Code's `--permission-mode` names them.
let MODES: Set<String> = ["default", "acceptEdits", "plan", "auto", "bypassPermissions"]

func turnArgs(session: String, resume: Bool, mcpFile: String, mode: String, model: String?, effort: String? = nil, shared: Shared) -> [String] {
  let mapTools = shared.toolNames.filter { $0 != shared.permissionTool }.map { "mcp__\(shared.server)__\($0)" }
  var args: [String] = ["-p"] + (resume ? ["--resume", session] : ["--session-id", session])
  args += [
    "--output-format", "stream-json", "--verbose", "--include-partial-messages",
    // The map's own tools never ask: they change only the map, which ⌘Z takes back.
    "--allowedTools", mapTools.joined(separator: ","),
    "--permission-mode", MODES.contains(mode) ? mode : "default",
    "--permission-prompt-tool", "mcp__\(shared.server)__\(shared.permissionTool)",
    "--mcp-config", mcpFile,
    "--append-system-prompt", shared.system,
  ]
  if mode == "bypassPermissions" { args.append("--allow-dangerously-skip-permissions") }
  if let model { args += ["--model", model] }
  if let effort { args += ["--effort", effort] }
  return args
}

/// Claude Code's own models and default mode, as it tells any client that asks: no turn, no tokens.
func agentChoices(_ command: String, env: [String: String], cwd: URL) -> (models: [[String: Any]], mode: String?)? {
  let process = Process()
  process.executableURL = URL(fileURLWithPath: command)
  process.arguments = ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose"]
  process.environment = env
  process.currentDirectoryURL = cwd
  let input = Pipe(), output = Pipe()
  process.standardInput = input
  process.standardOutput = output
  process.standardError = FileHandle.nullDevice
  do { try process.run() } catch { return nil }
  let limit = DispatchWorkItem { if process.isRunning { process.terminate() } }
  work.asyncAfter(deadline: .now() + 15, execute: limit)
  defer {
    limit.cancel()
    try? input.fileHandleForWriting.close()
    if process.isRunning { process.terminate() }
  }
  let ask = #"{"type":"control_request","request_id":"anur","request":{"subtype":"initialize"}}"#
  input.fileHandleForWriting.write(Data((ask + "\n").utf8))
  let reader = output.fileHandleForReading
  var pending = Data()
  while true {
    let data = reader.availableData
    if data.isEmpty { return nil }
    pending.append(data)
    while let nl = pending.firstIndex(of: 0x0A) {
      let line = pending.subdata(in: pending.startIndex..<nl)
      pending.removeSubrange(pending.startIndex...nl)
      guard let said = try? JSONSerialization.jsonObject(with: line) as? [String: Any],
        said["type"] as? String == "control_response",
        let reply = (said["response"] as? [String: Any])?["response"] as? [String: Any]
      else { continue }
      // Its main list, as its own /model shows first; older models stay out.
      let models = (reply["models"] as? [[String: Any]] ?? []).compactMap { m -> [String: Any]? in
        guard m["overflow"] as? Bool != true, let value = m["value"] as? String, let name = m["displayName"] as? String else { return nil }
        var out: [String: Any] = ["value": value, "name": name, "description": m["description"] as? String ?? ""]
        // Its effort levels, lowest first, as its own /model offers them.
        if m["supportsEffort"] as? Bool == true, let efforts = m["supportedEffortLevels"] as? [String], !efforts.isEmpty {
          out["efforts"] = efforts
        }
        return out
      }
      let mode = (reply["current_permission_mode"] as? String).flatMap { MODES.contains($0) ? $0 : nil }
      return (models, mode)
    }
  }
}

/// A step as the page names it: a connector's tool by its own name, a file by its name.
func stepTitle(_ name: String, _ input: [String: Any]) -> String {
  let str = { (k: String) in (input[k] as? String).map { $0.trimmingCharacters(in: .whitespacesAndNewlines) } ?? "" }
  let file = { (URL(fileURLWithPath: str("file_path")).lastPathComponent) }
  switch name {
  case "Bash": return str("description").isEmpty ? "Running a command" : String(str("description").prefix(80))
  case "Read", "Write", "Edit", "MultiEdit": return str("file_path").isEmpty ? name : "\(name) \(file())"
  case "WebFetch": return "Fetch \(URL(string: str("url"))?.host ?? "a page")"
  case "WebSearch": return "Search \(str("query").prefix(60))"
  case "Grep", "Glob": return "Search files"
  default: return name
  }
}

enum Line { case event(TurnEvent), events([TurnEvent]), end(String?) }

/// One line of stream-json, as what the page shows or how the turn ended.
func readLine(_ line: String) -> Line? {
  guard let j = try? JSONSerialization.jsonObject(with: Data(line.utf8)) as? [String: Any], let type = j["type"] as? String else { return nil }
  if type == "result" {
    guard j["is_error"] as? Bool == true else { return .end(nil) }
    let errors = (j["errors"] as? [String])?.joined(separator: " ") ?? ""
    let result = j["result"] as? String ?? ""
    return .end(!errors.isEmpty ? errors : !result.isEmpty ? result : "Claude Code stopped with an error.")
  }
  // The agent's own steps, from whole messages; a subagent's stay inside its step.
  if (type == "assistant" || type == "user"), (j["parent_tool_use_id"] as? String) == nil,
    let content = (j["message"] as? [String: Any])?["content"] as? [[String: Any]]
  {
    let steps: [TurnEvent] = content.compactMap { block in
      if block["type"] as? String == "tool_use", let id = block["id"] as? String, let name = block["name"] as? String {
        return .step(id: id, title: stepTitle(name, block["input"] as? [String: Any] ?? [:]), status: "running")
      }
      if block["type"] as? String == "tool_result", let id = block["tool_use_id"] as? String {
        return .step(id: id, title: "", status: block["is_error"] as? Bool == true ? "failed" : "completed")
      }
      return nil
    }
    return steps.isEmpty ? nil : .events(steps)
  }
  guard type == "stream_event", (j["parent_tool_use_id"] as? String) == nil, let event = j["event"] as? [String: Any] else { return nil }
  if event["type"] as? String == "message_start" { return .event(.message) }
  if event["type"] as? String == "content_block_delta", let text = (event["delta"] as? [String: Any])?["text"] as? String, !text.isEmpty {
    return .event(.text(text))
  }
  return nil
}

final class Running {
  fileprivate var process: Process?
  fileprivate(set) var stopped = false
  func stop() {
    guard !stopped else { return }
    stopped = true
    guard let process, process.isRunning else { return }
    process.terminate()
    work.asyncAfter(deadline: .now() + 3) { if process.isRunning { kill(process.processIdentifier, SIGKILL) } }
  }
}

final class ClaudeCode {
  let dir: URL
  let model: String?
  let shared: Shared
  init(dir: URL, model: String?, shared: Shared) {
    self.dir = dir
    self.model = model
    self.shared = shared
  }

  private func whereIs() -> (path: String, command: String?) {
    let path = loginPath()
    return (path, findClaude(path))
  }

  /// The agent as the page names it; on the main queue.
  func info(_ done: @escaping ([String: Any]) -> Void) {
    work.async {
      let (path, command) = self.whereIs()
      var state = "missing"
      var choices: (models: [[String: Any]], mode: String?)?
      if let command {
        let env = agentEnv(ProcessInfo.processInfo.environment, path: path)
        if let run = capture(command, ["auth", "status"], env: env, timeout: 15) {
          let read = try? JSONSerialization.jsonObject(with: Data(run.out.utf8)) as? [String: Any]
          state = read?["loggedIn"] as? Bool == true ? "ready" : "signed-out"
        }
        if state == "ready" {
          let cwd = self.dir.appendingPathComponent("map")
          try? FileManager.default.createDirectory(at: cwd, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
          choices = agentChoices(command, env: env, cwd: cwd)
        }
      }
      var info: [String: Any] = self.shared.agent
      info["state"] = state
      if let command, let v = capture(command, ["--version"], env: agentEnv(ProcessInfo.processInfo.environment, path: path), timeout: 10), let version = semver(v.out) {
        info["version"] = version
      }
      // The page's model and mode menus: Claude Code's own names, and its own default mode.
      if let choices {
        if !choices.models.isEmpty { info["models"] = choices.models }
        if let mode = choices.mode { info["mode"] = mode }
      }
      DispatchQueue.main.async { done(info) }
    }
  }

  /// Claude Code's own sign-in: it opens the browser, and the app never sees the account.
  func signIn(_ done: @escaping () -> Void) {
    work.async {
      let (path, command) = self.whereIs()
      if let command {
        _ = capture(command, ["auth", "login"], env: agentEnv(ProcessInfo.processInfo.environment, path: path), timeout: SIGN_IN_S)
      }
      DispatchQueue.main.async(execute: done)
    }
  }

  /// Events and the end arrive on the main queue.
  func turn(prompt: String, session: String, resume: Bool, mode: String, model: String?, effort: String?, mcpURL: String, token: String, running: Running, on: @escaping (TurnEvent) -> Void, end: @escaping (TurnEnd) -> Void) {
    work.async {
      let finish = { (result: TurnEnd) in DispatchQueue.main.async { end(result) } }
      let (path, found) = self.whereIs()
      guard let command = found else { finish(.error("Claude Code isn't on this Mac.")); return }
      let fm = FileManager.default
      // Its own folder, so Claude Code starts in nobody's project; the person's own settings still load.
      let cwd = self.dir.appendingPathComponent("map")
      try? fm.createDirectory(at: cwd, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
      // A file, not an argument: every account on the Mac can read a process's arguments.
      let mcpFile = self.dir.appendingPathComponent("turn-\(UUID().uuidString.lowercased()).json")
      let servers = [self.shared.server: ["type": "http", "url": mcpURL, "headers": ["Authorization": "Bearer \(token)"]]]
      do { try writePrivate(mcpFile, Data(jsonText(["mcpServers": servers]).utf8)) } catch {
        finish(.error("Couldn't write the turn's settings: \(error)"))
        return
      }
      defer { try? fm.removeItem(at: mcpFile) }

      let process = Process()
      process.executableURL = URL(fileURLWithPath: command)
      process.arguments = turnArgs(
        session: session, resume: resume, mcpFile: mcpFile.path, mode: mode, model: model ?? self.model, effort: effort, shared: self.shared)
      process.currentDirectoryURL = cwd
      process.environment = agentEnv(ProcessInfo.processInfo.environment, path: path)
      let input = Pipe(), output = Pipe(), errors = Pipe()
      process.standardInput = input
      process.standardOutput = output
      process.standardError = errors
      var said = Data()
      let saidLock = NSLock()
      errors.fileHandleForReading.readabilityHandler = { handle in
        let data = handle.availableData
        saidLock.lock()
        said.append(data)
        if said.count > 4_000 { said = said.suffix(4_000) }
        saidLock.unlock()
      }
      var ended: String?? = nil
      var pending = Data()
      let over = DispatchSemaphore(value: 0)
      let overLock = NSLock()
      var signalled = false
      let signalOnce = {
        overLock.lock()
        defer { overLock.unlock() }
        if !signalled { signalled = true; over.signal() }
      }
      output.fileHandleForReading.readabilityHandler = { handle in
        let data = handle.availableData
        if data.isEmpty {
          handle.readabilityHandler = nil
          signalOnce()
          return
        }
        pending.append(data)
        while let nl = pending.firstIndex(of: 0x0A) {
          let line = String(decoding: pending[pending.startIndex..<nl], as: UTF8.self)
          pending.removeSubrange(pending.startIndex...nl)
          switch readLine(line) {
          case .event(let e)?: DispatchQueue.main.async { on(e) }
          case .events(let es)?: DispatchQueue.main.async { es.forEach(on) }
          case .end(let error)?: ended = .some(error)
          case nil: break
          }
        }
      }
      // Stopped, it doesn't wait for whatever else still holds the pipes.
      process.terminationHandler = { _ in if running.stopped { signalOnce() } }
      let started: Bool = DispatchQueue.main.sync {
        if running.stopped { return false }
        do { try process.run() } catch { return false }
        running.process = process
        return true
      }
      guard started else {
        errors.fileHandleForReading.readabilityHandler = nil
        output.fileHandleForReading.readabilityHandler = nil
        finish(running.stopped ? .stopped : .error("Claude Code couldn't start."))
        return
      }
      var timedOut = false
      let limit = DispatchWorkItem {
        timedOut = true
        DispatchQueue.main.async { running.stop() }
      }
      work.asyncAfter(deadline: .now() + TURN_S, execute: limit)
      work.async {
        input.fileHandleForWriting.write(Data(prompt.utf8))
        try? input.fileHandleForWriting.close()
      }
      over.wait()
      process.waitUntilExit()
      limit.cancel()
      errors.fileHandleForReading.readabilityHandler = nil
      saidLock.lock()
      let stderr = String(decoding: said, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
      saidLock.unlock()
      if running.stopped && !timedOut { finish(.stopped); return }
      let error: String?
      if timedOut { error = "That took over 30 minutes, so it was stopped." }
      else if let e = ended { error = e }
      else { error = stderr.isEmpty ? "Claude Code quit (\(process.terminationStatus))." : stderr }
      if resume, "\(error ?? "") \(stderr)".range(of: "no conversation found", options: .caseInsensitive) != nil {
        finish(.noSession)
      } else {
        finish(error.map { .error($0) } ?? .done)
      }
    }
  }
}
