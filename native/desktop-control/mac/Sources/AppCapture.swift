import AppKit
import CoreGraphics
import ScreenCaptureKit

// A screenshot of one app: every on-screen window of its process (documents, sheets, panels,
// open menus and pop-ups), and nothing of any other app. ScreenCaptureKit draws only the
// included windows, so what lies between and behind them is empty, not another app's content.
// The picture is cropped to the windows (or to a zoom region) on the display the app's front
// window is on; windows on other displays are left out.

/// Points around the app's windows kept in the crop, so shadows and edges are not cut.
let appCapturePadding: CGFloat = 8
/// Windows smaller than this (points, either side) are left out: invisible helper windows.
let appCaptureMinSide: CGFloat = 2

/// One window of the app, as the crop rules need it.
struct AppWindowFrame: Equatable {
    var frame: CGRect
    /// 0 for normal windows; menus and pop-ups sit on higher layers.
    var layer: Int
}

/// The display the app's front normal window is on (its centre), else the first window's.
/// Pure: `displays` and `windows` in global points, front to back.
func appCaptureDisplay(windows: [AppWindowFrame], displays: [CGRect]) -> Int? {
    let anchor = windows.first(where: { $0.layer == 0 }) ?? windows.first
    guard let anchor else { return nil }
    let centre = CGPoint(x: anchor.frame.midX, y: anchor.frame.midY)
    if let index = displays.firstIndex(where: { $0.contains(centre) }) { return index }
    // A window whose centre is off every display: the display it overlaps most.
    var best: (index: Int, area: CGFloat)? = nil
    for (index, display) in displays.enumerated() {
        let overlap = display.intersection(anchor.frame)
        let area = overlap.isNull ? 0 : overlap.width * overlap.height
        if area > 0, area > (best?.area ?? 0) { best = (index, area) }
    }
    return best?.index
}

/// The area to capture, in global points: the app's windows on `display` (or `region`, when a
/// zoom asked for one) grown by `padding`, kept on the display. Nil when nothing of the app is
/// on that display or the area is too small. Pure.
func appCaptureRect(windows: [AppWindowFrame], display: CGRect, region: CGRect?, padding: CGFloat = appCapturePadding) -> CGRect? {
    let onDisplay = windows.map(\.frame).filter {
        $0.width >= appCaptureMinSide && $0.height >= appCaptureMinSide && !$0.intersection(display).isNull
    }
    guard let first = onDisplay.first else { return nil }
    let union = onDisplay.dropFirst().reduce(first) { $0.union($1) }
    var area = union.insetBy(dx: -padding, dy: -padding)
    if let region { area = area.intersection(region) }
    area = area.intersection(display)
    guard !area.isNull, area.width >= 4, area.height >= 4 else { return nil }
    return CGRect(x: area.minX.rounded(.down), y: area.minY.rounded(.down),
                  width: area.width.rounded(.up), height: area.height.rounded(.up))
}

/// A screenshot of process `pid`'s windows (see the top of this file), or an error.
@available(macOS 14.0, *)
func captureAppWindows(pid: pid_t, region: CGRect?) -> (image: CGImage, logical: CGRect, scale: Double)? {
    var result: (image: CGImage, logical: CGRect, scale: Double)? = nil
    let sem = DispatchSemaphore(value: 0)
    SCShareableContent.getExcludingDesktopWindows(true, onScreenWindowsOnly: true) { content, _ in
        defer { sem.signal() }
        guard let content else { return }
        // Front to back, as the window server lists them; only this process's visible windows.
        let own = content.windows.filter {
            $0.owningApplication?.processID == pid && $0.isOnScreen && $0.windowLayer >= 0
                && $0.frame.width >= appCaptureMinSide && $0.frame.height >= appCaptureMinSide
        }
        let frames = own.map { AppWindowFrame(frame: $0.frame, layer: $0.windowLayer) }
        let displays = content.displays
        guard let index = appCaptureDisplay(windows: frames, displays: displays.map(\.frame)) else { return }
        let display = displays[index]
        guard let area = appCaptureRect(windows: frames, display: display.frame, region: region) else { return }
        let included = own.filter { !$0.frame.intersection(display.frame).isNull }
        let filter = SCContentFilter(display: display, including: included)
        let scale = Double(filter.pointPixelScale) > 0 ? Double(filter.pointPixelScale) : 2.0
        let cfg = SCStreamConfiguration()
        cfg.sourceRect = CGRect(x: area.minX - display.frame.minX, y: area.minY - display.frame.minY,
                                width: area.width, height: area.height)
        cfg.width = Int(area.width * scale)
        cfg.height = Int(area.height * scale)
        cfg.showsCursor = false
        let imgSem = DispatchSemaphore(value: 0)
        SCScreenshotManager.captureImage(contentFilter: filter, configuration: cfg) { img, _ in
            if let img { result = (img, area, scale) }
            imgSem.signal()
        }
        _ = imgSem.wait(timeout: .now() + 6.0)
    }
    _ = sem.wait(timeout: .now() + 6.0)
    return result
}
