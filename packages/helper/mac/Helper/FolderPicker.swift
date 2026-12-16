// The folder a page opens is chosen here, in the Mac's own picker, never by the
// page (Design - Web Spaces): the browser's picker never gives the real path.
import AppKit

/// Ask the person for a folder; nil when they cancel. ANUR_PICK_FOLDER answers in a test or a check.
func chooseFolder(_ done: @escaping (URL?) -> Void) {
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
