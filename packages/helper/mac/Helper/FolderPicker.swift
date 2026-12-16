// The folder a page opens is chosen here, in the Mac's own picker, never by the
// page (Design - Web Spaces): the browser's picker never gives the real path.
import AppKit

/// Ask the person for a folder; nil when they cancel. ANUR_PICK_FOLDER answers in a test or a check.
/// A page's message comes in on the socket's queue, and AppKit's panel opens only on the main one.
func chooseFolder(_ done: @escaping (URL?) -> Void) {
  guard Thread.isMainThread else {
    DispatchQueue.main.async { chooseFolder(done) }
    return
  }
  if let fixed = ProcessInfo.processInfo.environment["ANUR_PICK_FOLDER"] {
    done(fixed.isEmpty ? nil : URL(fileURLWithPath: fixed))
    return
  }
  let panel = NSOpenPanel()
  panel.title = "Open a folder"
  panel.message = "Anur's web map opens this folder from your Mac."
  panel.prompt = "Open"
  panel.canChooseFiles = false
  panel.canChooseDirectories = true
  panel.canCreateDirectories = true
  panel.allowsMultipleSelection = false
  // A menu-bar app: brought forward, so the picker is in front of the browser.
  NSApp.activate(ignoringOtherApps: true)
  panel.begin { response in done(response == .OK ? panel.url : nil) }
}

/// Name a new folder and where it goes, as the Mac app's New space asks; nil when cancelled.
/// ANUR_NEW_FOLDER answers in a test or a check. The folder itself is made by the host.
func newFolder(_ done: @escaping (URL?) -> Void) {
  guard Thread.isMainThread else {
    DispatchQueue.main.async { newFolder(done) }
    return
  }
  if let fixed = ProcessInfo.processInfo.environment["ANUR_NEW_FOLDER"] {
    done(fixed.isEmpty ? nil : URL(fileURLWithPath: fixed))
    return
  }
  let panel = NSSavePanel()
  panel.title = "New folder"
  panel.message = "Name the folder your docs will live in."
  panel.nameFieldLabel = "Folder name:"
  panel.prompt = "Create"
  panel.nameFieldStringValue = "Docs"
  panel.canCreateDirectories = true
  panel.directoryURL = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first
  NSApp.activate(ignoringOtherApps: true)
  panel.begin { response in done(response == .OK ? panel.url : nil) }
}
