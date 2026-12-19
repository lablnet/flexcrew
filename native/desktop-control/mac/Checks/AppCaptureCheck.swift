// Checks the pure crop rules of AppCapture.swift without the screen.
// Run with `pnpm --filter @flexcrew/desktop test:native-helper` on macOS.
import CoreGraphics

var failures = 0
func check(_ ok: Bool, _ what: String) { if !ok { failures += 1; print("FAIL", what) } else { print("ok  ", what) } }

let main = CGRect(x: 0, y: 0, width: 1920, height: 1080)
let right = CGRect(x: 1920, y: 0, width: 1440, height: 900)
let doc = AppWindowFrame(frame: CGRect(x: 100, y: 100, width: 800, height: 600), layer: 0)
let menu = AppWindowFrame(frame: CGRect(x: 850, y: 120, width: 200, height: 300), layer: 101)

// Display choice.
check(appCaptureDisplay(windows: [menu, doc], displays: [main, right]) == 0, "follows the front normal window, not a menu")
check(appCaptureDisplay(windows: [AppWindowFrame(frame: CGRect(x: 2000, y: 100, width: 400, height: 300), layer: 0)], displays: [main, right]) == 1, "finds the window's own display")
check(appCaptureDisplay(windows: [AppWindowFrame(frame: CGRect(x: 1700, y: -500, width: 400, height: 600), layer: 0)], displays: [main, right]) == 0, "uses the display a window overlaps most when its centre is off every display")
check(appCaptureDisplay(windows: [], displays: [main]) == nil, "no window, no display")

// Crop.
let both = appCaptureRect(windows: [doc, menu], display: main, region: nil)
check(both == CGRect(x: 92, y: 92, width: 966, height: 616), "covers the document and its open menu, padded: \(String(describing: both))")
let edge = appCaptureRect(windows: [AppWindowFrame(frame: CGRect(x: 0, y: 0, width: 300, height: 200), layer: 0)], display: main, region: nil)
check(edge == CGRect(x: 0, y: 0, width: 308, height: 208), "stays on the display: \(String(describing: edge))")
let other = AppWindowFrame(frame: CGRect(x: 2000, y: 100, width: 400, height: 300), layer: 0)
check(appCaptureRect(windows: [doc, other], display: main, region: nil) == CGRect(x: 92, y: 92, width: 816, height: 616), "leaves out windows on another display")
check(appCaptureRect(windows: [AppWindowFrame(frame: CGRect(x: 10, y: 10, width: 1, height: 1), layer: 0)], display: main, region: nil) == nil, "ignores invisible helper windows")
let zoom = appCaptureRect(windows: [doc, menu], display: main, region: CGRect(x: 840, y: 110, width: 100, height: 80))
check(zoom == CGRect(x: 840, y: 110, width: 100, height: 80), "a zoom stays the region asked: \(String(describing: zoom))")
check(appCaptureRect(windows: [doc], display: main, region: CGRect(x: 1500, y: 900, width: 100, height: 80)) == nil, "a zoom away from the app captures nothing")

print(failures == 0 ? "ALL PASSED" : "\(failures) FAILED")
if failures > 0 { exit(1) }
