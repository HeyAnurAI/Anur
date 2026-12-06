// Files a web chat brings that the page couldn't read itself, such as a scanned PDF or an
// image (35.7): kept beside the chat's working folder, so its agent reads them by path, as
// the Mac app hands its agent an attachment.
import Foundation

/// As the TypeScript protocol says: up to 15 MB each, base64, five a turn.
let FILE_DATA_MAX = 20_000_000
/// How long a turn's files are kept, for the chat to come back to them.
let FILES_KEPT_S: TimeInterval = 7 * 24 * 60 * 60

/// A turn's files as the page sends them, `[{name, data}]`; nil when they aren't that.
func attachedOf(_ v: Any) -> [(name: String, data: Data)]? {
  guard let list = v as? [[String: Any]], list.count <= 5 else { return nil }
  var out: [(name: String, data: Data)] = []
  for f in list {
    guard let name = f["name"] as? String, !name.isEmpty, name.count <= 200, name != ".", name != "..",
      name.range(of: "[/\\\\:\u{0}]", options: .regularExpression) == nil,
      let b64 = f["data"] as? String, b64.count <= FILE_DATA_MAX,
      let data = Data(base64Encoded: b64)
    else { return nil }
    out.append((name, data))
  }
  return out
}

/// Where a chat's files are kept: `map/files/<turn>/` in Connect's folder, inside the agent's
/// working folder, so reading them needs no permission.
final class TurnFiles {
  private let root: URL

  init(dir: URL) {
    root = dir.appendingPathComponent("map").appendingPathComponent("files")
  }

  /// The turn's files written, and their full paths; a file that can't be written is left out.
  func keep(_ files: [(name: String, data: Data)], turn: String) -> [String] {
    guard !files.isEmpty else { return [] }
    let fm = FileManager.default
    let folder = root.appendingPathComponent(turn)
    try? fm.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    return files.compactMap { f in
      let file = folder.appendingPathComponent(f.name)
      return (try? writePrivate(file, f.data)) != nil ? file.path : nil
    }
  }

  /// Turns' files older than a week, gone: on each launch.
  func clearOld(now: Date = Date()) {
    let fm = FileManager.default
    for name in (try? fm.contentsOfDirectory(atPath: root.path)) ?? [] {
      let folder = root.appendingPathComponent(name)
      let made = (try? fm.attributesOfItem(atPath: folder.path)[.modificationDate] as? Date) ?? now
      if now.timeIntervalSince(made) > FILES_KEPT_S { try? fm.removeItem(at: folder) }
    }
  }
}
