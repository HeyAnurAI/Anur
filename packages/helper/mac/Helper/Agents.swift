// Every agent Anur supports, as the page lists them (34.1): each found on
// this Mac or not, with its version. Chats run on Claude Code (Claude.swift);
// the others are listed so the page can show them.
import Foundation

/// The first x.y.z in a program's `--version`.
func semver(_ text: String) -> String? {
  guard let r = text.range(of: #"\d+\.\d+\.\d+"#, options: .regularExpression) else { return nil }
  return String(text[r])
}

/// Whether version `a` is at least `b`, both x.y.z, as `shared/version.ts` has it.
func atLeast(_ a: String, _ b: String) -> Bool {
  let pa = a.split(separator: ".").map { Int($0) ?? 0 }
  let pb = b.split(separator: ".").map { Int($0) ?? 0 }
  for i in 0..<3 {
    let x = i < pa.count ? pa[i] : 0
    let y = i < pb.count ? pb[i] : 0
    if x != y { return x > y }
  }
  return true
}

/// Where `kiro-cli` is, or nil, looked for as the Mac app does (`findKiro`).
func findKiro(_ pathEnv: String) -> String? {
  let fm = FileManager.default
  if let forced = ProcessInfo.processInfo.environment["ANUR_KIRO_CLI"] {
    return fm.isExecutableFile(atPath: forced) ? forced : nil
  }
  let home = fm.homeDirectoryForCurrentUser.path
  let candidates =
    pathEnv.split(separator: ":").map { "\($0)/kiro-cli" } + [
      "\(home)/.local/bin/kiro-cli", "/opt/homebrew/bin/kiro-cli", "/usr/local/bin/kiro-cli",
    ]
  return candidates.first { fm.isExecutableFile(atPath: $0) }
}

/// The agents other than the one chats run on, each as the page names it; off the main queue.
func otherAgents(_ shared: Shared, running: String) -> [[String: Any]] {
  let path = loginPath()
  let env = agentEnv(ProcessInfo.processInfo.environment, path: path)
  return shared.agents.filter { $0["id"] != running }.map { entry in
    var info: [String: Any] = ["id": entry["id"] ?? "", "name": entry["name"] ?? "", "install": entry["install"] ?? ""]
    let command = entry["id"] == "kiro" ? findKiro(path) : nil
    guard let command else {
      info["state"] = "missing"
      return info
    }
    let version = capture(command, ["--version"], env: env, timeout: 10).flatMap { semver($0.out) }
    if let version { info["version"] = version }
    if let min = entry["min"], version.map({ !atLeast($0, min) }) ?? true {
      info["state"] = "old"
    } else {
      info["state"] = "ready"
    }
    return info
  }
}

/// Anur Connect's own version, from its bundle; nil when run from the repo.
let APP_VERSION = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String
