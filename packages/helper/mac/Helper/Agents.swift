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

/// Where `grok` is, or nil, looked for as the Mac app does (`findGrok`).
func findGrok(_ pathEnv: String) -> String? {
  let fm = FileManager.default
  if let forced = ProcessInfo.processInfo.environment["ANUR_GROK_CLI"] {
    return fm.isExecutableFile(atPath: forced) ? forced : nil
  }
  let home = fm.homeDirectoryForCurrentUser.path
  let candidates =
    pathEnv.split(separator: ":").map { "\($0)/grok" } + [
      "\(home)/.local/bin/grok", "\(home)/.grok/bin/grok", "/opt/homebrew/bin/grok", "/usr/local/bin/grok",
    ]
  return candidates.first { fm.isExecutableFile(atPath: $0) }
}

/// Where `copilot` (GitHub Copilot CLI) is, or nil, looked for as the Mac app does (`findCopilot`).
func findCopilot(_ pathEnv: String) -> String? {
  let fm = FileManager.default
  if let forced = ProcessInfo.processInfo.environment["ANUR_COPILOT_CLI"] {
    return fm.isExecutableFile(atPath: forced) ? forced : nil
  }
  let home = fm.homeDirectoryForCurrentUser.path
  let candidates =
    pathEnv.split(separator: ":").map { "\($0)/copilot" } + [
      "\(home)/.local/bin/copilot", "/opt/homebrew/bin/copilot", "/usr/local/bin/copilot",
    ]
  return candidates.first { fm.isExecutableFile(atPath: $0) }
}

/// Where `opencode` is, or nil, looked for as the Mac app does (`findOpencode`).
func findOpencode(_ pathEnv: String) -> String? {
  let fm = FileManager.default
  if let forced = ProcessInfo.processInfo.environment["ANUR_OPENCODE_CLI"] {
    return fm.isExecutableFile(atPath: forced) ? forced : nil
  }
  let home = fm.homeDirectoryForCurrentUser.path
  let candidates =
    pathEnv.split(separator: ":").map { "\($0)/opencode" } + [
      "\(home)/.opencode/bin/opencode", "\(home)/.local/bin/opencode",
      "/opt/homebrew/bin/opencode", "/usr/local/bin/opencode",
    ]
  return candidates.first { fm.isExecutableFile(atPath: $0) }
}

/// Where `codex` is, or nil, looked for as the Mac app does (`findCodex`).
func findCodex(_ pathEnv: String) -> String? {
  let fm = FileManager.default
  if let forced = ProcessInfo.processInfo.environment["ANUR_CODEX_CLI"] {
    return fm.isExecutableFile(atPath: forced) ? forced : nil
  }
  let home = fm.homeDirectoryForCurrentUser.path
  let candidates =
    pathEnv.split(separator: ":").map { "\($0)/codex" } + [
      "\(home)/.local/bin/codex", "/opt/homebrew/bin/codex", "/usr/local/bin/codex",
    ]
  return candidates.first { fm.isExecutableFile(atPath: $0) }
}

/// Where `agy` (Google's Antigravity CLI) is, or nil, looked for as the Mac app does (`findAgy`).
func findAgy(_ pathEnv: String) -> String? {
  let fm = FileManager.default
  if let forced = ProcessInfo.processInfo.environment["ANUR_AGY_CLI"] {
    return fm.isExecutableFile(atPath: forced) ? forced : nil
  }
  let home = fm.homeDirectoryForCurrentUser.path
  let candidates =
    pathEnv.split(separator: ":").map { "\($0)/agy" } + [
      "\(home)/.local/bin/agy", "/opt/homebrew/bin/agy", "/usr/local/bin/agy",
    ]
  return candidates.first { fm.isExecutableFile(atPath: $0) }
}

/// An agent's name as the page shows it.
func agentName(_ id: String) -> String {
  switch id {
  case "kiro": return "Kiro"
  case "grok": return "Grok"
  case "copilot": return "Copilot"
  case "opencode": return "OpenCode"
  case "codex": return "Codex"
  case "antigravity": return "Antigravity"
  default: return "Claude Code"
  }
}

/// The agents other than the one chats run on, each as the page names it; off the main queue.
func otherAgents(_ shared: Shared, running: String) -> [[String: Any]] {
  let path = loginPath()
  let env = agentEnv(ProcessInfo.processInfo.environment, path: path)
  return shared.agents.filter { $0["id"] != running }.map { entry in
    var info: [String: Any] = ["id": entry["id"] ?? "", "name": entry["name"] ?? "", "install": entry["install"] ?? ""]
    let finders: [String: (String) -> String?] = [
      "kiro": findKiro, "grok": findGrok, "copilot": findCopilot, "opencode": findOpencode,
      "codex": findCodex, "antigravity": findAgy,
    ]
    let command = finders[entry["id"] ?? ""]?(path)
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

/// Which agents are switched on for chats, and the one new chats start on (34.3):
/// kept by Connect, per Mac, not by the browser. Claude Code, until switched otherwise.
final class AgentSwitches {
  private let file: URL
  private(set) var on: [String]
  private(set) var start: String
  init(_ dir: URL, first: String) {
    file = dir.appendingPathComponent("agents.json")
    let kept = (try? Data(contentsOf: file)).flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }
    on = (kept?["on"] as? [String])?.filter { !$0.isEmpty } ?? [first]
    start = kept?["default"] as? String ?? first
    if on.isEmpty { on = [first] }
    if !on.contains(start) { start = on[0] }
  }

  /// One switched on or off; the last one on stays on, and the default moves to one still on.
  func set(_ id: String, _ value: Bool) {
    if value { if !on.contains(id) { on.append(id) } }
    else if on.count > 1 { on.removeAll { $0 == id } }
    if !on.contains(start) { start = on[0] }
    save()
  }

  /// New chats start on this one, if it's on.
  func setDefault(_ id: String) {
    guard on.contains(id) else { return }
    start = id
    save()
  }

  private func save() {
    try? writePrivate(file, Data(jsonText(["on": on, "default": start]).utf8))
  }
}
