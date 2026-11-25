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

final class Updater {
  private let current: String
  private let bundle: URL
  private let idle: () -> Bool
  private let feed: URL
  /// A newer version is downloaded and waiting to go in: no more checks.
  private var found = false

  init(idle: @escaping () -> Bool) {
    current = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"
    bundle = Bundle.main.bundleURL
    self.idle = idle
    // ANUR_UPDATE_FEED stands in for the real feed in a check run.
    feed = URL(string: ProcessInfo.processInfo.environment["ANUR_UPDATE_FEED"] ?? UPDATE_FEED)!
  }

  /// A minute after launch, then every six hours. An app it can't replace (run from the disk image,
  /// or a dev build) never checks.
  func start() {
    guard bundle.pathExtension == "app", signedByAnur(bundle),
      FileManager.default.isWritableFile(atPath: bundle.deletingLastPathComponent().path)
    else { return }
    DispatchQueue.main.asyncAfter(deadline: .now() + UPDATE_WAIT_S) { self.check() }
  }

  private func check() {
    guard !found else { return }
    DispatchQueue.main.asyncAfter(deadline: .now() + UPDATE_EVERY_S) { self.check() }
    let request = URLRequest(url: feed, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30)
    URLSession.shared.dataTask(with: request) { data, response, _ in
      guard let data, (response as? HTTPURLResponse)?.statusCode == 200,
        let release = try? JSONDecoder().decode(Release.self, from: data),
        isNewer(release.version, than: self.current), let url = URL(string: release.url)
      else { return }
      self.download(url, version: release.version)
    }.resume()
  }

  private func download(_ url: URL, version: String) {
    URLSession.shared.downloadTask(with: url) { file, response, _ in
      guard let file, (response as? HTTPURLResponse)?.statusCode == 200 else { return }
      let fm = FileManager.default
      let dir = fm.temporaryDirectory.appendingPathComponent("Anur Connect update \(UUID().uuidString)")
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
      } catch { return }
      let got = Bundle(url: app)?.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String
      guard fm.fileExists(atPath: app.path), got == version, signedByAnur(app) else { return }
      DispatchQueue.main.async {
        self.found = true
        self.installWhenIdle(app)
      }
    }.resume()
  }

  /// Waits for no agent turn to be running, then swaps the app and opens the new one.
  private func installWhenIdle(_ app: URL) {
    guard idle() else {
      DispatchQueue.main.asyncAfter(deadline: .now() + UPDATE_WAIT_S) { self.installWhenIdle(app) }
      return
    }
    do {
      _ = try FileManager.default.replaceItemAt(bundle, withItemAt: app)
      // Opens once this one has quit and let go of its port; the paired page reconnects by itself.
      let reopen = Process()
      reopen.executableURL = URL(fileURLWithPath: "/bin/sh")
      reopen.arguments = ["-c", "sleep 2; /usr/bin/open \"$0\"", bundle.path]
      try reopen.run()
      NSApp.terminate(nil)
    } catch {}
  }
}
