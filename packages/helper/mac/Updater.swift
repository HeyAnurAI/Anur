// Anur Connect updates itself: a minute after launch and every six hours after, it asks which
// version is out and, while no agent turn is running, swaps in the new app and opens it again.
import AppKit
import Security

/// Where the latest release is named: `{"version": "0.3.0", "url": "https://…/Anur-Connect-0.3.0.zip"}`.
let UPDATE_FEED = "https://apps.heyanur.ai/apps/Anur-Connect.json"
/// Only an app signed by Anur's Developer ID, as this one, is ever swapped in.
let UPDATE_REQUIREMENT =
  "anchor apple generic and identifier \"ai.heyanur.anur-connect\" and certificate leaf[subject.OU] = \"D3YY6RV4C3\""
/// A minute after launch, so the check never competes with starting up; then every minute until idle.
let UPDATE_WAIT_S = 60.0
/// How often a running app asks again, so one left open for days still updates.
let UPDATE_EVERY_S = 6 * 60 * 60.0
/// Downloads go in this one folder in the temporary folder, each in its own, removed once
/// it's swapped in or fails; the folder itself goes at launch.
let DOWNLOADS = "Anur Connect updates"

struct Release: Decodable {
  let version: String
  let url: String
}

/// Whether version `a` is later than `b`, compared number by number: 0.10.0 is after 0.9.1.
func isNewer(_ a: String, than b: String) -> Bool {
  let x = a.split(separator: ".").map { Int($0) ?? 0 }
  let y = b.split(separator: ".").map { Int($0) ?? 0 }
  for i in 0..<max(x.count, y.count) {
    let p = i < x.count ? x[i] : 0
    let q = i < y.count ? y[i] : 0
    if p != q { return p > q }
  }
  return false
}

/// The app at `url` is signed by Anur, intact, for every architecture it carries.
func signedByAnur(_ url: URL) -> Bool {
  var code: SecStaticCode?
  var requirement: SecRequirement?
  guard SecStaticCodeCreateWithPath(url as CFURL, [], &code) == errSecSuccess, let code,
    SecRequirementCreateWithString(UPDATE_REQUIREMENT as CFString, [], &requirement) == errSecSuccess,
    let requirement
  else { return false }
  let flags = SecCSFlags(rawValue: kSecCSCheckAllArchitectures | kSecCSStrictValidate | kSecCSCheckNestedCode)
  return SecStaticCodeCheckValidity(code, flags, requirement) == errSecSuccess
}

/// How an update asked for by the page stands, as the page shows it (34.2).
enum UpdatePhase: String {
  /// Asking which version is out.
  case checking
  /// Downloading the newer one and checking Anur's signature on it.
  case downloading
  /// Downloaded: waiting for the agent turn running now to finish.
  case waiting
  /// Swapping the app in and opening it again; the page reconnects by itself.
  case restarting
  /// Nothing newer is out.
  case latest
  /// It couldn't: the feed, the download or the signature.
  case failed
  /// This app can't replace itself: run from the disk image, or a dev build.
  case unsupported
}

final class Updater {
  private let current: String
  private let bundle: URL
  private let idle: () -> Bool
  private let feed: URL
  /// A newer version is downloaded and waiting to go in: no more checks.
  private var found = false
  /// Every step of an update, whoever started it (the schedule or the page): the menu bar shows it.
  var onPhase: (UpdatePhase, String?) -> Void = { _, _ in }

  init(idle: @escaping () -> Bool) {
    current = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"
    bundle = Bundle.main.bundleURL
    self.idle = idle
    // ANUR_UPDATE_FEED stands in for the real feed in a check run.
    feed = URL(string: ProcessInfo.processInfo.environment["ANUR_UPDATE_FEED"] ?? UPDATE_FEED)!
  }

  /// Whether this app can replace itself: not run from the disk image, and not a dev build.
  var canUpdate: Bool {
    bundle.pathExtension == "app" && signedByAnur(bundle)
      && FileManager.default.isWritableFile(atPath: bundle.deletingLastPathComponent().path)
  }

  /// A minute after launch, then every six hours. An app it can't replace never checks.
  func start() {
    // Off the main queue: it must never hold up the menu bar's icon or the page (2026-12-08).
    DispatchQueue.global(qos: .utility).async { Updater.clearDownloads() }
    guard canUpdate else { return }
    DispatchQueue.main.asyncAfter(deadline: .now() + UPDATE_WAIT_S) { self.scheduled() }
  }

  /// Downloads an earlier version left behind. Only their own folder is removed: the
  /// temporary folder itself was listed once, and with 177,000 entries in it that held
  /// the app for 5 to 15 seconds at launch.
  private static func clearDownloads() {
    try? FileManager.default.removeItem(at: FileManager.default.temporaryDirectory.appendingPathComponent(DOWNLOADS))
  }

  private func scheduled() {
    guard !found else { return }
    DispatchQueue.main.asyncAfter(deadline: .now() + UPDATE_EVERY_S) { self.scheduled() }
    check(tell: { _, _ in }, wait: UPDATE_WAIT_S)
  }

  /// Now, as the page asks (34.2): the same check, download and swap, each step told as it goes.
  /// A swap already waiting is told again rather than started twice.
  func updateNow(_ tell: @escaping (UpdatePhase, String?) -> Void) {
    guard canUpdate else { return tell(.unsupported, nil) }
    if let waiting { return tell(idle() ? .restarting : .waiting, waiting) }
    check(tell: tell, wait: 2)
  }

  /// The version downloaded and waiting to go in, once there is one.
  private var waiting: String?
  /// A newer version the feed named, once a check has seen one: the page's agents list says it's ready (34.3).
  private(set) var available: String?

  private func check(tell asked: @escaping (UpdatePhase, String?) -> Void, wait: Double) {
    let tell = { [weak self] (phase: UpdatePhase, version: String?) in
      self?.onPhase(phase, version)
      asked(phase, version)
    }
    tell(.checking, nil)
    let request = URLRequest(url: feed, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30)
    URLSession.shared.dataTask(with: request) { data, response, _ in
      guard let data, (response as? HTTPURLResponse)?.statusCode == 200,
        let release = try? JSONDecoder().decode(Release.self, from: data), let url = URL(string: release.url)
      else { return DispatchQueue.main.async { tell(.failed, nil) } }
      guard isNewer(release.version, than: self.current) else {
        return DispatchQueue.main.async { tell(.latest, self.current) }
      }
      DispatchQueue.main.async {
        self.available = release.version
        tell(.downloading, release.version)
      }
      self.download(url, version: release.version, tell: tell, wait: wait)
    }.resume()
  }

  private func download(_ url: URL, version: String, tell: @escaping (UpdatePhase, String?) -> Void, wait: Double) {
    URLSession.shared.downloadTask(with: url) { file, response, _ in
      let fm = FileManager.default
      let dir = fm.temporaryDirectory.appendingPathComponent(DOWNLOADS).appendingPathComponent(UUID().uuidString)
      let failed = {
        try? fm.removeItem(at: dir)
        DispatchQueue.main.async { tell(.failed, version) }
      }
      guard let file, (response as? HTTPURLResponse)?.statusCode == 200 else { return failed() }
      let zip = dir.appendingPathComponent("update.zip")
      let app = dir.appendingPathComponent("Anur Connect.app")
      do {
        try fm.createDirectory(at: dir, withIntermediateDirectories: true)
        try fm.moveItem(at: file, to: zip)
        let unzip = Process()
        unzip.executableURL = URL(fileURLWithPath: "/usr/bin/ditto")
        unzip.arguments = ["-x", "-k", zip.path, dir.path]
        try unzip.run()
        unzip.waitUntilExit()
      } catch { return failed() }
      let got = Bundle(url: app)?.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String
      guard fm.fileExists(atPath: app.path), got == version, signedByAnur(app) else { return failed() }
      DispatchQueue.main.async {
        self.found = true
        self.waiting = version
        self.installWhenIdle(app, version: version, tell: tell, wait: wait)
      }
    }.resume()
  }

  /// Waits for no agent turn to be running, then swaps the app and opens the new one.
  private func installWhenIdle(_ app: URL, version: String, tell: @escaping (UpdatePhase, String?) -> Void, wait: Double) {
    guard idle() else {
      tell(.waiting, version)
      DispatchQueue.main.asyncAfter(deadline: .now() + wait) { self.installWhenIdle(app, version: version, tell: tell, wait: wait) }
      return
    }
    tell(.restarting, version)
    // The download goes once the swap has moved the new app out of it, or failed.
    defer { try? FileManager.default.removeItem(at: app.deletingLastPathComponent()) }
    do {
      _ = try FileManager.default.replaceItemAt(bundle, withItemAt: app)
      // Opens once this one has quit and let go of its port; the paired page reconnects by itself.
      let reopen = Process()
      reopen.executableURL = URL(fileURLWithPath: "/bin/sh")
      reopen.arguments = ["-c", "sleep 2; /usr/bin/open \"$0\"", bundle.path]
      try reopen.run()
      // A moment for "restarting" to reach the page before the socket closes.
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { NSApp.terminate(nil) }
    } catch { tell(.failed, version) }
  }
}
