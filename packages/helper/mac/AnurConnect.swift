// Anur Connect: a menu-bar app that keeps the map's helper running, so a web
// page can reach the person's own agent. It shows how the helper stands and
// passes on anur-connect:// links.
import AppKit
import ServiceManagement

/// A paired page reconnects by itself within this long; only without one does a new tab open.
let WAKE_S = 4.0

struct Settings {
  let origin: String
  let dir: URL
  let port: Int?
  let model: String?
  let opens: Bool

  static func read(mapURL: String?) -> Settings {
    let env = ProcessInfo.processInfo.environment
    let url = URL(string: env["ANUR_MAP_URL"] ?? mapURL ?? "http://localhost:4390")
    var origin = "\(url?.scheme ?? "http")://\(url?.host ?? "localhost")"
    if let port = url?.port { origin += ":\(port)" }
    let dir =
      env["ANUR_MAP_DIR"].map { URL(fileURLWithPath: $0) }
      ?? FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Anur Connect")
    return Settings(origin: origin, dir: dir, port: env["ANUR_MAP_PORT"].flatMap(Int.init), model: env["ANUR_MAP_MODEL"], opens: env["ANUR_MAP_OPEN"] != "0")
  }
}

/// In Chrome by name: Safari can't reach the helper from a hosted page.
func openMap(_ link: String, _ settings: Settings) {
  guard settings.opens, let url = URL(string: link) else { return }
  let chrome = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.google.Chrome")
  if let chrome {
    NSWorkspace.shared.open([url], withApplicationAt: chrome, configuration: NSWorkspace.OpenConfiguration())
  } else {
    NSWorkspace.shared.open(url)
  }
}

func loadShared() throws -> Shared {
  if let path = ProcessInfo.processInfo.environment["ANUR_SHARED"] { return try Shared.load(URL(fileURLWithPath: path)) }
  guard let url = Bundle.main.url(forResource: "shared", withExtension: "json") else { throw HelperError("Anur Connect is damaged: download it again") }
  return try Shared.load(url)
}

final class Connect: NSObject, NSApplicationDelegate {
  private var item: NSStatusItem?
  private let state = NSMenuItem(title: "Starting…", action: nil, keyEquivalent: "")
  private let atLogin = NSMenuItem(title: "Open at Login", action: #selector(toggleLogin), keyEquivalent: "")
  private var helper: Helper?
  private var updater: Updater?
  /// Listening; until then there's no link to open.
  private var ready = false
  /// How the helper last stood, said again once an update has stopped showing.
  private var last: Helper.Status?
  /// The version being put in, while an update shows on the icon.
  private var updating: (phase: UpdatePhase, version: String)?
  /// Turns the sphere while an update comes down and goes in.
  private var spin: Timer?
  private let settings = Settings.read(mapURL: Bundle.main.object(forInfoDictionaryKey: "AnurMapURL") as? String)

  func applicationDidFinishLaunching(_ note: Notification) {
    let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    item.button?.image = Connect.mark()
    item.button?.toolTip = "Anur Connect"
    let menu = NSMenu()
    state.isEnabled = false
    menu.addItem(state)
    menu.addItem(.separator())
    menu.addItem(withTitle: "Open My Map", action: #selector(openMyMap), keyEquivalent: "")
    menu.addItem(atLogin)
    menu.addItem(.separator())
    menu.addItem(withTitle: "Quit Anur Connect", action: #selector(quit), keyEquivalent: "q")
    for entry in menu.items { entry.target = self }
    item.menu = menu
    self.item = item
    showLogin()
    start()
  }

  /// Anur's small logo for the menu bar: a disc with its 80 dots cut out, as a template so
  /// the menu bar tints it like the system icons (white on dark, black on light). Nearer dots
  /// cut through; far ones only thin the disc, so the sphere keeps its depth.
  /// `turn` spins it about its axis: 0 is the icon's resting angle.
  private static func mark(turn: Double = 0) -> NSImage {
    let image = NSImage(size: NSSize(width: 18, height: 18), flipped: true) { rect in
      let n = 80, golden = Double.pi * (3 - 5.0.squareRoot()), ry = 0.62 + turn, rx = 0.45
      guard let ctx = NSGraphicsContext.current?.cgContext else { return false }
      let k = rect.width / 16
      NSColor.black.setFill()
      NSBezierPath(ovalIn: rect.insetBy(dx: 0.5 * k, dy: 0.5 * k)).fill()
      var dots: [(x: Double, y: Double, r: Double, o: Double)] = []
      for i in 0..<n {
        let inc = acos(1 - 2 * (Double(i) + 0.5) / Double(n))
        let x = sin(inc) * cos(golden * Double(i)), y = sin(inc) * sin(golden * Double(i)), z = cos(inc)
        let x1 = x * cos(ry) - z * sin(ry), z1 = x * sin(ry) + z * cos(ry)
        let y2 = y * cos(rx) - z1 * sin(rx), d = (y * sin(rx) + z1 * cos(rx) + 1) / 2
        dots.append((8 + x1 * 6.6, 8 - y2 * 6.6, 0.22 + d * 0.41, 0.45 + d * 0.55))
      }
      ctx.setBlendMode(.destinationOut)
      for dot in dots.sorted(by: { $0.o < $1.o }) {
        ctx.setFillColor(CGColor(gray: 0, alpha: dot.o))
        ctx.fillEllipse(in: CGRect(x: (dot.x - dot.r) * k, y: (dot.y - dot.r) * k,
                                   width: 2 * dot.r * k, height: 2 * dot.r * k))
      }
      return true
    }
    image.isTemplate = true
    return image
  }

  private func start() {
    do {
      let helper = try Helper(shared: loadShared(), origin: settings.origin, dir: settings.dir, model: settings.model)
      helper.onStatus = { [weak self] status in self?.show(status) }
      self.helper = helper
      let port = settings.port ?? helper.shared.defaultPort
      helper.start(port: port, retry: true, taken: { [weak self] in
        self?.state.title = "Another Anur Connect is running: quit it"
      }) { [weak self] result in
        guard let self else { return }
        switch result {
        case .success:
          self.ready = true
          self.state.title = "Waiting for your map"
          self.wake()
          let updater = Updater(idle: { [weak self] in self?.helper?.idle ?? true })
          updater.onPhase = { [weak self] phase, version in self?.showUpdate(phase, version) }
          self.updater = updater
          updater.start()
          // The page can ask for it now, and is told each step (34.2).
          helper.canUpdate = { updater.canUpdate }
          helper.newer = { updater.available }
          helper.update = { tell in updater.updateNow(tell) }
        case .failure(let error):
          self.state.title = "Couldn't start: \(error)"
        }
      }
    } catch {
      state.title = "\(error)"
    }
  }

  private func show(_ status: Helper.Status) {
    last = status
    // An update under way says so in the menu until it ends.
    if updating != nil { return }
    state.title =
      status.agent == "missing" ? "No agent found on this Mac"
      : status.agent == "signed-out" ? "Your agent isn't signed in"
      : status.pages == 0 ? "Waiting for your map"
      : status.agent ?? "Connected"
  }

  /// An update under way, on the menu-bar icon: the sphere turns while the new version comes down
  /// and goes in, and stands still and dim while it waits, and the menu's first line and the tooltip say which. Nothing shows while
  /// it only checks, or once it's done: the app opens again as the new version.
  private func showUpdate(_ phase: UpdatePhase, _ version: String?) {
    switch phase {
    case .downloading, .restarting, .waiting:
      let version = version ?? ""
      updating = (phase, version)
      let says =
        phase == .waiting
        ? "Updating to \(version) once the chat running now ends"
        : "Updating to \(version)…"
      state.title = says
      item?.button?.toolTip = says
      if phase == .waiting {
        stopSpin()
        item?.button?.alphaValue = 0.5
      } else if spin == nil {
        // One turn every four seconds, 24 frames a second: cheap at 18 points.
        var turn = 0.0
        spin = Timer.scheduledTimer(withTimeInterval: 1.0 / 24, repeats: true) { [weak self] _ in
          turn += 2 * Double.pi / 96
          self?.item?.button?.image = Connect.mark(turn: turn)
        }
      }
    case .checking:
      break
    case .latest, .failed, .unsupported:
      updating = nil
      stopSpin()
      item?.button?.toolTip = "Anur Connect"
      if let last { show(last) } else { state.title = "Waiting for your map" }
    }
  }

  private func stopSpin() {
    spin?.invalidate()
    spin = nil
    item?.button?.image = Connect.mark()
    item?.button?.alphaValue = 1
  }

  private func wake() {
    DispatchQueue.main.asyncAfter(deadline: .now() + WAKE_S) { [weak self] in
      guard let self, self.ready, let helper = self.helper, helper.pageCount == 0 else { return }
      openMap(helper.link(), self.settings)
    }
  }

  /// anur-connect://open: the map opens unless a paired page reconnects by itself.
  func application(_ application: NSApplication, open urls: [URL]) { wake() }

  /// Opened again from Finder, the Dock or Spotlight: the map opens.
  func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
    openMyMap()
    return false
  }

  @objc private func openMyMap() {
    if ready, let helper { openMap(helper.link(), settings) }
  }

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

  func applicationWillTerminate(_ note: Notification) { helper?.close() }
}
