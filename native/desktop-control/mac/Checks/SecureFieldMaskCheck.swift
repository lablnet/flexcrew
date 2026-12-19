// Checks the pure parts of SecureFieldMask.swift (geometry and drawing) without the screen.
// Run with `pnpm --filter @flexcrew/desktop test:native-helper` on macOS.
import CoreGraphics
import ApplicationServices

// SecureFieldMask.swift reads attributes through main.swift's helper; these checks never reach it.
func axStringAttr(_ el: AXUIElement, _ attr: String) -> String? { nil }
var failures = 0
func check(_ ok: Bool, _ what: String) { if !ok { failures += 1; print("FAIL", what) } else { print("ok  ", what) } }

// 1. Mapping: a 100x50 pt area shown at 2x (200x100 px), origin at (1000, 500).
let logical = CGRect(x: 1000, y: 500, width: 100, height: 50)
let px = maskPixelRects([CGRect(x: 1010, y: 510, width: 20, height: 10)], logical: logical, width: 200, height: 100, padding: 0)
check(px == [CGRect(x: 20, y: 20, width: 40, height: 20)], "maps points to pixels from the top left: \(px)")
check(maskPixelRects([CGRect(x: 0, y: 0, width: 10, height: 10)], logical: logical, width: 200, height: 100).isEmpty, "drops a field outside the image")
let clipped = maskPixelRects([CGRect(x: 1090, y: 540, width: 50, height: 50)], logical: logical, width: 200, height: 100, padding: 0)
check(clipped == [CGRect(x: 180, y: 80, width: 20, height: 20)], "clips a field at the edge: \(clipped)")
check(maskPixelRects([CGRect(x: 1010, y: 510, width: 20, height: 10)], logical: logical, width: 200, height: 100).first == CGRect(x: 14, y: 14, width: 52, height: 32), "pads by 3 points")

// 2. Drawing: a white 200x100 image, field at the top left of the area.
let ctx = CGContext(data: nil, width: 200, height: 100, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
ctx.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1)); ctx.fill(CGRect(x: 0, y: 0, width: 200, height: 100))
let white = ctx.makeImage()!
let masked = applySecureMask(white, rects: [CGRect(x: 1010, y: 510, width: 20, height: 10)], logical: logical)!
func pixel(_ img: CGImage, _ x: Int, _ yTop: Int) -> UInt8 {
    let c = CGContext(data: nil, width: img.width, height: img.height, bitsPerComponent: 8, bytesPerRow: img.width * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    c.draw(img, in: CGRect(x: 0, y: 0, width: img.width, height: img.height))
    let data = c.data!.assumingMemoryBound(to: UInt8.self)
    return data[(yTop * img.width + x) * 4]
}
check(pixel(masked, 30, 25) == 0, "the field's pixels are black")
check(pixel(masked, 150, 80) == 255, "the rest stays as it was")
check(pixel(masked, 30, 85) == 255, "the bottom of the image is not masked by a flipped rectangle")
check(applySecureMask(white, rects: [], logical: logical) === white, "no fields leaves the image unchanged")
print(failures == 0 ? "ALL PASSED" : "\(failures) FAILED")
if failures > 0 { exit(1) }
