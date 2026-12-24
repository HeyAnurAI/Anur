// Anur Connect's chats run through the Mac app's own agent host (34.11): one
// process, a JSON message a line each way, that runs Claude Code (and Kiro, in
// 34.5) over ACP exactly as the Mac app does. Connect has no ACP code of its
// own: it says which session to open and what to prompt, and passes on what
// comes back as the page's messages.
import Foundation

/// A turn being run, which the page can stop.
final class Running {
  /// What stopping does: the host cancels the session's turn.
  var onStop: (() -> Void)?
  private(set) var stopped = false
  func stop() {
    guard !stopped else { return }
    stopped = true
    onStop?()
  }
}

/// A run that emails, posts or builds can take a while; one that waits on the person, longer.
private let TURN_S = 30.0 * 60

final class HostAgent {
  private let dir: URL
  private let shared: Shared
  /// `anur-agent-host`, and Claude Code's ACP adapter and Anur's hook beside it.
  private let hostDir: URL
  private var process: Process?
  private var input: FileHandle?
  /// What each thread's messages go to, while it has a turn running.
  private var threads: [String: ([String: Any]) -> Void] = [:]
  /// Probes of an agent's choices waiting on their answer, by request (34.5).
  private var probes: [String: ([[String: Any]]) -> Void] = [:]
  /// Agents connected, and the callers waiting to hear.
  private var connected: [String: Bool] = [:]
  private var waiting: [String: [(Bool, String?) -> Void]] = [:]
  /// A page's space requests waiting on their answer, by request (Design - Web Spaces).
  private var spaceReplies: [String: ([String: Any]) -> Void] = [:]
  /// Where each page's space events go, by its number.
  private var spaceEvents: [Int: (String, Any) -> Void] = [:]

  init(dir: URL, shared: Shared) {
    self.dir = dir
    self.shared = shared
    // In the app, beside it; run from the repo or a test, where ANUR_HOST says.
    hostDir = ProcessInfo.processInfo.environment["ANUR_HOST"].map { URL(fileURLWithPath: $0) }
      ?? Bundle.main.resourceURL!.appendingPathComponent("host")
  }

  private var executable: URL { hostDir.appendingPathComponent("anur-agent-host") }

  /// The host, started once and again if it ends; false when it can't start.
  private func started() -> Bool {
    if let process, process.isRunning { return true }
    let p = Process()
    p.executableURL = executable
    // As Claude Code's own turns always had it: outside any session Connect was started from.
    var env = agentEnv(ProcessInfo.processInfo.environment, path: loginPath())
    env["ANUR_HOST_DIR"] = hostDir.path
    env["ANUR_USER_DATA"] = dir.path
    p.environment = env
    let stdin = Pipe(), stdout = Pipe()
    p.standardInput = stdin
    p.standardOutput = stdout
    p.standardError = FileHandle.nullDevice
    var pending = Data()
    stdout.fileHandleForReading.readabilityHandler = { [weak self] handle in
      let data = handle.availableData
      if data.isEmpty { handle.readabilityHandler = nil; return }
      pending.append(data)
      while let nl = pending.firstIndex(of: 0x0A) {
        let line = pending.subdata(in: pending.startIndex..<nl)
        pending.removeSubrange(pending.startIndex...nl)
        guard let m = try? JSONSerialization.jsonObject(with: line) as? [String: Any] else { continue }
        DispatchQueue.main.async { self?.heard(m) }
      }
    }
    p.terminationHandler = { [weak self] _ in
      DispatchQueue.main.async {
        guard let self else { return }
        // Every turn running ends; the next one starts the host again.
        self.connected = [:]
        for (_, on) in self.threads { on(["type": "error", "message": "Anur's agent host stopped."]) }
        self.threads = [:]
        for (_, done) in self.spaceReplies { done(["error": "Anur's agent host stopped."]) }
        self.spaceReplies = [:]
      }
    }
    do { try p.run() } catch { return false }
    process = p
    input = stdin.fileHandleForWriting
    return true
  }

  private func send(_ m: [String: Any]) {
    input?.write(Data((jsonText(m) + "\n").utf8))
  }

  private func heard(_ m: [String: Any]) {
    if m["type"] as? String == "status", let id = m["id"] as? String {
      let ok = m["connected"] as? Bool == true
      connected[id] = ok
      let reason = m["reason"] as? String
      for done in waiting.removeValue(forKey: id) ?? [] { done(ok, reason) }
      return
    }
    if m["type"] as? String == "agent-options", let request = m["request"] as? String {
      probes.removeValue(forKey: request)?(m["options"] as? [[String: Any]] ?? [])
      return
    }
    if m["type"] as? String == "space-reply", let id = m["id"] as? String {
      spaceReplies.removeValue(forKey: id)?(m)
      return
    }
    if m["type"] as? String == "space-event", let client = m["client"] as? Int, let event = m["event"] as? String {
      spaceEvents[client]?(event, m["payload"] ?? NSNull())
      return
    }
    if let thread = m["thread"] as? String { threads[thread]?(m) }
  }

  /// One of the Mac app's requests for page `client`'s space, answered by the host with
  /// the Mac app's own code: `done` gets `response`, or `error`, on the main queue.
  func spaceCall(_ client: Int, channel: String, request: [String: Any], _ done: @escaping ([String: Any]) -> Void) {
    guard started() else { done(["error": "Anur's agent host couldn't start."]); return }
    let id = UUID().uuidString.lowercased()
    spaceReplies[id] = done
    send(["type": "space-call", "client": client, "id": id, "channel": channel, "request": request])
  }

  /// The folder Connect's picker chose for page `client`, opened as `folder:choose` answers; nil when cancelled.
  /// With `make`, the folder New folder named, which the host makes first (`folder:new`).
  func spaceChosen(_ client: Int, _ path: String?, make: Bool = false, _ done: @escaping ([String: Any]) -> Void) {
    guard started() else { done(["error": "Anur's agent host couldn't start."]); return }
    let id = UUID().uuidString.lowercased()
    spaceReplies[id] = done
    send(["type": "space-chosen", "client": client, "id": id, "path": path ?? NSNull(), "make": make])
  }

  /// Where page `client`'s chat on `thread` runs its agent, as the host decides it (Design - Web
  /// Spaces): the folder the page has open, with its guard built the Mac app's way. `done` gets
  /// `folder`, `config`, `log`, `anurDir` and `copies`, or `error`, on the main queue.
  func spaceTurn(_ client: Int, thread: String, _ done: @escaping ([String: Any]) -> Void) {
    guard started() else { return done(["error": "Anur's agent host couldn't start."]) }
    let id = UUID().uuidString.lowercased()
    spaceReplies[id] = { m in
      done(m["response"] as? [String: Any] ?? ["error": m["error"] as? String ?? "No answer."])
    }
    send(["type": "space-turn", "client": client, "id": id, "thread": thread])
  }

  /// The folder each session Connect made ran in, so one is resumed only there.
  private lazy var places: [String: String] = {
    let file = dir.appendingPathComponent("session-places.json")
    return (try? Data(contentsOf: file)).flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: String] } ?? [:]
  }()
  private func place(_ session: String, _ folder: String) {
    places[session] = folder
    if places.count > 1000 { places = places.filter { $0.key == session } }
    try? writePrivate(dir.appendingPathComponent("session-places.json"), Data(jsonText(places).utf8))
  }

  /// Where page `client`'s space events go: `folder:changed`, `doc:changed`.
  func onSpaceEvent(_ client: Int, _ on: @escaping (String, Any) -> Void) { spaceEvents[client] = on }

  /// Page `client` went: its folder's lock is let go, and its events stop.
  func spaceClose(_ client: Int) {
    spaceEvents[client] = nil
    if let process, process.isRunning { send(["type": "space-close", "client": client]) }
  }

  /// An agent's own choices for a new session, its mode, model and effort among them, with
  /// `picks` set first, as the Mac app reads them (34.5): from a session the host opens
  /// and closes, in Connect's own folder. `done` on the main queue; empty when it can't.
  func choices(_ agent: String, picks: [[String: String]], _ done: @escaping ([[String: Any]]) -> Void) {
    connect(agent) { [weak self] ok, _ in
      guard let self, ok else { return done([]) }
      let request = UUID().uuidString.lowercased()
      self.probes[request] = done
      let cwd = self.dir.appendingPathComponent("map")
      try? FileManager.default.createDirectory(at: cwd, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
      var m: [String: Any] = ["type": "probe", "agent": agent, "cwd": cwd.path, "request": request]
      if !picks.isEmpty { m["picks"] = picks }
      self.send(m)
      // A probe that never answers leaves the page's menus as they are.
      DispatchQueue.main.asyncAfter(deadline: .now() + 30) { [weak self] in
        self?.probes.removeValue(forKey: request)?([])
      }
    }
  }

  /// The agents whose guard is one global hook (Kiro's, Copilot's, Antigravity's).
  static let globalGuards: Set<String> = ["kiro", "copilot", "antigravity"]

  /// An agent's guard in its hooks while it's on, as the host keeps it (34.5): left to
  /// Anur for Mac when it guards that agent already, and only Connect's own taken out.
  func guardAgent(_ id: String, _ on: Bool) {
    guard HostAgent.globalGuards.contains(id), started() else { return }
    send(["type": "\(id)-guard", "on": on])
  }

  /// The agent's adapter started, once; `done` on the main queue.
  private func connect(_ agent: String, _ done: @escaping (Bool, String?) -> Void) {
    guard started() else { return done(false, "Anur's agent host couldn't start.") }
    if connected[agent] == true { return done(true, nil) }
    waiting[agent, default: []].append(done)
    if waiting[agent]?.count == 1 { send(["type": "connect", "agent": agent]) }
  }

  /// What the hook keeps a session to, as the Mac app gives every thread: here, Connect's own folder.
  private func guardFor(_ thread: String, cwd: URL) throws -> (guard: [String: Any], log: String) {
    let threads = dir.appendingPathComponent("threads")
    let anur = cwd.appendingPathComponent(".anur")
    let copies = anur.appendingPathComponent("copies").appendingPathComponent(thread)
    try FileManager.default.createDirectory(at: copies, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    try FileManager.default.createDirectory(at: threads, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    let log = threads.appendingPathComponent("\(thread).log.jsonl").path
    let config = threads.appendingPathComponent("\(thread).json")
    let hookConfig: [String: Any] = [
      "folder": cwd.path, "anurDir": anur.path, "thread": thread, "log": log,
      "copies": copies.path, "copiesRoot": anur.appendingPathComponent("copies").path,
    ]
    try writePrivate(config, Data(jsonText(hookConfig).utf8))
    return (hookOf(config.path, anurDir: anur.path, copies: copies.path), log)
  }

  /// The guard a session spec carries: Anur's hook, run by this host, reading `config`.
  private func hookOf(_ config: String, anurDir: String, copies: String) -> [String: Any] {
    let hook: [String: Any] = [
      "command": "/usr/bin/env",
      "args": ["BUN_BE_BUN=1", executable.path, hostDir.appendingPathComponent("hook.js").path, config],
    ]
    return ["hook": hook, "config": config, "anurDir": anurDir, "copies": copies]
  }

  /// One turn on `thread`: the session resumed when there is one, the map's tools by URL.
  /// Events and the end arrive on the main queue.
  func turn(
    agent: String, thread: String, prompt: String, resume: String?, options: [[String: String]],
    limit: [String]? = nil,
    /// The folder on this Mac it runs in (Design - Web Spaces); the host refuses one not chosen in Connect.
    space: String? = nil,
    /// The page asking, whose open folder the host runs a chat in `space` in.
    client: Int = 0,
    mcpURL: String, token: String, running: Running,
    ask: @escaping (String, [String: Any], @escaping (Bool, String) -> Void) -> Void,
    onSession: @escaping (String, Bool) -> Void,
    on: @escaping (TurnEvent) -> Void, end: @escaping (TurnEnd) -> Void
  ) {
    var over = false
    let finish = { [weak self] (result: TurnEnd) in
      guard !over else { return }
      over = true
      self?.threads[thread] = nil
      end(result)
    }
    // In a folder: the one the page has open, as the host says, never a path the page names.
    guard let space else { return start(nil) }
    spaceTurn(client, thread: thread) { [weak self] r in
      guard let self else { return }
      if let error = r["error"] as? String { return finish(.error(error)) }
      guard let folder = r["folder"] as? String, folder == space, let config = r["config"] as? String,
        let log = r["log"] as? String, let anur = r["anurDir"] as? String, let copies = r["copies"] as? String
      else { return finish(.error("This doc's folder isn't open in this tab. Open it again from Folders.")) }
      start((cwd: URL(fileURLWithPath: folder), made: (guard: self.hookOf(config, anurDir: anur, copies: copies), log: log)))
    }
    func start(_ inFolder: (cwd: URL, made: (guard: [String: Any], log: String))?) {
    connect(agent) { [weak self] ok, reason in
      guard let self else { return }
      if running.stopped { return finish(.stopped) }
      guard ok else { return finish(.error(reason ?? "\(agent) couldn't start.")) }
      let cwd = inFolder?.cwd ?? self.dir.appendingPathComponent("map")
      // A session resumes only in the folder it ran in: else the chat starts afresh from what was said.
      if let resume, self.places[resume] ?? self.dir.appendingPathComponent("map").path != cwd.path {
        return finish(.noSession)
      }
      let made: (guard: [String: Any], log: String)
      if let given = inFolder?.made { made = given } else {
        do { made = try self.guardFor(thread, cwd: cwd) } catch { return finish(.error("Couldn't set up the turn: \(error)")) }
      }
      // The agent's own choices picked, by their IDs, as the Mac app sends them: set before
      // the prompt, applied as the session opens.
      for pick in options {
        guard let id = pick["id"], let value = pick["value"] else { continue }
        self.send(["type": "option", "thread": thread, "id": id, "value": value])
      }
      let turn = UUID().uuidString.lowercased()
      var tools: [String: (name: String, input: [String: Any])] = [:]
      /// Each call's tool name as the agent names it (Claude Code's toolName), when it does.
      var realNames: [String: String] = [:]
      /// The newest step not finished: what a permission the agent asks is for.
      var asking: String?
      var lastWasStep = true
      self.threads[thread] = { m in
        switch m["type"] as? String {
        case "session":
          if let session = m["session"] as? String {
            self.place(session, cwd.path)
            onSession(session, m["event"] as? String == "resumed")
          }
        case "text":
          if let text = m["text"] as? String, !text.isEmpty {
            // A new message after a step, as Claude Code's own stream starts one.
            if lastWasStep { on(.message); lastWasStep = false }
            on(.text(text))
          }
        case "tool":
          guard let id = m["toolUse"] as? String else { return }
          let input = m["input"] as? [String: Any] ?? tools[id]?.input ?? [:]
          let name = (m["name"] as? String) ?? tools[id]?.name ?? (m["title"] as? String ?? "")
          tools[id] = (name, input)
          let status = m["status"] as? String ?? "pending"
          if status == "completed" || status == "failed" { if asking == id { asking = nil } } else { asking = id }
          let shown = status == "completed" ? "completed" : status == "failed" ? "failed" : "running"
          if let real = m["name"] as? String { realNames[id] = real }
          // A finished call's own name, input and output: what the page keeps as an input (4.3).
          let done = status == "completed"
            ? realNames[id].map { Finished(name: $0, input: input, output: capped(m["output"])) } : nil
          on(.step(id: id, title: stepTitle(name, input), status: shown, done: done))
          lastWasStep = true
        case "permission":
          // Asked of the person on the page, as Claude Code's permission prompts always were.
          guard let request = m["request"] as? String, let options = m["options"] as? [[String: Any]] else { return }
          let call = asking.flatMap { tools[$0] }
          let plan = m["plan"] as? String
          let name = plan != nil ? "ExitPlanMode" : call?.name ?? (m["title"] as? String ?? "a tool")
          var input = call?.input ?? [:]
          if let plan { input["plan"] = plan }
          ask(self.shared.permissionTool, ["tool_name": name, "input": input]) { ok, text in
            let said = (try? JSONSerialization.jsonObject(with: Data(text.utf8)) as? [String: Any]) ?? [:]
            let allow = ok && said["behavior"] as? String == "allow"
            let pick = options.first { ($0["kind"] as? String ?? "").hasPrefix(allow ? "allow" : "reject") }
            self.send(["type": "permission", "request": request, "option": pick?["id"] ?? NSNull()])
          }
        case "options":
          if let options = m["options"] as? [[String: Any]] { on(.options(options)) }
        case "draft-call":
          if let tool = m["tool"] as? String, let args = m["args"] as? [String: Any] { on(.draft(tool, args)) }
        case "context":
          if let used = m["used"] as? Int, let size = m["size"] as? Int { on(.context(used: used, size: size)) }
        case "turn-end":
          if let u = m["usage"] as? [String: Any] {
            let n = { (k: String) in u[k] as? Int ?? 0 }
            on(.usage(input: n("input"), output: n("output"), cacheRead: n("cacheRead"), cacheWrite: n("cacheWrite")))
          }
          finish((m["stopReason"] as? String) == "cancelled" || running.stopped ? .stopped : .done)
        case "error":
          let said = m["message"] as? String ?? "The agent stopped with an error."
          let message = said == "sign-in-required"
            ? "\(agentName(agent)) isn't signed in. Sign in once in your terminal, then send your message again."
            : said
          finish(running.stopped ? .stopped : message == "resume-failed" ? .noSession : .error(message))
        default: break
        }
      }
      running.onStop = { [weak self] in self?.send(["type": "cancel", "thread": thread]) }
      // A turn that runs past the limit is stopped, as Claude Code's own were.
      DispatchQueue.main.asyncAfter(deadline: .now() + TURN_S) {
        guard !over else { return }
        running.stop()
        finish(.error("That took over 30 minutes, so it was stopped."))
      }
      let spec = self.specFor(
        thread: thread, agent: agent, cwd: cwd, made: made, resume: resume, mcpURL: mcpURL, token: token, limit: limit)
      self.send(["type": "prompt", "turn": turn, "text": prompt, "spec": spec])
    }
    }
  }

  private func specFor(
    thread: String, agent: String, cwd: URL, made: (guard: [String: Any], log: String), resume: String?,
    mcpURL: String, token: String, limit: [String]?
  ) -> [String: Any] {
    let allow = shared.toolNames.filter { $0 != shared.permissionTool }.map { "mcp__anur__\($0)" }
    var spec: [String: Any] = [
      "thread": thread, "agent": agent, "cwd": cwd.path, "guard": made.guard,
      "resume": resume ?? NSNull(), "hookLog": made.log,
      "mcp": ["url": mcpURL, "headers": [["name": "Authorization", "value": "Bearer \(token)"]]],
      "system": shared.system, "allow": allow,
    ]
    // Left out for all of Claude Code's tools.
    if let limit { spec["tools"] = limit }
    return spec
  }

  /// A session opened ahead, as the Mac app's spare: the next new chat's prompt on `thread` takes it.
  func warm(agent: String, thread: String, mcpURL: String, token: String, limit: [String]?) {
    connect(agent) { [weak self] ok, _ in
      guard let self, ok else { return }
      let cwd = self.dir.appendingPathComponent("map")
      guard let made = try? self.guardFor(thread, cwd: cwd) else { return }
      let spec = self.specFor(
        thread: thread, agent: agent, cwd: cwd, made: made, resume: nil, mcpURL: mcpURL, token: token, limit: limit)
      self.send(["type": "warm", "spec": spec])
    }
  }

  /// A spare no chat took: its session ends in the agent.
  func closeWarm(_ thread: String) {
    send(["type": "close", "thread": thread])
  }
}

/// A tool's output as the page may keep it: itself, or its first 200 KB as text when larger.
private let OUTPUT_MAX = 200_000
func capped(_ output: Any?) -> Any {
  guard let output, !(output is NSNull) else { return NSNull() }
  if let text = output as? String { return text.count > OUTPUT_MAX ? String(text.prefix(OUTPUT_MAX)) + "…" : text }
  guard JSONSerialization.isValidJSONObject(output),
    let data = try? JSONSerialization.data(withJSONObject: output)
  else { return NSNull() }
  if data.count <= OUTPUT_MAX { return output }
  return String(decoding: data.prefix(OUTPUT_MAX), as: UTF8.self) + "…"
}
