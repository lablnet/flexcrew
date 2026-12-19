import AppKit
import CoreGraphics

// Every on-screen window front to back, on every layer (menus and pop-ups included), for the
// check that a click aimed at one app lands on that app. Windows that cannot be seen (fully
// transparent) and the windows of `excludePid` (FlexCrew's own see-through overlays, which
// let clicks pass) are left out.

func windowStack(excludePid: pid_t?) -> [[String: Any]] {
    let infoList = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
    var results: [[String: Any]] = []
    for info in infoList {
        guard let pid = info[kCGWindowOwnerPID as String] as? Int32,
              let boundsDict = info[kCGWindowBounds as String] as? [String: Any],
              let x = boundsDict["X"] as? Double,
              let y = boundsDict["Y"] as? Double,
              let w = boundsDict["Width"] as? Double,
              let h = boundsDict["Height"] as? Double else { continue }
        if let excluded = excludePid, pid == excluded { continue }
        if (info[kCGWindowAlpha as String] as? Double ?? 1) <= 0 { continue }
        if w <= 0 || h <= 0 { continue }
        let ownerName = info[kCGWindowOwnerName as String] as? String ?? ""
        let app = NSRunningApplication(processIdentifier: pid)
        results.append([
            "pid": Int(pid),
            "appName": app?.localizedName ?? ownerName,
            "bounds": ["x": x, "y": y, "width": w, "height": h],
        ])
    }
    return results
}
