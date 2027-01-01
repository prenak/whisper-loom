import Cocoa
import CoreGraphics

let size = 1024
let width = size
let height = size

let colorSpace = CGColorSpaceCreateDeviceRGB()
guard let ctx = CGContext(
    data: nil,
    width: width,
    height: height,
    bitsPerComponent: 8,
    bytesPerRow: width * 4,
    space: colorSpace,
    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
) else {
    fatalError("Failed to create CGContext")
}

// Helper for hex colors
func rgba(_ hex: UInt32, _ alpha: CGFloat = 1.0) -> CGColor {
    let r = CGFloat((hex >> 16) & 0xFF) / 255.0
    let g = CGFloat((hex >> 8) & 0xFF) / 255.0
    let b = CGFloat(hex & 0xFF) / 255.0
    return CGColor(red: r, green: g, blue: b, alpha: alpha)
}

// 1. Deep obsidian-moss full-bleed diagonal gradient (for macOS squircle mask)
let bgColors = [
    rgba(0x0E1911), // rich forest-obsidian top-left
    rgba(0x132116), // deep studio moss mid
    rgba(0x080E0A), // crisp obsidian bottom-right
] as CFArray
if let bgGrad = CGGradient(colorsSpace: colorSpace, colors: bgColors, locations: [0.0, 0.48, 1.0]) {
    ctx.drawLinearGradient(
        bgGrad,
        start: CGPoint(x: 0, y: CGFloat(height)),
        end: CGPoint(x: CGFloat(width), y: 0),
        options: []
    )
}

// 2. Subtle fine acoustic loom texture (delicate concentric rings + fine cross-hatch micro-grid)
ctx.saveGState()
for radius in stride(from: 180.0, through: 640.0, by: 68.0) {
    let ringRect = CGRect(
        x: 512.0 - radius,
        y: 512.0 - radius,
        width: radius * 2.0,
        height: radius * 2.0
    )
    ctx.addEllipse(in: ringRect)
    ctx.setStrokeColor(rgba(0x9BF03A, 0.045))
    ctx.setLineWidth(1.5)
    ctx.strokePath()
}
// Delicate horizontal warp threads across the canvas
for y in stride(from: 120.0, through: 904.0, by: 36.0) {
    let t = abs(y - 512.0) / 400.0
    let alpha = max(0.0, (1.0 - t) * 0.045)
    ctx.move(to: CGPoint(x: 80, y: y))
    ctx.addLine(to: CGPoint(x: 944, y: y))
    ctx.setStrokeColor(rgba(0xF6EB48, alpha))
    ctx.setLineWidth(1.0)
    ctx.strokePath()
}
ctx.restoreGState()

// 3. Warm ambient radial aura centered behind the emblem (electric chartreuse -> sunlit yellow -> transparent)
let glowColors = [
    rgba(0x9BF03A, 0.40),
    rgba(0xF6EB48, 0.16),
    rgba(0x28A756, 0.06),
    rgba(0x0A110C, 0.0),
] as CFArray
if let glowGrad = CGGradient(colorsSpace: colorSpace, colors: glowColors, locations: [0.0, 0.38, 0.72, 1.0]) {
    ctx.drawRadialGradient(
        glowGrad,
        startCenter: CGPoint(x: 512, y: 528),
        startRadius: 24,
        endCenter: CGPoint(x: 512, y: 512),
        endRadius: 455,
        options: []
    )
}

// 4. Three graceful horizontal woven "loom" sine ribbons behind the waveform bars
func drawLoomThread(
    amplitude: CGFloat,
    frequency: CGFloat,
    phase: CGFloat,
    yOffset: CGFloat,
    lineWidth: CGFloat,
    colorLeft: CGColor,
    colorRight: CGColor,
    glowColor: CGColor
) {
    let path = CGMutablePath()
    let startX: CGFloat = 104
    let endX: CGFloat = 920
    for x in stride(from: startX, through: endX, by: 3) {
        let t = (x - startX) / (endX - startX)
        let envelope = pow(sin(t * .pi), 1.15)
        let y = 512 + yOffset + sin(t * .pi * frequency + phase) * amplitude * envelope
        if x == startX {
            path.move(to: CGPoint(x: x, y: y))
        } else {
            path.addLine(to: CGPoint(x: x, y: y))
        }
    }

    // Soft outer ribbon glow
    ctx.saveGState()
    ctx.setShadow(offset: .zero, blur: 18, color: glowColor)
    ctx.addPath(path)
    ctx.setStrokeColor(colorLeft)
    ctx.setLineWidth(lineWidth * 1.15)
    ctx.setLineCap(.round)
    ctx.strokePath()
    ctx.restoreGState()

    // Gradient stroke along the path
    ctx.saveGState()
    ctx.addPath(path)
    ctx.setLineWidth(lineWidth)
    ctx.setLineCap(.round)
    ctx.replacePathWithStrokedPath()
    ctx.clip()
    if let grad = CGGradient(colorsSpace: colorSpace, colors: [colorLeft, colorRight] as CFArray, locations: [0.0, 1.0]) {
        ctx.drawLinearGradient(
            grad,
            start: CGPoint(x: startX, y: 512),
            end: CGPoint(x: endX, y: 512),
            options: []
        )
    }
    ctx.restoreGState()
}

drawLoomThread(
    amplitude: 122,
    frequency: 2.4,
    phase: 0.25,
    yOffset: 12,
    lineWidth: 11,
    colorLeft: rgba(0x4BD978, 0.28),
    colorRight: rgba(0x7FE83A, 0.42),
    glowColor: rgba(0x7FE83A, 0.22)
)
drawLoomThread(
    amplitude: 108,
    frequency: 2.5,
    phase: 2.45,
    yOffset: -14,
    lineWidth: 9.5,
    colorLeft: rgba(0xF9EB4A, 0.36),
    colorRight: rgba(0xA4F03C, 0.34),
    glowColor: rgba(0xF9EB4A, 0.22)
)
drawLoomThread(
    amplitude: 72,
    frequency: 3.1,
    phase: 1.15,
    yOffset: 2,
    lineWidth: 6,
    colorLeft: rgba(0xFCFFB8, 0.26),
    colorRight: rgba(0x4BD978, 0.28),
    glowColor: rgba(0x4BD978, 0.18)
)

// 5. Crisp 5-bar centered sculpted luminous waveform capsules
struct BarSpec {
    let centerX: CGFloat
    let h: CGFloat
    let topColor: CGColor
    let midColor: CGColor
    let bottomColor: CGColor
    let glowColor: CGColor
}

let barW: CGFloat = 70
let gap: CGFloat = 46
let totalW = 5 * barW + 4 * gap
let firstCenterX = (CGFloat(width) - totalW) / 2.0 + barW / 2.0

let bars: [BarSpec] = [
    BarSpec(
        centerX: firstCenterX + 0 * (barW + gap), h: 215,
        topColor: rgba(0xD9FF6E),
        midColor: rgba(0x7FE83A),
        bottomColor: rgba(0x2CB660),
        glowColor: rgba(0x7FE83A, 0.45)
    ),
    BarSpec(
        centerX: firstCenterX + 1 * (barW + gap), h: 385,
        topColor: rgba(0xF7F15C),
        midColor: rgba(0x9CF03A),
        bottomColor: rgba(0x34C764),
        glowColor: rgba(0xA4F03C, 0.50)
    ),
    BarSpec(
        centerX: firstCenterX + 2 * (barW + gap), h: 540,
        topColor: rgba(0xFCFFB8),
        midColor: rgba(0xEAF44E),
        bottomColor: rgba(0x72E832),
        glowColor: rgba(0xD8F848, 0.58)
    ),
    BarSpec(
        centerX: firstCenterX + 3 * (barW + gap), h: 370,
        topColor: rgba(0xF4EE56),
        midColor: rgba(0x96ED38),
        bottomColor: rgba(0x32C462),
        glowColor: rgba(0x9BF03A, 0.48)
    ),
    BarSpec(
        centerX: firstCenterX + 4 * (barW + gap), h: 225,
        topColor: rgba(0xDBFF73),
        midColor: rgba(0x7FE83A),
        bottomColor: rgba(0x2BB35E),
        glowColor: rgba(0x7FE83A, 0.44)
    ),
]

for bar in bars {
    let x = bar.centerX - barW / 2.0
    let y = (CGFloat(height) - bar.h) / 2.0
    let barRect = CGRect(x: x, y: y, width: barW, height: bar.h)
    let path = CGPath(roundedRect: barRect, cornerWidth: barW / 2, cornerHeight: barW / 2, transform: nil)

    // Luminous chartreuse outer glow shadow
    ctx.saveGState()
    ctx.setShadow(offset: CGSize(width: 0, height: -10), blur: 36, color: bar.glowColor)
    ctx.addPath(path)
    ctx.setFillColor(bar.midColor)
    ctx.fillPath()
    ctx.restoreGState()

    // Multi-stop vertical gradient fill
    ctx.saveGState()
    ctx.addPath(path)
    ctx.clip()
    if let grad = CGGradient(
        colorsSpace: colorSpace,
        colors: [bar.topColor, bar.midColor, bar.bottomColor] as CFArray,
        locations: [0.0, 0.48, 1.0]
    ) {
        ctx.drawLinearGradient(
            grad,
            start: CGPoint(x: barRect.midX, y: barRect.maxY),
            end: CGPoint(x: barRect.midX, y: barRect.minY),
            options: []
        )
    }

    // Subtle specular vertical highlight on upper left face of each bar
    let highlightColors = [
        rgba(0xFFFFFF, 0.36),
        rgba(0xFFFFFF, 0.08),
        rgba(0xFFFFFF, 0.0),
    ] as CFArray
    if let hlGrad = CGGradient(colorsSpace: colorSpace, colors: highlightColors, locations: [0.0, 0.45, 1.0]) {
        ctx.drawLinearGradient(
            hlGrad,
            start: CGPoint(x: barRect.minX + 6, y: barRect.maxY),
            end: CGPoint(x: barRect.minX + barW * 0.58, y: barRect.minY + bar.h * 0.25),
            options: []
        )
    }
    ctx.restoreGState()

    // Crisp micro-edge rim stroke for sculpted hardware finish
    ctx.saveGState()
    ctx.addPath(path)
    ctx.setStrokeColor(rgba(0xFCFFB8, 0.28))
    ctx.setLineWidth(1.5)
    ctx.strokePath()
    ctx.restoreGState()
}

// 6. Subtle top glass sheen + vignette edge polish
let sheenColors = [
    rgba(0xF6FFB8, 0.11),
    rgba(0x9BF03A, 0.02),
    rgba(0x000000, 0.0),
] as CFArray
if let sheen = CGGradient(colorsSpace: colorSpace, colors: sheenColors, locations: [0.0, 0.45, 1.0]) {
    ctx.drawLinearGradient(sheen, start: CGPoint(x: 512, y: 1024), end: CGPoint(x: 512, y: 540), options: [])
}

let vignetteColors = [
    rgba(0x000000, 0.0),
    rgba(0x030704, 0.45),
] as CFArray
if let vignette = CGGradient(colorsSpace: colorSpace, colors: vignetteColors, locations: [0.55, 1.0]) {
    ctx.drawRadialGradient(
        vignette,
        startCenter: CGPoint(x: 512, y: 512),
        startRadius: 340,
        endCenter: CGPoint(x: 512, y: 512),
        endRadius: 720,
        options: [.drawsAfterEndLocation]
    )
}

guard let cgImage = ctx.makeImage() else {
    fatalError("Failed to create CGImage")
}

let rep = NSBitmapImageRep(cgImage: cgImage)
guard let pngData = rep.representation(using: .png, properties: [:]) else {
    fatalError("Failed to encode PNG")
}

let outPath = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "build/icon.png"
try FileManager.default.createDirectory(atPath: (outPath as NSString).deletingLastPathComponent, withIntermediateDirectories: true)
try pngData.write(to: URL(fileURLWithPath: outPath))
print("Wrote icon PNG:", outPath)
