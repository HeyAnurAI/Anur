// Just enough MCP over HTTP for the map's tools, on its own loopback port,
// for the agent of each turn running now and nothing else.
import Foundation
import Network

private let BODY_MAX = 2_000_000

struct Request {
  let method: String
  let path: String
  let headers: [String: String]
  let body: Data
}

/// One request from the front of `buffer`, or nil until it's all there.
func readRequest(_ buffer: inout Data) throws -> Request? {
  guard let end = buffer.range(of: Data("\r\n\r\n".utf8)) else {
    if buffer.count > 64_000 { throw HelperError("headers too big") }
    return nil
  }
  let head = String(decoding: buffer[buffer.startIndex..<end.lowerBound], as: UTF8.self)
  var lines = head.components(separatedBy: "\r\n")
  let first = lines.removeFirst().split(separator: " ")
  guard first.count >= 2 else { throw HelperError("bad request line") }
  var headers: [String: String] = [:]
  for line in lines {
    guard let colon = line.firstIndex(of: ":") else { continue }
    let name = line[..<colon].trimmingCharacters(in: .whitespaces).lowercased()
    headers[name] = line[line.index(after: colon)...].trimmingCharacters(in: .whitespaces)
  }
  var at = end.upperBound
  var body = Data()
  if headers["transfer-encoding"]?.lowercased().contains("chunked") == true {
    while true {
      guard let lineEnd = buffer[at...].range(of: Data("\r\n".utf8)) else { return nil }
      let sizeText = String(decoding: buffer[at..<lineEnd.lowerBound], as: UTF8.self).split(separator: ";").first ?? ""
      guard let size = Int(sizeText.trimmingCharacters(in: .whitespaces), radix: 16) else { throw HelperError("bad chunk") }
      if body.count + size > BODY_MAX { throw HelperError("too big") }
      let start = lineEnd.upperBound
      if size == 0 {
        guard let trailerEnd = buffer[start...].range(of: Data("\r\n".utf8)) else { return nil }
        at = trailerEnd.upperBound
        break
      }
      guard buffer.count >= start + size + 2 else { return nil }
      body.append(buffer[start..<(start + size)])
      at = start + size + 2
    }
  } else {
    let length = Int(headers["content-length"] ?? "0") ?? 0
    if length > BODY_MAX { throw HelperError("too big") }
    guard buffer.count - at >= length else { return nil }
    body = Data(buffer[at..<(at + length)])
    at += length
  }
  buffer.removeSubrange(buffer.startIndex..<at)
  return Request(method: String(first[0]), path: String(first[1]), headers: headers, body: body)
}

final class ToolServer {
  typealias Respond = (Int, Data?) -> Void
  private let listener: NWListener
  private(set) var port = 0
  /// Answers a request that passed the checks here; the turn is found by its bearer.
  var handle: (Request, @escaping Respond) -> Void = { _, respond in respond(404, nil) }

  init() throws {
    let params = NWParameters.tcp
    params.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: .any)
    listener = try NWListener(using: params)
  }

  func start(_ done: @escaping (Result<Int, Error>) -> Void) {
    var told = false
    listener.stateUpdateHandler = { [weak self] state in
      guard let self, !told else { return }
      switch state {
      case .ready:
        told = true
        self.port = Int(self.listener.port?.rawValue ?? 0)
        done(.success(self.port))
      case .failed(let error):
        told = true
        done(.failure(error))
      default:
        break
      }
    }
    listener.newConnectionHandler = { [weak self] connection in
      connection.start(queue: .main)
      self?.read(connection, Data())
    }
    listener.start(queue: .main)
  }

  func stop() { listener.cancel() }

  private func read(_ connection: NWConnection, _ had: Data) {
    connection.receive(minimumIncompleteLength: 1, maximumLength: 256_000) { [weak self] data, _, complete, error in
      guard let self else { return }
      var buffer = had
      if let data { buffer.append(data) }
      do {
        if let request = try readRequest(&buffer) {
          self.handle(request) { status, body in
            self.reply(connection, status, body)
            self.read(connection, buffer)
          }
          return
        }
      } catch {
        self.reply(connection, 400, nil, close: true)
        return
      }
      if complete || error != nil { connection.cancel(); return }
      self.read(connection, buffer)
    }
  }

  private func reply(_ connection: NWConnection, _ status: Int, _ body: Data?, close: Bool = false) {
    let reason = [200: "OK", 202: "Accepted", 400: "Bad Request", 404: "Not Found", 405: "Method Not Allowed"][status] ?? "Error"
    var head = "HTTP/1.1 \(status) \(reason)\r\nContent-Length: \(body?.count ?? 0)\r\n"
    if body != nil { head += "Content-Type: application/json\r\n" }
    head += close ? "Connection: close\r\n\r\n" : "Connection: keep-alive\r\n\r\n"
    var out = Data(head.utf8)
    if let body { out.append(body) }
    connection.send(content: out, completion: .contentProcessed { _ in if close { connection.cancel() } })
  }
}

/// The answer to one JSON-RPC request; nil for a notification, which has none.
func answerMcp(_ body: Data, shared: Shared, run: @escaping (_ name: String, _ args: [String: Any], _ said: @escaping (Bool, String) -> Void) -> Void, done: @escaping ([String: Any]?) -> Void) {
  guard let rpc = try? JSONSerialization.jsonObject(with: body) as? [String: Any], let method = rpc["method"] as? String else {
    done(["jsonrpc": "2.0", "id": NSNull(), "error": ["code": -32600, "message": "Invalid request"]])
    return
  }
  guard let id = rpc["id"], !(id is NSNull) else { done(nil); return }
  let params = rpc["params"] as? [String: Any] ?? [:]
  let result = { (value: [String: Any]) in done(["jsonrpc": "2.0", "id": id, "result": value]) }
  switch method {
  case "initialize":
    result([
      "protocolVersion": params["protocolVersion"] as? String ?? "2025-06-18",
      "capabilities": ["tools": [String: Any]()],
      "serverInfo": ["name": shared.server, "version": "0.0.0"],
    ])
  case "ping":
    result([:])
  case "tools/list":
    result(["tools": shared.toolsFor(voiceOn: voiceIsOn())])
  case "tools/call":
    let name = params["name"] as? String ?? ""
    let text = { (ok: Bool, text: String) in
      result(["content": [["type": "text", "text": text]], "isError": !ok])
    }
    guard shared.toolNames.contains(name) else { text(false, "Not understood: there's no tool \(name)."); return }
    guard let args = (params["arguments"] ?? [String: Any]()) as? [String: Any] else {
      text(false, "Not understood: arguments must be an object.")
      return
    }
    run(name, args, text)
  default:
    done(["jsonrpc": "2.0", "id": id, "error": ["code": -32601, "message": "No method \(method)"]])
  }
}
