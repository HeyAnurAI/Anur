// The person's own Claude Code, as installed and signed in by them: where it
// is, whether it's signed in, its sign-in, and its models and default mode for
// the page's menus. Its turns run through the Mac app's agent host
// (HostAgent.swift, 34.11), at full power (32.5), with what would ask relayed
// to the page (32.6).
import Foundation

enum TurnEvent { case message, text(String), step(id: String, title: String, status: String) }
enum TurnEnd { case done, stopped, noSession, error(String) }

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
}
