// The helper: one paired page's socket, the map's tools for the agent of each
// turn running now, and the turns. The page owns the map, so every tool call
// is carried out there. Everything here runs on the main queue.
import Foundation

private let TOOL_S = 30.0
/// Threads answering at once: each is a Claude Code of hundreds of MB.
private let AT_ONCE = 4
private let MAP_MAX = 500_000
/// The most a page's message may be: a map and a turn's files (35.7), as the protocol says.
private let MESSAGE_MAX = 40_000_000
private let HISTORY_MAX = 30_000
/// What the agent used, and the inputs carried to the thread, as the protocol bounds them.
private let USED_MAX = 20_000
private let INPUTS_MAX = 50_000

struct Ask {
  let turn: String
  let message: String
  let map: String
  let changed: Bool
  let selected: [String]?
  let about: [String]?
  let session: String?
  let history: [(who: String, text: String)]
  let mode: String
  let model: String?
  let effort: String?
  /// The agent the chat runs on (34.5); nil from an older page.
  let agent: String?
  /// The agent's own choices picked, by their IDs; empty from an older page, which sends mode, model and effort.
  let options: [[String: String]]
  /// Files the page couldn't read itself (35.7), for the agent to read by path; empty from an older page.
  let files: [(name: String, data: Data)]
  /// A thinking chat, not a run: fewer of Claude Code's tools. False from an older page.
  let thinking: Bool
  /// What the agent used in this thread, for a fresh session; nil from an older page.
  var used: String? = nil
  /// Inputs earlier threads on its box or above picked up, and whether they changed since last sent.
  var inputs: String? = nil
  var inputsChanged = false
  /// The folder on this Mac the map's doc is in, and the doc in it (Design - Web Spaces); nil for a browser's map.
  var space: String? = nil
  var doc: String? = nil
}

/// Choices as the page sends them, `[{id, value}]`; nil when they aren't that.
private func picksOf(_ v: Any) -> [[String: String]]? {
  guard let list = v as? [[String: Any]], list.count <= 20 else { return nil }
  let picks = list.compactMap { p -> [String: String]? in
    guard let id = p["id"] as? String, id.range(of: "^[A-Za-z0-9._-]{1,60}$", options: .regularExpression) != nil,
      let value = p["value"] as? String, value.count <= 200
    else { return nil }
    return ["id": id, "value": value]
  }
  return picks.count == list.count ? picks : nil
}

private func isUUID(_ v: Any?) -> Bool { (v as? String).flatMap { UUID(uuidString: $0) } != nil }
/// An agent's session, as the agent named it (34.11): Claude Code's are UUIDs, other agents' needn't be.
private func isSession(_ v: Any?) -> Bool {
  (v as? String)?.range(of: "^[A-Za-z0-9._-]{1,128}$", options: .regularExpression) != nil
}
private func text(_ v: Any?, min: Int = 0, max: Int) -> String? {
  guard let s = v as? String, s.count >= min, s.count <= max else { return nil }
  return s
}
private func boxPath(_ v: Any?) -> [String]?? {
  if v is NSNull { return .some(nil) }
  guard let list = v as? [Any], list.count <= 8 else { return nil }
  let names = list.compactMap { text($0, max: 300) }
  return names.count == list.count ? .some(names) : nil
}

enum ToHelper {
  case ask(Ask), stop(String), checkAgent, signIn, update, setAgent(String, Bool), setDefault(String)
  case probe(agent: String, picks: [[String: String]], request: String)
  case toolResult(call: String, ok: Bool, text: String)
  /// One of voice mode's calls, answered as `voice` with the same `id`.
  case voice(id: String, call: String, args: [String: Any])
  /// One of the Mac app's requests for a space, answered as `reply` with the same `id`.
  case call(id: String, channel: String, request: [String: Any])

  /// The page's message, checked as the TypeScript protocol says; nil if it's not one.
  static func read(_ raw: String, calls: [String] = []) -> ToHelper? {
    guard let j = try? JSONSerialization.jsonObject(with: Data(raw.utf8)) as? [String: Any] else { return nil }
    switch j["type"] as? String {
    case "ask":
      guard isUUID(j["turn"]),
        let message = text(j["message"], min: 1, max: 100_000),
        let map = text(j["map"], max: MAP_MAX),
        let changed = j["changed"] as? Bool,
        let selected = boxPath(j["selected"]),
        let about = boxPath(j["about"]),
        j["session"] is NSNull || isSession(j["session"]),
        let said = j["history"] as? [[String: Any]], said.count <= 60,
        let mode = j["mode"] as? String, MODES.contains(mode),
        j["model"] is NSNull || (j["model"] as? String).map({ $0.range(of: "^[A-Za-z0-9.\\[\\]-]{1,60}$", options: .regularExpression) != nil }) == true,
        // Left out by a page from before effort; null for the person's own.
        j["effort"] == nil || j["effort"] is NSNull || (j["effort"] as? String).map({ $0.range(of: "^[a-z]{1,20}$", options: .regularExpression) != nil }) == true,
        // Left out by a page from before agents (34.5).
        j["agent"] == nil || (j["agent"] as? String).map({ $0.range(of: "^[a-z0-9-]{1,40}$", options: .regularExpression) != nil }) == true,
        // The agent's own choices picked, as the Mac app sends them; left out by an older page.
        let options = picksOf(j["options"] ?? []),
        // Files for the agent to read (35.7); left out by an older page.
        let files = attachedOf(j["files"] ?? []),
        // What it used and the inputs carried to it; left out by an older page.
        j["used"] == nil || text(j["used"], max: USED_MAX) != nil,
        j["inputs"] == nil || text(j["inputs"], max: INPUTS_MAX) != nil,
        j["inputsChanged"] == nil || j["inputsChanged"] is Bool,
        // A doc in a folder on this Mac; left out for a browser's map, or by an older page.
        j["space"] == nil || text(j["space"], min: 1, max: 4096) != nil,
        j["doc"] == nil || text(j["doc"], min: 1, max: 1024) != nil
      else { return nil }
      let history = said.compactMap { h -> (String, String)? in
        guard let who = h["who"] as? String, who == "person" || who == "agent", let t = text(h["text"], max: 20_000) else { return nil }
        return (who, t)
      }
      guard history.count == said.count else { return nil }
      return .ask(Ask(
        turn: j["turn"] as! String, message: message, map: map, changed: changed, selected: selected,
        about: about, session: j["session"] as? String, history: history.map { (who: $0.0, text: $0.1) },
        mode: mode, model: j["model"] as? String, effort: j["effort"] as? String, agent: j["agent"] as? String,
        options: options, files: files, thinking: j["thinking"] as? Bool ?? false,
        used: j["used"] as? String, inputs: j["inputs"] as? String,
        inputsChanged: j["inputsChanged"] as? Bool ?? false,
        space: j["space"] as? String, doc: j["doc"] as? String))
    case "stop":
      return isUUID(j["turn"]) ? .stop(j["turn"] as! String) : nil
    case "check-agent":
      return .checkAgent
    case "sign-in":
      return .signIn
    case "update":
      return .update
    case "set-agent":
      guard let id = j["id"] as? String, id.range(of: "^[a-z0-9-]{1,40}$", options: .regularExpression) != nil,
        let on = j["on"] as? Bool
      else { return nil }
      return .setAgent(id, on)
    case "probe":
      guard let agent = j["agent"] as? String, agent.range(of: "^[a-z0-9-]{1,40}$", options: .regularExpression) != nil,
        let request = j["request"] as? String, isUUID(request),
        let picks = picksOf(j["picks"] ?? [])
      else { return nil }
      return .probe(agent: agent, picks: picks, request: request)
    case "set-default":
      guard let id = j["id"] as? String, id.range(of: "^[a-z0-9-]{1,40}$", options: .regularExpression) != nil
      else { return nil }
      return .setDefault(id)
    case "tool-result":
      guard isUUID(j["call"]), let ok = j["ok"] as? Bool, let t = text(j["text"], max: MAP_MAX + 2_000) else { return nil }
      return .toolResult(call: j["call"] as! String, ok: ok, text: t)
    case "voice":
      guard let id = text(j["id"], min: 1, max: 64), let call = j["call"] as? String, VOICE_CALLS.contains(call),
        let args = j["args"] as? [String: Any]
      else { return nil }
      return .voice(id: id, call: call, args: args)
    case "call":
      guard let id = text(j["id"], min: 1, max: 64), let channel = j["channel"] as? String, calls.contains(channel),
        let request = j["request"] as? [String: Any]
      else { return nil }
      return .call(id: id, channel: channel, request: request)
    default:
      return nil
    }
  }
}

/// An older page's mode, model and effort, as the agent's own choices by ID.
private func legacyPicks(_ a: Ask) -> [[String: String]] {
  var picks = [["id": "mode", "value": a.mode]]
  if let model = a.model { picks.append(["id": "model", "value": model]) }
  if let effort = a.effort { picks.append(["id": "effort", "value": effort]) }
  return picks
}

/// One turn's prompt: the map when it's news, what's selected, and what was typed.
func promptFor(_ ask: Ask, fresh: Bool, attached: [String] = []) -> String {
  var parts: [String] = []
  if fresh && !ask.history.isEmpty {
    let said = ask.history.map { "\($0.who == "person" ? "They said" : "You said"): \($0.text)" }.joined(separator: "\n\n")
    parts.append("Earlier in this conversation, on this map:\n\n\(String(said.suffix(HISTORY_MAX)))")
  }
  // What it read, searched and ran then, so a fresh session starts from there, as on the Mac.
  if fresh, let used = ask.used, !used.isEmpty { parts.append(used) }
  if fresh || ask.changed {
    // A fence the map's own text can't close.
    let mark = "map-\(randomHex(6))"
    parts.append("The map now:\n<\(mark)>\n\(ask.map)\n</\(mark)>")
  }
  if let inputs = ask.inputs, !inputs.isEmpty, fresh || ask.inputsChanged { parts.append(inputs) }
  if ask.history.isEmpty { parts.append("This is a new thread. Name it with name_thread, whatever else you do.") }
  if fresh, let space = ask.space, let doc = ask.doc {
    parts.append("The map is the doc \(doc) in this folder, \(space).")
  }
  if let about = ask.about { parts.append("This thread is on the box: \(jsonText(about))") }
  if let selected = ask.selected { parts.append("Selected box: \(jsonText(selected))") }
  if !attached.isEmpty {
    let list = attached.map { "- \($0)" }.joined(separator: "\n")
    parts.append("They attached these files, saved on this Mac for you to read with your own tools:\n\(list)")
  }
  parts.append("They say:\n\(ask.message)")
  return parts.joined(separator: "\n\n")
}

/// Only sessions made here resume: a paired page can't reach the person's other chats.
final class OwnSessions {
  private let file: URL
  private var ids: [String]
  init(_ dir: URL) {
    file = dir.appendingPathComponent("sessions.json")
    ids = (try? Data(contentsOf: file)).flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String] } ?? []
  }
  func has(_ id: String) -> Bool { ids.contains(id) }
  func add(_ id: String) {
    ids = Array((ids.filter { $0 != id } + [id]).suffix(1000))
    try? writePrivate(file, Data(jsonText(ids).utf8))
  }
}

final class Helper {
  struct Status { let pages: Int; let agent: String? }

  let shared: Shared
  let origin: String
  let dir: URL
  private let token: String
  private let agent: ClaudeCode
  /// Where every chat runs: the Mac app's own agent host (34.11).
  private let host: HostAgent
  /// Voice mode for the web map, run by the same host (VoiceHost.swift).
  private let voice: VoiceHost
  /// This build has voice: its script is beside the host.
  private let hasVoice: Bool
  private let pairing: Pairing
  private let sessions: OwnSessions
  /// Files web chats bring for their agent (35.7).
  private let turnFiles: TurnFiles
  private var pageListener: PageListener?
  private let tools: ToolServer
  private(set) var port = 0
  private var pages: [ObjectIdentifier: Page] = [:]
  /// Each page's number, as the agent host knows it for its space.
  private var nextClient = 1
  private var lastAgent: String?
  /// Turns running, each by the token its agent holds.
  private var running: [String: (session: String?, run: (String, [String: Any], @escaping (Bool, String) -> Void) -> Void, stop: () -> Void)] = [:]
  /// Map tokens of sessions opened ahead: their agent may list the tools, and call them once a chat takes it.
  private var spareTokens: Set<String> = []
  var onStatus: (Status) -> Void = { _ in }
  /// Updates Anur Connect now, telling each step (34.2); nil where it can't, as run from the repo.
  var update: ((@escaping (UpdatePhase, String?) -> Void) -> Void)?
  /// Whether `update` can replace this app, as the page's ready says.
  var canUpdate: () -> Bool = { false }
  /// A newer Anur Connect its updater has seen, for the agents list (34.3).
  var newer: () -> String? = { nil }
  private let switches: AgentSwitches

  init(shared: Shared, origin: String, dir: URL, model: String?) throws {
    self.shared = shared
    self.origin = origin
    self.dir = dir
    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    token = try keptToken(dir)
    agent = ClaudeCode(dir: dir, model: model, shared: shared)
    host = HostAgent(dir: dir, shared: shared)
    // Beside the host in the app; where ANUR_HOST says, run from the repo or a test.
    let hostDir = ProcessInfo.processInfo.environment["ANUR_HOST"].map { URL(fileURLWithPath: $0) }
      ?? Bundle.main.resourceURL!.appendingPathComponent("host")
    voice = VoiceHost(hostDir: hostDir)
    hasVoice = FileManager.default.fileExists(atPath: hostDir.appendingPathComponent("voice-host.js").path)
    switches = AgentSwitches(dir, first: shared.agent["id"] ?? "claude-code")
    // Kiro's, Copilot's and Antigravity's guards back in place if they were left on (34.5).
    for id in HostAgent.globalGuards where switches.on.contains(id) { host.guardAgent(id, true) }
    pairing = Pairing(token: token, origin: origin, subprotocol: shared.subprotocol, codeMs: shared.codeMs)
    sessions = OwnSessions(dir)
    turnFiles = TurnFiles(dir: dir)
    turnFiles.clearOld()
    tools = try ToolServer()
  }

  var pageCount: Int { pages.values.filter { $0.open }.count }
  /// No agent turn is running: the app can be swapped and reopened without losing one.
  var idle: Bool { running.isEmpty }

  /// Listens on `port` (0 for any); done on the main queue. With `retry`, a
  /// port in use is tried again every 2 s, telling `taken` each time.
  func start(port wanted: Int, retry: Bool = false, taken: @escaping () -> Void = {}, _ done: @escaping (Result<Int, Error>) -> Void) {
    tools.handle = { [weak self] request, respond in self?.toAgent(request, respond) ?? respond(404, nil) }
    tools.start { [weak self] result in
      guard let self else { return }
      if case .failure(let error) = result { done(.failure(error)); return }
      self.listen(wanted, retry: retry, taken: taken, done)
    }
  }

  private func listen(_ wanted: Int, retry: Bool, taken: @escaping () -> Void, _ done: @escaping (Result<Int, Error>) -> Void) {
    do {
      let listener = try PageListener(port: wanted, subprotocol: shared.subprotocol, maxBytes: MESSAGE_MAX) { [weak self] origin, host, protocols in
        self?.pairing.allows(origin: origin, host: host, protocols: protocols) ?? false
      }
      listener.onPage = { [weak self] page in self?.serve(page) }
      pageListener = listener
      listener.start { [weak self] result in
        guard let self else { return }
        switch result {
        case .success(let port):
          self.port = port
          self.pairing.host = { "127.0.0.1:\(port)" }
          done(result)
        case .failure where retry:
          taken()
          DispatchQueue.main.asyncAfter(deadline: .now() + 2) { self.listen(wanted, retry: retry, taken: taken, done) }
        case .failure:
          done(result)
        }
      }
    } catch { done(.failure(error)) }
  }

  /// A link that pairs the page that opens it, once, until it says.
  func link() -> String {
    let code = pairing.newCode()
    return "\(origin)/#pair=\(code.value)&port=\(port)&until=\(Int64(code.until))"
  }

  func close() {
    for turn in running.values { turn.stop() }
    for page in pages.values { page.close() }
    pageListener?.stop()
    tools.stop()
    voice.stop()
  }

  private func status() { onStatus(Status(pages: pageCount, agent: lastAgent)) }

  /// The agents Connect can run chats on, through the Mac app's agent host (34.11, 34.5).
  private let runnable = [
    "claude-code", "kiro", "grok", "copilot", "opencode", "codex", "antigravity",
  ]

  /// The agents as the page lists them: every one, and the one new chats start on.
  private func agentMessage(_ agent: [String: Any], _ agents: [[String: Any]]) -> [String: Any] {
    ["type": "agent", "agent": agent, "agents": agents, "default": switches.start]
  }

  /// The agent chats run on, and every agent Anur supports with it (34.1).
  private func readAgent(_ done: @escaping ([String: Any], [[String: Any]]) -> Void) {
    agent.info { [weak self] info in
      guard let self else { return }
      let state = info["state"] as? String
      self.lastAgent = state == "ready" ? "Connected" : state
      self.status()
      let shared = self.shared
      work.async {
        let others = otherAgents(shared, running: info["id"] as? String ?? "")
        DispatchQueue.main.async {
          // Which Connect can run chats on now, and which are switched on (34.3).
          let all = ([info] + others).map { a -> [String: Any] in
            var a = a
            let id = a["id"] as? String ?? ""
            a["runs"] = self.runnable.contains(id)
            a["on"] = self.runnable.contains(id) && self.switches.on.contains(id)
            return a
          }
          // Every agent chats can run on, as the page's header names them.
          if let ready = connectedLine(all) { self.lastAgent = ready }
          self.status()
          done(info, all)
        }
      }
    }
  }

  private func toAgent(_ request: Request, _ respond: @escaping ToolServer.Respond) {
    let auth = request.headers["authorization"] ?? ""
    let bearer = auth.range(of: "^Bearer [0-9a-f]{48}$", options: .regularExpression) != nil ? String(auth.dropFirst(7)) : nil
    // A browser always names its origin on a POST, so none may carry one.
    let idle: (String, [String: Any], @escaping (Bool, String) -> Void) -> Void = { _, _, said in
      said(false, "No turn is running.")
    }
    guard let bearer, let run = running[bearer]?.run ?? (spareTokens.contains(bearer) ? idle : nil),
      request.path == "/mcp", request.headers["origin"] == nil, request.headers["host"] == "127.0.0.1:\(tools.port)"
    else { respond(404, nil); return }
    guard request.method == "POST" else { respond(405, nil); return }
    answerMcp(request.body, shared: shared, run: run) { answer in
      if let answer { respond(200, Data(jsonText(answer).utf8)) } else { respond(202, nil) }
    }
  }

  private func serve(_ page: Page) {
    let key = ObjectIdentifier(page)
    pages[key] = page
    var waiting: [String: (Bool, String) -> Void] = [:]
    var mine: [String: () -> Void] = [:]
    let send = { [weak page] (m: [String: Any]) in page?.send(m) }
    /// This page, to the host answering its space's requests (Design - Web Spaces).
    let client = nextClient
    nextClient += 1
    host.onSpaceEvent(client) { event, payload in send(["type": "event", "channel": event, "payload": payload]) }
    /// A `call`'s answer, as the page reads it.
    let reply = { (id: String, answer: [String: Any]) in
      var m: [String: Any] = ["type": "reply", "id": id]
      if let response = answer["response"] { m["response"] = response }
      if let error = answer["error"] { m["error"] = error }
      send(m)
    }
    /// A session opened ahead for this page's next new chat (as the Mac app's spare), and its map token.
    var spare: (thread: String, token: String, agent: String)?
    func warmSpare() {
      guard spare == nil, pages[key] != nil, !shared.thinkingTools.isEmpty else { return }
      let s = (thread: UUID().uuidString.lowercased(), token: randomHex(24), agent: switches.start)
      spare = s
      spareTokens.insert(s.token)
      host.warm(
        agent: s.agent, thread: s.thread, mcpURL: "http://127.0.0.1:\(tools.port)/mcp", token: s.token,
        limit: shared.thinkingTools)
    }
    func dropSpare() {
      guard let s = spare else { return }
      spare = nil
      spareTokens.remove(s.token)
      host.closeWarm(s.thread)
    }

    func ask(_ a: Ask) {
      let refuse = { (error: String) in send(["type": "done", "turn": a.turn, "stopped": false, "error": error]) }
      if let s = a.session, running.values.contains(where: { $0.session == s }) {
        refuse("This thread is still answering.")
        return
      }
      if running.count >= AT_ONCE {
        refuse("Four threads are answering. Try again when one is done.")
        return
      }
      // Files the page couldn't read (35.7), kept beside the chat for its agent.
      let attached = turnFiles.keep(a.files, turn: a.turn)
      let handle = Running()
      var calls: [String: (Bool, String) -> Void] = [:]
      let stop = {
        handle.stop()
        for answer in Array(calls.values) { answer(false, "The turn was stopped.") }
      }
      mine[a.turn] = stop
      // The chat's own agent when it's on; else the one new chats start on (34.5).
      let runOn = a.agent.flatMap { self.switches.on.contains($0) ? $0 : nil } ?? self.switches.start
      let resume = a.session.flatMap { sessions.has($0) ? $0 : nil }
      // A new thinking chat takes the session opened ahead, so it skips the session's start.
      // Not in a folder: the session opened ahead runs in Connect's own.
      let taken = resume == nil && a.thinking && a.space == nil && spare?.agent == runOn ? spare : nil
      if let taken {
        spare = nil
        spareTokens.remove(taken.token)
      }
      var fresh = taken?.thread
      let token = taken?.token ?? randomHex(24)
      let run = { [shared] (name: String, args: [String: Any], said: @escaping (Bool, String) -> Void) in
        if handle.stopped { said(false, "The turn was stopped."); return }
        let call = UUID().uuidString.lowercased()
        var settled = false
        let timer = DispatchWorkItem {
          waiting[call]?(false, "The map didn't answer, so nothing is known to have changed.")
        }
        let answer = { (ok: Bool, text: String) in
          guard !settled else { return }
          settled = true
          timer.cancel()
          waiting[call] = nil
          calls[call] = nil
          said(ok, text)
        }
        waiting[call] = answer
        calls[call] = answer
        // A permission waits on the person, for as long as the turn may run.
        if name != shared.permissionTool { DispatchQueue.main.asyncAfter(deadline: .now() + TOOL_S, execute: timer) }
        send(["type": "tool", "turn": a.turn, "call": call, "tool": ["name": name, "args": args]])
      }
      running[token] = (a.session, run, stop)

      let finish = { [weak self] (stopped: Bool, error: String?) in
        self?.running[token] = nil
        mine[a.turn] = nil
        send(["type": "done", "turn": a.turn, "stopped": stopped, "error": error ?? NSNull()])
      }
      func attempt(_ resume: String?, _ then: @escaping (TurnEnd) -> Void) {
        // Through the Mac app's agent host (34.11): the agent names its session, kept as Connect's own.
        // The agent's own choices picked; ANUR_MAP_MODEL's model where none is (a run from the repo).
        // An older page's mode and model are Claude Code's names, for Claude Code alone.
        var picks = !a.options.isEmpty ? a.options : runOn == "claude-code" ? legacyPicks(a) : []
        if let model = agent.model, !picks.contains(where: { $0["id"] == "model" }) { picks.append(["id": "model", "value": model]) }
        host.turn(
          agent: runOn, thread: resume ?? fresh ?? UUID().uuidString.lowercased(),
          prompt: promptFor(a, fresh: resume == nil, attached: attached), resume: resume, options: picks,
          limit: a.thinking && !self.shared.thinkingTools.isEmpty ? self.shared.thinkingTools : nil,
          space: a.space, client: client,
          mcpURL: "http://127.0.0.1:\(tools.port)/mcp", token: token, running: handle, ask: run,
          onSession: { session, resumed in
            self.sessions.add(session)
            send(["type": "session", "turn": a.turn, "session": session, "resumed": resumed])
          },
          on: { event in
            switch event {
            case .text(let t): send(["type": "text", "turn": a.turn, "text": t])
            case .message: send(["type": "message", "turn": a.turn])
            case .step(let id, let title, let status, let done):
              var step: [String: Any] = ["type": "step", "turn": a.turn, "id": id, "title": title, "status": status]
              if let done {
                step["name"] = done.name
                step["input"] = done.input
                step["output"] = done.output
              }
              send(step)
            case .options(let options):
              send(["type": "session-options", "turn": a.turn, "options": options])
            case .draft(let tool, let args):
              send(["type": "draft", "turn": a.turn, "tool": tool, "args": args])
            case .usage(let input, let output, let cacheRead, let cacheWrite):
              send([
                "type": "usage", "turn": a.turn, "input": input, "output": output,
                "cacheRead": cacheRead, "cacheWrite": cacheWrite,
              ])
            case .context(let used, let size):
              send(["type": "context", "turn": a.turn, "used": used, "size": size])
            }
          }, end: then)
      }
      let ended = { (end: TurnEnd) in
        switch end {
        case .done: finish(false, nil)
        case .stopped: finish(true, nil)
        case .error(let e): finish(false, e)
        case .noSession: finish(false, "Claude Code couldn't start a session.")
        }
      }
      attempt(resume) { end in
        // Gone from the Mac: a new one, from the map and what was said.
        if case .noSession = end, !handle.stopped {
          fresh = nil
          attempt(nil, ended)
        } else { ended(end) }
      }
      if taken != nil { warmSpare() }
    }

    page.onText = { [weak self, weak page] raw in
      guard let self else { return }
      guard let message = ToHelper.read(raw, calls: self.shared.spaceCalls) else { page?.refuse(); return }
      switch message {
      case .ask(let a): ask(a)
      case .stop(let turn): mine[turn]?()
      case .checkAgent: self.readAgent { send(self.agentMessage($0, $1)) }
      case .signIn: self.agent.signIn { self.readAgent { send(self.agentMessage($0, $1)) } }
      case .setAgent(let id, let on):
        // Only an agent Connect can run chats on is switched; the others wait for it (34.5).
        if self.runnable.contains(id) { self.switches.set(id, on) }
        // Kiro, Copilot and Antigravity run a chat only with Anur's guard in their hooks: kept while on.
        self.host.guardAgent(id, self.switches.on.contains(id))
        self.readAgent { send(self.agentMessage($0, $1)) }
      case .probe(let agent, let picks, let request):
        self.host.choices(agent, picks: picks) { options in
          send(["type": "options", "agent": agent, "options": options, "request": request])
        }
      case .setDefault(let id):
        if self.runnable.contains(id) { self.switches.setDefault(id) }
        // The spare was on the old default: the next one opens on the new.
        if spare?.agent != self.switches.start {
          dropSpare()
          warmSpare()
        }
        self.readAgent { send(self.agentMessage($0, $1)) }
      case .update:
        let tell: (UpdatePhase, String?) -> Void = { phase, version in
          var m: [String: Any] = ["type": "update", "phase": phase.rawValue]
          if let version { m["version"] = version }
          send(m)
        }
        if let update = self.update { update(tell) } else { tell(.unsupported, nil) }
      case .toolResult(let call, let ok, let text): waiting[call]?(ok, text)
      case .call(let id, let channel, _) where channel == "folder:new":
        // A new space: named and placed in the Mac's own New folder panel, made by the host.
        newFolder { picked in self.host.spaceChosen(client, picked?.path, make: true) { reply(id, $0) } }
      case .call(let id, let channel, _) where channel == "folder:choose":
        // Only Connect's own picker adds a folder the page may open: the page never names one.
        chooseFolder { picked in self.host.spaceChosen(client, picked?.path) { reply(id, $0) } }
      case .call(let id, let channel, let request):
        self.host.spaceCall(client, channel: channel, request: request) { reply(id, $0) }
      case .voice(let id, let call, let args):
        self.voice.call(call, args) { result, error in
          var m: [String: Any] = ["type": "voice", "id": id]
          if let result { m["result"] = result }
          if let error { m["error"] = error }
          send(m)
          // Voice's action tool loads with the prompt only while it is on: the session opened ahead lists it again.
          if call == "set" {
            dropSpare()
            warmSpare()
          }
        }
      }
    }
    page.onGone = { [weak self] wasOpen in
      for stop in Array(mine.values) { stop() }
      // Its folder's lock is let go, so the Mac app or another page can open it.
      self?.host.spaceClose(client)
      dropSpare()
      self?.pages[key] = nil
      if wasOpen { self?.status() }
    }
    page.onOpen = { [weak self, weak page] in
      guard let self, let page else { return }
      self.status()
      self.readAgent { agent, agents in
        var ready = self.agentMessage(agent, agents)
        ready["type"] = "ready"
        ready["token"] = self.token
        ready["version"] = self.shared.protocolVersion
        if let app = APP_VERSION { ready["app"] = app }
        ready["updates"] = self.canUpdate()
        // It reads an agent's own choices when the page asks (34.5).
        ready["probes"] = true
        // It keeps files a turn brings, for its agent to read (35.7).
        ready["files"] = true
        // It hears and speaks, as the Mac app's voice mode does.
        ready["voice"] = self.hasVoice
        // The calls it answers: a page asks for no other, as an older Connect is asked for none of the newer.
        ready["voiceCalls"] = VOICE_CALLS.sorted()
        // The Mac app's requests it answers for a space on this Mac (Design - Web Spaces).
        ready["calls"] = self.shared.spaceCalls
        if let newer = self.newer() { ready["newer"] = newer }
        page.send(ready)
        warmSpare()
      }
    }
  }
}

/// The menu's line once any agent chats can run on is ready: which ones is the page's agents list.
func connectedLine(_ agents: [[String: Any]]) -> String? {
  let ready = agents.contains {
    $0["on"] as? Bool != false && $0["runs"] as? Bool != false && $0["state"] as? String == "ready"
  }
  return ready ? "Connected" : nil
}
