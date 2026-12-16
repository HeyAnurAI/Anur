// Renders the sphere logo: 200 paper-white dots on a sphere, held still.
// Lifted from the old app's scripts/icon.swift (HeyAnurAI/AnurOld), recoloured
// from purple to the icon's paper white (#F8F6F1).
//
//   swift brand/sphere-icon.swift out.png [size] [tile|square|disc|macos]
//   tile: black rounded square, brand/app-icon-1024.png. square: black to the
//   edges, for avatars a site rounds itself, brand/avatar-1024.png. disc: the logo,
//   a black disc on transparent, the same on light and dark, brand/logo-1024.png.
//   macos: the tile at 824 on a clear 1024, on macOS's icon grid,
//   packages/desktop/build/icon.png.
import AppKit

let out = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "app-icon-1024.png"
let requested = CommandLine.arguments.count > 2 ? Double(CommandLine.arguments[2])! : 1024.0
let mode = CommandLine.arguments.count > 3 ? CommandLine.arguments[3] : "tile"
// Paper white (#F8F6F1) on black, in every mode.
let ink: (Double, Double, Double) = (0.973, 0.965, 0.945)

// macOS draws the tile at 824 of 1024 so it sits level with other apps in the Dock.
let canvas = requested
let size = mode == "macos" ? canvas * 824 / 1024 : canvas
let inset = (canvas - size) / 2

let rotationY = 0.62, rotationX = 0.45
// The disc fills the canvas but a hair, as mark-small.svg's (30 of 32), and the sphere
// sits in it as there (6.6 of 7.5); on the tile the sphere spans ~74%, enough margin to breathe.
let discRadius = canvas / 2 * 30 / 32
let radius = mode == "disc" ? discRadius * 6.6 / 7.5 : size / 2.7
let center = CGPoint(x: canvas / 2, y: canvas / 2)

// 200, not the old app's 520: bold enough to read in the Dock, still a sphere of points up close.
let DOTS = 200
struct P { let x, y, z: Double }
let goldenAngle = Double.pi * (3 - 5.0.squareRoot())
let points: [P] = (0..<DOTS).map { i in
    let t = (Double(i) + 0.5) / Double(DOTS)
    let inc = acos(1 - 2 * t), azi = goldenAngle * Double(i)
    return P(x: sin(inc) * cos(azi), y: sin(inc) * sin(azi), z: cos(inc))
}

let cs = CGColorSpaceCreateDeviceRGB()
let ctx = CGContext(data: nil, width: Int(canvas), height: Int(canvas), bitsPerComponent: 8,
                    bytesPerRow: 0, space: cs,
                    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!

// The disc: black, round, transparent around it.
if mode == "disc" {
    ctx.setFillColor(CGColor(red: 0, green: 0, blue: 0, alpha: 1))
    ctx.fillEllipse(in: CGRect(x: center.x - discRadius, y: center.y - discRadius,
                               width: discRadius * 2, height: discRadius * 2))
} else {
    // The tile: a black rounded square, with corners a quarter of its side.
    let corner = mode == "square" ? 0 : size / 4
    let tile = CGPath(roundedRect: CGRect(x: inset, y: inset, width: size, height: size),
                      cornerWidth: corner, cornerHeight: corner, transform: nil)
    ctx.addPath(tile)
    ctx.setFillColor(CGColor(red: 0, green: 0, blue: 0, alpha: 1))
    ctx.fillPath()
}

// The core light, contained INSIDE the sphere: paper white falling to nothing
// exactly at the dot shell, so the sphere glows from within but throws no
// halo past its own edge — the halo is what made the old icon murky.
let core = CGGradient(colorsSpace: cs, colors: [
    CGColor(red: ink.0, green: ink.1, blue: ink.2, alpha: 0.30),
    CGColor(red: ink.0, green: ink.1, blue: ink.2, alpha: 0.12),
    CGColor(red: ink.0, green: ink.1, blue: ink.2, alpha: 0.00),
] as CFArray, locations: [0, 0.55, 1])!
ctx.drawRadialGradient(core, startCenter: center, startRadius: 0,
                       endCenter: center, endRadius: radius, options: [])

let sinY = sin(rotationY), cosY = cos(rotationY)
let sinX = sin(rotationX), cosX = cos(rotationX)
// Light dots add up where they overlap.
ctx.setBlendMode(.plusLighter)
for p in points {
    let x1 = p.x * cosY - p.z * sinY
    let z1 = p.x * sinY + p.z * cosY
    let y2 = p.y * cosX - z1 * sinX
    let z2 = p.y * sinX + z1 * cosX
    let depth = (z2 + 1) / 2
    // Scaled off the 198pt view the app draws at, so the dots keep the same
    // proportion to the sphere at any icon size.
    // Fewer dots than the old 520, each a little bigger, so the sphere keeps its weight.
    // On the disc, the same dots to the sphere as on the tile.
    let k = radius * 2.7 / 198.0 * (520.0 / Double(DOTS)).squareRoot() * 1.3
    let dot = (0.9 + depth * 2.1) * k
    let px = center.x + x1 * radius, py = center.y + y2 * radius
    // Depth carries opacity: far dots fade, near dots are full paper white.
    let (r, g, b) = ink
    ctx.setFillColor(CGColor(red: r, green: g, blue: b, alpha: 0.4 + depth * 0.6))
    ctx.fillEllipse(in: CGRect(x: px - dot / 2, y: py - dot / 2, width: dot, height: dot))
}

let rep = NSBitmapImageRep(cgImage: ctx.makeImage()!)
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: out))
print("\(out)  \(Int(canvas))x\(Int(canvas))")
