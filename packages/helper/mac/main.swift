// `AnurConnect --serve` runs the helper in a terminal (`pnpm map:helper`);
// `--json` reports on stdout and takes `link` on stdin, for the tests.
// Otherwise it's the menu-bar app.
import AppKit

private func serve(json: Bool) -> Never {
  setvbuf(stdout, nil, _IOLBF, 0)
  let settings = Settings.read(mapURL: nil)
  let say = { (event: [String: Any]) in
    if json { print(jsonText(event)) }
  }
  let helper: Helper
  do {
    helper = try Helper(shared: loadShared(), origin: settings.origin, dir: settings.dir, model: settings.model)
  } catch {
    FileHandle.standardError.write(Data("\(error)\n".utf8))
    exit(1)
  }
  helper.onStatus = { say(["event": "status", "pages": $0.pages, "agent": $0.agent ?? NSNull()]) }
  helper.start(port: settings.port ?? helper.shared.defaultPort) { result in
    switch result {
    case .failure:
      say(["event": "failed", "reason": "in-use"])
      FileHandle.standardError.write(Data("A helper is already running on port \(settings.port ?? helper.shared.defaultPort).\n".utf8))
      exit(1)
    case .success(let port):
      let link = helper.link()
      if json {
        say(["event": "ready", "origin": settings.origin, "port": port, "link": link])
        DispatchQueue.global().async {
          while let line = readLine() {
            if line.trimmingCharacters(in: .whitespaces) == "link" {
              DispatchQueue.main.async { say(["event": "link", "link": helper.link()]) }
            }
          }
          DispatchQueue.main.async { helper.close(); exit(0) }
        }
      } else {
        print("Anur's map helper is running. Leave this open while you use the map.\n\n\(link)\n")
        print("That link pairs one browser, once, within 10 minutes. Ctrl+C stops the helper.")
        openMap(link, settings)
      }
    }
  }
  for sig in [SIGINT, SIGTERM] {
    signal(sig, SIG_IGN)
    let source = DispatchSource.makeSignalSource(signal: sig, queue: .main)
    source.setEventHandler { helper.close(); exit(0) }
    source.resume()
    signals.append(source)
  }
  // AppKit's own run loop, as the menu-bar app runs, with no icon: the main queue then runs on the
  // main thread, where the Mac's folder picker opens. dispatchMain() drained it on other threads.
  NSApplication.shared.setActivationPolicy(.accessory)
  NSApplication.shared.run()
  exit(0)
}
private var signals: [DispatchSourceSignal] = []

let args = CommandLine.arguments
if args.contains("--serve") { serve(json: args.contains("--json")) }
let app = NSApplication.shared
let connect = Connect()
app.delegate = connect
app.setActivationPolicy(.accessory)
app.run()
