// Who may drive the agent: one page's origin, holding a one-time code from the
// link or the token that code was traded for. Any site can reach a loopback
// port, so both are needed.
import Foundation

private func same(_ a: String, _ b: String) -> Bool {
  let x = Array(a.utf8)
  let y = Array(b.utf8)
  guard x.count == y.count else { return false }
  var diff: UInt8 = 0
  for i in 0..<x.count { diff |= x[i] ^ y[i] }
  return diff == 0
}

/// The token kept for this Mac, made the first time.
func keptToken(_ dir: URL) throws -> String {
  let file = dir.appendingPathComponent("token")
  if let kept = try? String(contentsOf: file, encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines),
    kept.range(of: "^[0-9a-f]{64}$", options: .regularExpression) != nil
  {
    return kept
  }
  let token = randomHex(32)
  try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
  try writePrivate(file, Data(token.utf8))
  return token
}

/// Written readable by this account only.
func writePrivate(_ file: URL, _ data: Data) throws {
  FileManager.default.createFile(atPath: file.path, contents: nil, attributes: [.posixPermissions: 0o600])
  try data.write(to: file)
  try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
}

final class Pairing {
  private let token: String
  private let origin: String
  private let subprotocol: String
  private let codeMs: Double
  var host: () -> String = { "" }
  private var code: (value: String, until: Double)?

  init(token: String, origin: String, subprotocol: String, codeMs: Double) {
    self.token = token
    self.origin = origin
    self.subprotocol = subprotocol
    self.codeMs = codeMs
  }

  /// A code for the link: one use, ten minutes. A new one replaces the last.
  func newCode() -> (value: String, until: Double) {
    let made = (value: randomHex(24), until: (nowMs() + codeMs).rounded())
    code = made
    return made
  }

  func allows(origin: String?, host: String?, protocols: [String]) -> Bool {
    // The host is checked too: a name rebound to 127.0.0.1 carries its own.
    guard origin == self.origin, host == self.host(), protocols.contains(subprotocol) else { return false }
    for p in protocols {
      if p.hasPrefix("token."), same(String(p.dropFirst(6)), token) { return true }
      if p.hasPrefix("code."), let c = code, c.until > nowMs(), same(String(p.dropFirst(5)), c.value) {
        code = nil
        return true
      }
    }
    return false
  }
}
