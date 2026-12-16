// What TypeScript shares with the app (src/shared.ts): the prompt, the tools
// and the protocol's numbers, bundled as shared.json.
import Foundation

struct Shared {
  let subprotocol: String
  let defaultPort: Int
  let protocolVersion: Int
  let codeMs: Double
  let system: String
  let agent: [String: String]
  /// Every agent Anur supports (34.1): id, name, install, and `min` where Anur needs one.
  let agents: [[String: String]]
  let server: String
  let tools: [[String: Any]]
  /// Claude Code's own tools a thinking chat gets, as on the Mac; empty in an older shared.json.
  let thinkingTools: [String]
  /// Loaded with the prompt while voice mode is on (VoiceHost.swift); empty in an older shared.json.
  let voiceUpFront: [String]
  /// The Mac app's requests a page may send as `call`, for a space (Design - Web Spaces); empty in an older shared.json.
  let spaceCalls: [String]

  /// The tools a turn lists, with voice's loaded up front while voice mode is on.
  func toolsFor(voiceOn: Bool) -> [[String: Any]] {
    guard voiceOn else { return tools }
    return tools.map { t in
      guard let name = t["name"] as? String, voiceUpFront.contains(name) else { return t }
      var up = t
      up["_meta"] = ["anthropic/alwaysLoad": true]
      return up
    }
  }

  var toolNames: [String] { tools.compactMap { $0["name"] as? String } }
  /// Claude Code's permission prompts come here (32.6): the page answers them.
  let permissionTool = "ask_permission"

  static func load(_ url: URL) throws -> Shared {
    let data = try Data(contentsOf: url)
    guard let j = try JSONSerialization.jsonObject(with: data) as? [String: Any],
      let subprotocol = j["subprotocol"] as? String,
      let defaultPort = j["defaultPort"] as? Int,
      let protocolVersion = j["protocolVersion"] as? Int,
      let codeMs = j["codeMs"] as? Double,
      let system = j["system"] as? String,
      let agent = j["agent"] as? [String: String],
      let agents = j["agents"] as? [[String: String]],
      let server = j["server"] as? String,
      let tools = j["tools"] as? [[String: Any]]
    else { throw HelperError("shared.json is damaged") }
    return Shared(
      subprotocol: subprotocol, defaultPort: defaultPort, protocolVersion: protocolVersion,
      codeMs: codeMs, system: system, agent: agent, agents: agents, server: server, tools: tools,
      thinkingTools: j["thinkingTools"] as? [String] ?? [],
      voiceUpFront: j["voiceUpFront"] as? [String] ?? [],
      spaceCalls: j["spaceCalls"] as? [String] ?? [])
  }
}

struct HelperError: Error, CustomStringConvertible {
  let description: String
  init(_ text: String) { description = text }
}

func randomHex(_ bytes: Int) -> String {
  var buffer = [UInt8](repeating: 0, count: bytes)
  precondition(SecRandomCopyBytes(kSecRandomDefault, bytes, &buffer) == errSecSuccess)
  return buffer.map { String(format: "%02x", $0) }.joined()
}

func nowMs() -> Double { Date().timeIntervalSince1970 * 1000 }

func jsonText(_ value: Any) -> String {
  let data = (try? JSONSerialization.data(withJSONObject: value, options: [.withoutEscapingSlashes])) ?? Data("null".utf8)
  return String(decoding: data, as: UTF8.self)
}
