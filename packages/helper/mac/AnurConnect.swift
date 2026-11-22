// Anur Connect: a menu-bar app that keeps the map's helper running, so a web
// page can reach the person's own agent. The helper does the work; this app
// starts it, shows how it stands, and passes on anur-connect:// links.
import AppKit
import ServiceManagement

final class Connect: NSObject, NSApplicationDelegate {
  private var item: NSStatusItem?
  private let state = NSMenuItem(title: "Starting…", action: nil, keyEquivalent: "")
  private let atLogin = NSMenuItem(title: "Open at Login", action: #selector(toggleLogin), keyEquivalent: "")
  private var child: Process?
  private var input: FileHandle?
  private var quitting = false
  private var starts: [Date] = []

  func applicationDidFinishLaunching(_ note: Notification) {
    let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    item.button?.image = Connect.mark()
    item.button?.toolTip = "Anur Connect"
    let menu = NSMenu()
    state.isEnabled = false
    menu.addItem(state)
    menu.addItem(.separator())
    menu.addItem(withTitle: "Open My Map", action: #selector(openMap), keyEquivalent: "")
    menu.addItem(atLogin)
    menu.addItem(.separator())
    menu.addItem(withTitle: "Quit Anur Connect", action: #selector(quit), keyEquivalent: "q")
    for entry in menu.items { entry.target = self }
    item.menu = menu
    self.item = item
    showLogin()
    start()
  }

  /** Anur's rounded diamond, drawn as a template so the menu bar tints it. */
  private static func mark() -> NSImage {
    let image = NSImage(size: NSSize(width: 18, height: 18), flipped: false) { rect in
      let side = rect.width * 0.62
      let square = NSRect(x: rect.midX - side / 2, y: rect.midY - side / 2, width: side, height: side)
      let path = NSBezierPath(roundedRect: square, xRadius: side * 0.2, yRadius: side * 0.2)
      var turn = AffineTransform(translationByX: rect.midX, byY: rect.midY)
      turn.rotate(byDegrees: 45)
      turn.translate(x: -rect.midX, y: -rect.midY)
      path.transform(using: turn)
      NSColor.black.setFill()
      path.fill()
      return true
    }
    image.isTemplate = true
    return image
  }

  private func start() {
    guard let program = Bundle.main.url(forResource: "anur-helper", withExtension: nil) else {
      state.title = "Anur Connect is damaged: download it again"
      return
    }
    // A helper that keeps stopping isn't restarted forever.
    starts = starts.filter { $0.timeIntervalSinceNow > -60 } + [Date()]
    if starts.count > 5 {
      state.title = "Stopped: quit and open Anur Connect again"
      return
    }
    let process = Process()
    process.executableURL = program
    var env = ProcessInfo.processInfo.environment
    env["ANUR_HELPER_APP"] = "1"
    if env["ANUR_MAP_URL"] == nil, let url = Bundle.main.object(forInfoDictionaryKey: "AnurMapURL") as? String {
      env["ANUR_MAP_URL"] = url
    }
    process.environment = env
    let stdin = Pipe()
    let stdout = Pipe()
    process.standardInput = stdin
    process.standardOutput = stdout
    process.standardError = FileHandle.nullDevice
    var pending = Data()
    stdout.fileHandleForReading.readabilityHandler = { [weak self] handle in
      pending.append(handle.availableData)
      while let end = pending.firstIndex(of: 0x0A) {
        let line = pending.subdata(in: pending.startIndex..<end)
        pending.removeSubrange(pending.startIndex...end)
        DispatchQueue.main.async { self?.heard(line) }
      }
    }
    process.terminationHandler = { [weak self] _ in
      DispatchQueue.main.async {
        guard let self, !self.quitting else { return }
        self.state.title = "Restarting…"
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { self.start() }
      }
    }
    do {
      try process.run()
      child = process
      input = stdin.fileHandleForWriting
    } catch {
      state.title = "Couldn't start: \(error.localizedDescription)"
    }
  }

  private func heard(_ line: Data) {
    guard let event = try? JSONSerialization.jsonObject(with: line) as? [String: Any] else { return }
    switch event["event"] as? String {
    case "status":
      let pages = event["pages"] as? Int ?? 0
      let agent = event["agent"] as? String
      state.title =
        agent == "missing" ? "No agent found on this Mac"
        : agent == "signed-out" ? "Your agent isn't signed in"
        : pages == 0 ? "Waiting for your map"
        : agent ?? "Connected"
    case "failed":
      quitting = true
      state.title =
        event["reason"] as? String == "in-use"
        ? "Another helper is already running" : "Couldn't start"
    default:
      break
    }
  }

  private func send(_ command: String) {
    input?.write(Data("\(command)\n".utf8))
  }

  /** anur-connect://open: the map opens unless a paired page reconnects by itself. */
  func application(_ application: NSApplication, open urls: [URL]) {
    send("wake")
  }

  @objc private func openMap() { send("open") }

  @objc private func toggleLogin() {
    let service = SMAppService.mainApp
    do {
      if service.status == .enabled { try service.unregister() } else { try service.register() }
    } catch {
      state.title = "Open at Login: \(error.localizedDescription)"
    }
    showLogin()
  }

  private func showLogin() {
    atLogin.state = SMAppService.mainApp.status == .enabled ? .on : .off
  }

  @objc private func quit() { NSApp.terminate(nil) }

  func applicationWillTerminate(_ note: Notification) {
    quitting = true
    try? input?.close()
    child?.terminate()
    child?.waitUntilExit()
  }
}

let app = NSApplication.shared
let connect = Connect()
app.delegate = connect
app.setActivationPolicy(.accessory)
app.run()
