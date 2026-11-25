// The paired page's socket on loopback. The browser's handshake is checked
// (origin, host, code or token) before the socket opens.
import Foundation
import Network

final class Page {
  let connection: NWConnection
  var onText: (String) -> Void = { _ in }
  var onOpen: () -> Void = {}
  /// Every end, also of a handshake that was refused; `wasOpen` says which.
  var onGone: (_ wasOpen: Bool) -> Void = { _ in }
  private(set) var open = false
  private var gone = false

  init(_ connection: NWConnection) { self.connection = connection }

  func start() {
    connection.stateUpdateHandler = { [weak self] state in
      guard let self else { return }
      switch state {
      case .ready:
        self.open = true
        self.onOpen()
        self.receive()
      case .failed, .cancelled:
        self.end()
      default:
        break
      }
    }
    connection.start(queue: .main)
  }

  func send(_ message: [String: Any]) {
    guard open, !gone else { return }
    let meta = NWProtocolWebSocket.Metadata(opcode: .text)
    let context = NWConnection.ContentContext(identifier: "text", metadata: [meta])
    connection.send(content: Data(jsonText(message).utf8), contentContext: context, completion: .idempotent)
  }

  /// Closed for a message it couldn't read.
  func refuse() {
    let meta = NWProtocolWebSocket.Metadata(opcode: .close)
    meta.closeCode = .protocolCode(.policyViolation)
    let context = NWConnection.ContentContext(identifier: "close", metadata: [meta])
    connection.send(content: Data("not understood".utf8), contentContext: context, completion: .contentProcessed { [connection] _ in
      // A plain cancel waits on the browser, which waits on us.
      connection.forceCancel()
    })
    end()
  }

  func close() {
    connection.cancel()
    DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [connection] in connection.forceCancel() }
    end()
  }

  private func end() {
    guard !gone else { return }
    gone = true
    let wasOpen = open
    open = false
    onGone(wasOpen)
  }

  private func receive() {
    connection.receiveMessage { [weak self] data, context, _, error in
      guard let self, !self.gone else { return }
      if error != nil { self.close(); return }
      let meta = context?.protocolMetadata(definition: NWProtocolWebSocket.definition) as? NWProtocolWebSocket.Metadata
      if meta?.opcode == .close { self.close(); return }
      if meta?.opcode == .text, let data {
        self.onText(String(decoding: data, as: UTF8.self))
      }
      self.receive()
    }
  }
}

final class PageListener {
  private let listener: NWListener
  var onPage: (Page) -> Void = { _ in }

  /// `allows` sees the origin, host and subprotocols the browser asked with.
  init(port: Int, subprotocol: String, maxBytes: Int, allows: @escaping (String?, String?, [String]) -> Bool) throws {
    let ws = NWProtocolWebSocket.Options()
    ws.autoReplyPing = true
    ws.maximumMessageSize = maxBytes
    ws.setClientRequestHandler(.main) { protocols, headers in
      let header = { (name: String) in headers.first { $0.name.lowercased() == name }?.value }
      // Chrome's list comes split on commas with the spaces kept.
      let ok = allows(header("origin"), header("host"), protocols.map { $0.trimmingCharacters(in: .whitespaces) })
      // Never echo the code or token back.
      return NWProtocolWebSocket.Response(status: ok ? .accept : .reject, subprotocol: ok ? subprotocol : nil, additionalHeaders: nil)
    }
    let params = NWParameters.tcp
    params.defaultProtocolStack.applicationProtocols.insert(ws, at: 0)
    params.allowLocalEndpointReuse = true
    params.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: UInt16(port))!)
    listener = try NWListener(using: params)
  }

  /// Ready with its port, or failed (the port taken).
  func start(_ done: @escaping (Result<Int, Error>) -> Void) {
    var told = false
    listener.stateUpdateHandler = { [weak self] state in
      guard !told else { return }
      switch state {
      case .ready:
        told = true
        done(.success(Int(self?.listener.port?.rawValue ?? 0)))
      // A port in use leaves it waiting for good, so that's a failure too.
      case .failed(let error), .waiting(let error):
        told = true
        self?.listener.cancel()
        done(.failure(error))
      default:
        break
      }
    }
    listener.newConnectionHandler = { [weak self] connection in
      let page = Page(connection)
      self?.onPage(page)
      page.start()
    }
    listener.start(queue: .main)
  }

  func stop() { listener.cancel() }
}
