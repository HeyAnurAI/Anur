// Voice mode for the web map: the Mac app's own voice (main/voice), run by the
// agent host as a script, `voice-host.js`, with the ONNX runtime beside it. A JSON
// line in for each of the page's calls and one out for each answer. Its models are
// the Mac app's, in "Anur Desktop/voice", so a Mac with both fetches them once.
import Foundation

/// The page's voice calls, as the Mac app's `voice:*` (shared/ipc-contract.ts).
let VOICE_CALLS: Set<String> = ["status", "set", "warm", "hear", "listen", "speak", "finished"]

/// The one voice folder on this Mac, the Mac app's (main/voice/voice.ts `sharedVoiceDir`); under
/// $HOME as voice-stdio.ts finds it, and ANUR_VOICE_DIR's for a test.
let VOICE_DIR: URL = {
  let env = ProcessInfo.processInfo.environment
  if let dir = env["ANUR_VOICE_DIR"] { return URL(fileURLWithPath: dir) }
  let home = env["HOME"].map { URL(fileURLWithPath: $0) } ?? FileManager.default.homeDirectoryForCurrentUser
  return home.appendingPathComponent("Library/Application Support/Anur Desktop/voice")
}()

/// Whether Connect has voice mode on: its note in the voice folder, as voice-stdio.ts keeps it.
func voiceIsOn() -> Bool {
  FileManager.default.fileExists(atPath: VOICE_DIR.appendingPathComponent(".on/connect").path)
}

final class VoiceHost {
  private let hostDir: URL
  private var process: Process?
  private var input: FileHandle?
  private var waiting: [String: (Any?, String?) -> Void] = [:]

  init(hostDir: URL) {
    self.hostDir = hostDir
  }

  /// Started on the first call, and again if it ended; false when it can't start.
  private func started() -> Bool {
    if let process, process.isRunning { return true }
    let script = hostDir.appendingPathComponent("voice-host.js")
    guard FileManager.default.fileExists(atPath: script.path) else { return false }
    let p = Process()
    p.executableURL = hostDir.appendingPathComponent("anur-agent-host")
    p.arguments = [script.path]
    var env = ProcessInfo.processInfo.environment
    // The host is Bun: this runs it as Bun, on the script.
    env["BUN_BE_BUN"] = "1"
    env["ANUR_ONNX"] = hostDir.appendingPathComponent("node_modules/onnxruntime-node").path
    // Captions heard with macOS's own speech model where it can (hear-apple.ts).
    env["ANUR_APPLE_HEAR"] = hostDir.appendingPathComponent("anur-hear").path
    p.environment = env
    let stdin = Pipe(), stdout = Pipe()
    p.standardInput = stdin
    p.standardOutput = stdout
    p.standardError = FileHandle.nullDevice
    var pending = Data()
    stdout.fileHandleForReading.readabilityHandler = { [weak self] handle in
      let data = handle.availableData
      if data.isEmpty { handle.readabilityHandler = nil; return }
      pending.append(data)
      while let nl = pending.firstIndex(of: 0x0A) {
        let line = pending.subdata(in: pending.startIndex..<nl)
        pending.removeSubrange(pending.startIndex...nl)
        guard let m = try? JSONSerialization.jsonObject(with: line) as? [String: Any] else { continue }
        DispatchQueue.main.async { self?.heard(m) }
      }
    }
    p.terminationHandler = { [weak self] _ in
      DispatchQueue.main.async {
        guard let self else { return }
        // What was asked ends unanswered; the next call starts it again.
        for (_, done) in self.waiting { done(nil, "Voice stopped.") }
        self.waiting = [:]
      }
    }
    do { try p.run() } catch { return false }
    process = p
    input = stdin.fileHandleForWriting
    return true
  }

  private func heard(_ m: [String: Any]) {
    guard let id = m["id"] as? String, let done = waiting.removeValue(forKey: id) else { return }
    done(m["result"], m["error"] as? String)
  }

  /// One call, answered on the main queue with its result, or why there is none.
  func call(_ name: String, _ args: [String: Any], _ done: @escaping (Any?, String?) -> Void) {
    guard VOICE_CALLS.contains(name), started() else { done(nil, "Voice isn't in this Anur Connect."); return }
    let id = UUID().uuidString
    waiting[id] = done
    input?.write(Data((jsonText(["id": id, "call": name, "args": args]) + "\n").utf8))
  }

  func stop() {
    process?.terminate()
  }
}
