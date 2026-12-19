import AppKit
import ApplicationServices
import CoreGraphics
import Foundation
import ScreenCaptureKit

private let FLEXCREW_EVENT_TAG: Int64 = 0x464C4558 // "FLEX"
private let jsonEncoder = JSONEncoder()
private let jsonDecoder = JSONDecoder()

struct RpcRequest: Decodable {
    let jsonrpc: String?
    let id: Int?
    let method: String
    let params: [String: AnyCodable]?
}

struct AnyCodable: Codable {
    let value: Any

    init(_ value: Any) {
        self.value = value
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if container.decodeNil() {
            value = NSNull()
        } else if let b = try? container.decode(Bool.self) {
            value = b
        } else if let i = try? container.decode(Int.self) {
            value = i
        } else if let d = try? container.decode(Double.self) {
            value = d
        } else if let s = try? container.decode(String.self) {
            value = s
        } else if let arr = try? container.decode([AnyCodable].self) {
            value = arr.map { $0.value }
        } else if let dict = try? container.decode([String: AnyCodable].self) {
            value = dict.mapValues { $0.value }
        } else {
            throw DecodingError.dataCorruptedError(in: container, debugDescription: "Unsupported JSON type")
        }
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        switch value {
        case is NSNull:
            try container.encodeNil()
        case let b as Bool:
            try container.encode(b)
        case let i as Int:
            try container.encode(i)
        case let d as Double:
            try container.encode(d)
        case let s as String:
            try container.encode(s)
        case let arr as [Any]:
            try container.encode(arr.map { AnyCodable($0) })
        case let dict as [String: Any]:
            try container.encode(dict.mapValues { AnyCodable($0) })
        default:
            try container.encodeNil()
        }
    }
}

func writeJson(_ obj: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: obj, options: []),
          let line = String(data: data, encoding: .utf8) else {
        return
    }
    FileHandle.standardOutput.write(Data((line + "\n").utf8))
}

func respond(id: Int?, result: Any) {
    var payload: [String: Any] = ["jsonrpc": "2.0", "result": result]
    if let id = id { payload["id"] = id }
    writeJson(payload)
}

func respondError(id: Int?, code: Int = -32000, message: String) {
    var payload: [String: Any] = [
        "jsonrpc": "2.0",
        "error": ["code": code, "message": message]
    ]
    if let id = id { payload["id"] = id }
    writeJson(payload)
}

final class HelperState {
    var axCache: [String: AXUIElement] = [:]
    var axCounter: Int = 0
    var takeoverTap: CFMachPort?
    var takeoverSource: CFRunLoopSource?
    /// The last select-all confirmed in a background app; any other input forgets it.
    var backgroundSelection: BackgroundSelection?

    func cacheElement(_ el: AXUIElement) -> String {
        axCounter += 1
        let ref = "ax_\(axCounter)"
        axCache[ref] = el
        if axCache.count > 2000 {
            axCache.removeAll(keepingCapacity: true)
            axCache[ref] = el
        }
        return ref
    }
}

let state = HelperState()

func getPermissionsDict() -> [String: Any] {
    let screenGranted = CGPreflightScreenCaptureAccess()
    let axGranted = AXIsProcessTrusted()
    return [
        "platform": "darwin",
        "displayServer": "quartz",
        "screenRecording": screenGranted ? "granted" : "denied",
        "accessibility": axGranted ? "granted" : "denied",
        "inputMonitoring": axGranted ? "granted" : "not_determined"
    ]
}

func listDisplays() -> [[String: Any]] {
    let mainId = CGMainDisplayID()
    return NSScreen.screens.enumerated().map { idx, screen in
        let num = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? CGDirectDisplayID ?? mainId
        let bounds = CGDisplayBounds(num)
        let scale = Double(screen.backingScaleFactor)
        return [
            "id": String(num),
            "name": screen.localizedName,
            "isPrimary": num == mainId,
            "logicalBounds": [
                "x": Int(bounds.origin.x),
                "y": Int(bounds.origin.y),
                "width": Int(bounds.size.width),
                "height": Int(bounds.size.height)
            ],
            "physicalSize": [
                "width": Int(bounds.size.width * scale),
                "height": Int(bounds.size.height * scale)
            ],
            "scaleFactor": scale
        ]
    }
}

func listWindows(includeMinimized: Bool) -> [[String: Any]] {
    let frontPid = NSWorkspace.shared.frontmostApplication?.processIdentifier ?? -1
    let infoList = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
    var results: [[String: Any]] = []
    for info in infoList {
        let layer = info[kCGWindowLayer as String] as? Int ?? 0
        if layer != 0 { continue }
        guard let wid = info[kCGWindowNumber as String] as? Int,
              let pid = info[kCGWindowOwnerPID as String] as? Int32,
              let boundsDict = info[kCGWindowBounds as String] as? [String: Any],
              let x = boundsDict["X"] as? Double,
              let y = boundsDict["Y"] as? Double,
              let w = boundsDict["Width"] as? Double,
              let h = boundsDict["Height"] as? Double else { continue }
        if w < 20 || h < 20 { continue }
        let ownerName = info[kCGWindowOwnerName as String] as? String ?? "Unknown"
        let title = info[kCGWindowName as String] as? String ?? ""
        let app = NSRunningApplication(processIdentifier: pid)
        let bundleId = app?.bundleIdentifier ?? ownerName
        if !includeMinimized && (app?.isHidden ?? false) { continue }
        results.append([
            "windowId": String(wid),
            "pid": Int(pid),
            "appName": app?.localizedName ?? ownerName,
            "appId": bundleId,
            "title": title,
            "bounds": ["x": Int(x), "y": Int(y), "width": Int(w), "height": Int(h)],
            "displayId": String(CGMainDisplayID()),
            "isFocused": pid == frontPid,
            "isMinimized": false
        ])
    }
    return results
}

func resizeCGImage(_ image: CGImage, maxWidth: Int, maxHeight: Int) -> CGImage {
    let w = image.width
    let h = image.height
    let scale = min(1.0, min(Double(maxWidth) / Double(max(1, w)), Double(maxHeight) / Double(max(1, h))))
    if scale >= 1.0 { return image }
    let nw = max(1, Int((Double(w) * scale).rounded()))
    let nh = max(1, Int((Double(h) * scale).rounded()))
    guard let ctx = CGContext(
        data: nil,
        width: nw,
        height: nh,
        bitsPerComponent: 8,
        bytesPerRow: 0,
        space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    ) else { return image }
    ctx.interpolationQuality = .high
    ctx.draw(image, in: CGRect(x: 0, y: 0, width: nw, height: nh))
    return ctx.makeImage() ?? image
}

func pngBase64(from image: CGImage) -> String? {
    let rep = NSBitmapImageRep(cgImage: image)
    guard let data = rep.representation(using: .png, properties: [:]) else { return nil }
    return data.base64EncodedString()
}

func captureViaScreencaptureCli(windowId: String?, region: CGRect?) -> CGImage? {
    let tmp = "/tmp/flexcrew-cap-\(UUID().uuidString).png"
    defer { try? FileManager.default.removeItem(atPath: tmp) }
    let proc = Process()
    proc.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
    var args = ["-x", "-t", "png"]
    if let wid = windowId {
        args.append(contentsOf: ["-l", wid])
    } else if let r = region {
        args.append(contentsOf: ["-R", "\(Int(r.origin.x)),\(Int(r.origin.y)),\(Int(r.width)),\(Int(r.height))"])
    }
    args.append(tmp)
    proc.arguments = args
    do {
        try proc.run()
        proc.waitUntilExit()
        guard proc.terminationStatus == 0,
              let nsImg = NSImage(contentsOfFile: tmp),
              let cgImg = nsImg.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
            return nil
        }
        return cgImg
    } catch {
        return nil
    }
}

func captureSync(params: [String: Any]) -> (result: [String: Any]?, error: String?) {
    if !CGPreflightScreenCaptureAccess() {
        return (nil, "Screen Recording permission is denied. Enable Screen & System Audio Recording for your terminal/IDE (or FlexCrew) in System Settings > Privacy & Security, then restart FlexCrew.")
    }

    let target = params["target"] as? String ?? "display"
    let maxW = params["maxWidth"] as? Int ?? 1600
    let maxH = params["maxHeight"] as? Int ?? 1000
    let windowIdStr = params["windowId"] as? String
    let displayIdStr = params["displayId"] as? String

    var logicalBounds = CGRect.zero
    var scaleFactor = 1.0
    var windowMeta: [String: Any]? = nil
    var capturedImage: CGImage? = nil

    if target == "app" {
        // Every window of one app (menus and panels too) and nothing of any other app.
        guard let pidNum = params["pid"] as? Int, pidNum > 0 else {
            return (nil, "An app capture needs the app's process.")
        }
        var zoom: CGRect? = nil
        if let reg = params["region"] as? [String: Any] {
            zoom = CGRect(x: reg["x"] as? Double ?? 0, y: reg["y"] as? Double ?? 0,
                          width: reg["width"] as? Double ?? 0, height: reg["height"] as? Double ?? 0)
        }
        // The app's front normal window describes the capture: its process, app and title.
        windowMeta = listWindows(includeMinimized: false).first { ($0["pid"] as? Int) == pidNum }
        guard windowMeta != nil else { return (nil, "The app has no window on screen.") }
        guard #available(macOS 14.0, *) else { return (nil, "Capturing all of an app's windows needs macOS 14 or later.") }
        guard let shot = captureAppWindows(pid: pid_t(pidNum), region: zoom) else {
            return (nil, "The app's windows could not be captured.")
        }
        capturedImage = shot.image
        logicalBounds = shot.logical
        scaleFactor = shot.scale
    } else if target == "window", let widStr = windowIdStr, let wid = CGWindowID(widStr) {
        let windows = listWindows(includeMinimized: true)
        windowMeta = windows.first { ($0["windowId"] as? String) == widStr }
        if let b = windowMeta?["bounds"] as? [String: Int] {
            logicalBounds = CGRect(x: b["x"] ?? 0, y: b["y"] ?? 0, width: b["width"] ?? 800, height: b["height"] ?? 600)
        }
        // A zoom inside the window: only the part of this window under `region`, never the screen there.
        var zoom: CGRect? = nil
        if let reg = params["region"] as? [String: Any] {
            let wanted = CGRect(x: reg["x"] as? Double ?? 0, y: reg["y"] as? Double ?? 0,
                                width: reg["width"] as? Double ?? 0, height: reg["height"] as? Double ?? 0)
            let inside = wanted.intersection(logicalBounds)
            guard !inside.isNull, inside.width >= 4, inside.height >= 4 else {
                return (nil, "The zoom is outside the window.")
            }
            zoom = inside
        }
        if #available(macOS 14.0, *) {
            let sem = DispatchSemaphore(value: 0)
            SCShareableContent.getExcludingDesktopWindows(false, onScreenWindowsOnly: true) { content, _ in
                defer { sem.signal() }
                guard let scWin = content?.windows.first(where: { $0.windowID == wid }) else { return }
                let filter = SCContentFilter(desktopIndependentWindow: scWin)
                let cfg = SCStreamConfiguration()
                let scale = Double(filter.pointPixelScale)
                scaleFactor = scale > 0 ? scale : 2.0
                if let z = zoom {
                    cfg.sourceRect = CGRect(x: z.minX - scWin.frame.minX, y: z.minY - scWin.frame.minY, width: z.width, height: z.height)
                    cfg.width = Int(z.width * scaleFactor)
                    cfg.height = Int(z.height * scaleFactor)
                } else {
                    cfg.width = Int(scWin.frame.width * scaleFactor)
                    cfg.height = Int(scWin.frame.height * scaleFactor)
                }
                cfg.showsCursor = (params["includeCursor"] as? Bool) ?? false
                let imgSem = DispatchSemaphore(value: 0)
                SCScreenshotManager.captureImage(contentFilter: filter, configuration: cfg) { img, _ in
                    capturedImage = img
                    imgSem.signal()
                }
                _ = imgSem.wait(timeout: .now() + 6.0)
            }
            _ = sem.wait(timeout: .now() + 6.0)
        }
        if capturedImage != nil, let z = zoom {
            logicalBounds = z
        } else if capturedImage == nil {
            // The command-line fallback can only take the whole window; the bounds stay the window's.
            capturedImage = captureViaScreencaptureCli(windowId: widStr, region: nil)
        }
    } else {
        let displays = listDisplays()
        let selected = displays.first { ($0["id"] as? String) == displayIdStr } ?? displays.first { ($0["isPrimary"] as? Bool) == true } ?? displays.first
        let did = UInt32(selected?["id"] as? String ?? "") ?? CGMainDisplayID()
        logicalBounds = CGDisplayBounds(did)
        scaleFactor = selected?["scaleFactor"] as? Double ?? 2.0
        if target == "region", let reg = params["region"] as? [String: Any] {
            logicalBounds = CGRect(
                x: reg["x"] as? Double ?? 0,
                y: reg["y"] as? Double ?? 0,
                width: reg["width"] as? Double ?? 400,
                height: reg["height"] as? Double ?? 300
            )
        }

        if #available(macOS 14.0, *) {
            let sem = DispatchSemaphore(value: 0)
            SCShareableContent.getExcludingDesktopWindows(false, onScreenWindowsOnly: true) { content, _ in
                defer { sem.signal() }
                guard let scDisp = content?.displays.first(where: { $0.displayID == did }) else { return }
                let hudWindows = (content?.windows ?? []).filter { $0.owningApplication?.bundleIdentifier == "com.flexcrew.desktop" && ($0.title ?? "").contains("HUD") }
                let filter = SCContentFilter(display: scDisp, excludingWindows: hudWindows)
                let cfg = SCStreamConfiguration()
                if target == "region" {
                    cfg.sourceRect = CGRect(
                        x: logicalBounds.origin.x - CGDisplayBounds(did).origin.x,
                        y: logicalBounds.origin.y - CGDisplayBounds(did).origin.y,
                        width: logicalBounds.width,
                        height: logicalBounds.height
                    )
                    cfg.width = Int(logicalBounds.width * scaleFactor)
                    cfg.height = Int(logicalBounds.height * scaleFactor)
                } else {
                    cfg.width = Int(logicalBounds.width * scaleFactor)
                    cfg.height = Int(logicalBounds.height * scaleFactor)
                }
                cfg.showsCursor = (params["includeCursor"] as? Bool) ?? false
                let imgSem = DispatchSemaphore(value: 0)
                SCScreenshotManager.captureImage(contentFilter: filter, configuration: cfg) { img, _ in
                    capturedImage = img
                    imgSem.signal()
                }
                _ = imgSem.wait(timeout: .now() + 6.0)
            }
            _ = sem.wait(timeout: .now() + 6.0)
        }
        if capturedImage == nil {
            capturedImage = captureViaScreencaptureCli(windowId: nil, region: target == "region" ? logicalBounds : nil)
        }
    }

    guard let captured = capturedImage else {
        return (nil, "Screen capture failed or timed out.")
    }
    // Password fields go before the image leaves the helper; when that cannot be done, nothing goes.
    let maskPid = (windowMeta?["pid"] as? Int).map { pid_t($0) }
    let raw: CGImage
    switch secureFieldVerdict(pid: maskPid) {
    case .hold(let reason):
        return (nil, reason)
    case .mask(let rects):
        guard let masked = applySecureMask(captured, rects: rects, logical: logicalBounds) else {
            return (nil, "Screenshot held: password fields could not be hidden.")
        }
        raw = masked
    }
    let resized = resizeCGImage(raw, maxWidth: maxW, maxHeight: maxH)
    guard let b64 = pngBase64(from: resized) else {
        return (nil, "Failed to encode screenshot PNG.")
    }

    var out: [String: Any] = [
        "mimeType": "image/png",
        "dataBase64": b64,
        "imageWidth": resized.width,
        "imageHeight": resized.height,
        "logicalBounds": [
            "x": Int(logicalBounds.origin.x),
            "y": Int(logicalBounds.origin.y),
            "width": Int(logicalBounds.width),
            "height": Int(logicalBounds.height)
        ],
        "scaleFactor": scaleFactor
    ]
    if let wm = windowMeta { out["windowMeta"] = wm }
    // What was really captured, so the caller can refuse a picture an older helper took of something else.
    out["capturedAs"] = target
    return (out, nil)
}

func axStringAttr(_ el: AXUIElement, _ attr: String) -> String? {
    var val: CFTypeRef?
    guard AXUIElementCopyAttributeValue(el, attr as CFString, &val) == .success else { return nil }
    return val as? String
}

func axBoolAttr(_ el: AXUIElement, _ attr: String) -> Bool? {
    var val: CFTypeRef?
    guard AXUIElementCopyAttributeValue(el, attr as CFString, &val) == .success else { return nil }
    return val as? Bool
}

func axBounds(_ el: AXUIElement) -> [String: Int]? {
    var posRef: CFTypeRef?
    var sizeRef: CFTypeRef?
    guard AXUIElementCopyAttributeValue(el, kAXPositionAttribute as CFString, &posRef) == .success,
          AXUIElementCopyAttributeValue(el, kAXSizeAttribute as CFString, &sizeRef) == .success,
          let posVal = posRef, let sizeVal = sizeRef else { return nil }
    var pt = CGPoint.zero
    var sz = CGSize.zero
    AXValueGetValue(posVal as! AXValue, .cgPoint, &pt)
    AXValueGetValue(sizeVal as! AXValue, .cgSize, &sz)
    return ["x": Int(pt.x), "y": Int(pt.y), "width": Int(sz.width), "height": Int(sz.height)]
}

func axActions(_ el: AXUIElement) -> [String] {
    var arr: CFArray?
    guard AXUIElementCopyActionNames(el, &arr) == .success, let list = arr as? [String] else { return [] }
    return list
}

func inspectAxTree(pid: pid_t, maxDepth: Int, maxNodes: Int, filterRole: String?) -> [String: Any] {
    let appEl = AXUIElementCreateApplication(pid)
    let app = NSRunningApplication(processIdentifier: pid)
    var nodes: [[String: Any]] = []
    var truncated = false
    let interactiveRoles: Set<String> = [
        "AXButton", "AXTextField", "AXTextArea", "AXSecureTextField",
        "AXCheckBox", "AXRadioButton", "AXMenuItem", "AXTab", "AXLink",
        "AXPopUpButton", "AXComboBox", "AXSlider", "AXSearchField"
    ]

    func walk(_ el: AXUIElement, depth: Int) {
        if nodes.count >= maxNodes { truncated = true; return }
        if depth > maxDepth { return }
        let role = axStringAttr(el, kAXRoleAttribute) ?? "Unknown"
        let title = axStringAttr(el, kAXTitleAttribute) ?? axStringAttr(el, kAXDescriptionAttribute) ?? axStringAttr(el, kAXPlaceholderValueAttribute)
        let isSecure = isSecureElement(el)
        let valuePreview = isSecure ? nil : axStringAttr(el, kAXValueAttribute).map { String($0.prefix(80)) }
        let actions = axActions(el)
        let focused = axBoolAttr(el, kAXFocusedAttribute) ?? false
        let meaningful = interactiveRoles.contains(role) || focused || (title != nil && !title!.isEmpty) || (valuePreview != nil && !valuePreview!.isEmpty) || !actions.isEmpty

        if (filterRole == nil && meaningful) || filterRole == role {
            var node: [String: Any] = [
                "refId": state.cacheElement(el),
                "role": role,
                "enabled": axBoolAttr(el, kAXEnabledAttribute) ?? true,
                "focused": focused,
                "isSecure": isSecure,
                "actions": actions
            ]
            if let t = title, !t.isEmpty { node["title"] = t }
            if let v = valuePreview, !v.isEmpty { node["valuePreview"] = v }
            if let b = axBounds(el) { node["bounds"] = b }
            nodes.append(node)
        }

        var childrenRef: CFTypeRef?
        if AXUIElementCopyAttributeValue(el, kAXChildrenAttribute as CFString, &childrenRef) == .success,
           let children = childrenRef as? [AXUIElement] {
            for child in children {
                if nodes.count >= maxNodes { truncated = true; break }
                walk(child, depth: depth + 1)
            }
        }
    }

    walk(appEl, depth: 0)
    return [
        "pid": Int(pid),
        "appName": app?.localizedName ?? "Unknown",
        "appId": app?.bundleIdentifier ?? "unknown",
        "rootTitle": axStringAttr(appEl, kAXTitleAttribute) ?? "",
        "truncated": truncated,
        "nodes": nodes
    ]
}

func isFocusedElementSecure() -> Bool {
    let sys = AXUIElementCreateSystemWide()
    var focused: CFTypeRef?
    guard AXUIElementCopyAttributeValue(sys, kAXFocusedUIElementAttribute as CFString, &focused) == .success,
          let el = focused, CFGetTypeID(el) == AXUIElementGetTypeID() else { return false }
    return isSecureElement(el as! AXUIElement)
}

func keyCodeFor(_ key: String) -> CGKeyCode? {
    let map: [String: CGKeyCode] = [
        "Return": 36, "Enter": 36, "Tab": 48, "Space": 49, "Backspace": 51, "Delete": 117,
        "Escape": 53, "Esc": 53,
        "ArrowLeft": 123, "Left": 123, "ArrowRight": 124, "Right": 124,
        "ArrowDown": 125, "Down": 125, "ArrowUp": 126, "Up": 126,
        "Home": 115, "End": 119, "PageUp": 116, "PageDown": 121,
        "F1": 122, "F2": 120, "F3": 99, "F4": 118, "F5": 96, "F6": 97,
        "F7": 98, "F8": 100, "F9": 101, "F10": 109, "F11": 103, "F12": 111,
        "-": 27, "Minus": 27, "=": 24, "Equal": 24,
        "[": 33, "BracketLeft": 33, "]": 30, "BracketRight": 30,
        "\\": 42, "Backslash": 42, ";": 41, "Semicolon": 41,
        "'": 39, "Quote": 39, ",": 43, "Comma": 43,
        ".": 47, "Period": 47, "/": 44, "Slash": 44,
        "`": 50, "Backquote": 50,
        "a": 0, "b": 11, "c": 8, "d": 2, "e": 14, "f": 3, "g": 5, "h": 4, "i": 34, "j": 38,
        "k": 40, "l": 37, "m": 46, "n": 45, "o": 31, "p": 35, "q": 12, "r": 15, "s": 1,
        "t": 17, "u": 32, "v": 9, "w": 13, "x": 7, "y": 16, "z": 6,
        "0": 29, "1": 18, "2": 19, "3": 20, "4": 21, "5": 23, "6": 22, "7": 26, "8": 28, "9": 25
    ]
    if let exact = map[key] { return exact }
    return map[key.lowercased()]
}

func postEvent(_ event: CGEvent, pid: pid_t?, background: Bool) {
    event.setIntegerValueField(.eventSourceUserData, value: FLEXCREW_EVENT_TAG)
    if background, let pid = pid {
        event.postToPid(pid)
    } else {
        event.post(tap: .cghidEventTap)
    }
}

func currentCursorQuartzPoint() -> CGPoint {
    let loc = NSEvent.mouseLocation
    let mainH = NSScreen.screens.first?.frame.height ?? 0
    return CGPoint(x: loc.x, y: mainH - loc.y)
}

func smoothMoveCursor(to pt: CGPoint, src: CGEventSource?, pid: pid_t?, background: Bool) {
    if background {
        if let ev = CGEvent(mouseEventSource: src, mouseType: .mouseMoved, mouseCursorPosition: pt, mouseButton: .left) {
            postEvent(ev, pid: pid, background: true)
        }
        return
    }
    let start = currentCursorQuartzPoint()
    let dist = hypot(pt.x - start.x, pt.y - start.y)
    let steps = dist < 4 ? 1 : min(18, max(6, Int(dist / 45.0)))
    for i in 1...steps {
        let t = Double(i) / Double(steps)
        // Ease-out curve for natural pointer deceleration
        let eased = 1.0 - pow(1.0 - t, 2.0)
        let cur = CGPoint(x: start.x + (pt.x - start.x) * eased, y: start.y + (pt.y - start.y) * eased)
        CGWarpMouseCursorPosition(cur)
        CGAssociateMouseAndMouseCursorPosition(1)
        if let ev = CGEvent(mouseEventSource: src, mouseType: .mouseMoved, mouseCursorPosition: cur, mouseButton: .left) {
            postEvent(ev, pid: pid, background: false)
        }
        if i < steps { usleep(8_000) }
    }
}

func performMouseAction(params: [String: Any]) -> [String: Any] {
    if !AXIsProcessTrusted() {
        return [
            "ok": false,
            "error": "Accessibility permission is denied. Enable Accessibility for your terminal/IDE (or FlexCrew) in System Settings > Privacy & Security > Accessibility, then restart FlexCrew."
        ]
    }
    let type = params["type"] as? String ?? "click"
    let x = params["x"] as? Double ?? 0
    let y = params["y"] as? Double ?? 0
    let pt = CGPoint(x: x, y: y)
    let pid = (params["pid"] as? Int).map { pid_t($0) }
    let bg = (params["targetMode"] as? String) == "background"
    let src = CGEventSource(stateID: .hidSystemState)

    smoothMoveCursor(to: pt, src: src, pid: pid, background: bg)
    if !bg && type != "move" { usleep(15_000) }

    switch type {
    case "move":
        break
    case "click", "double_click", "triple_click", "right_click", "middle_click":
        let isRight = type == "right_click"
        let isMiddle = type == "middle_click"
        let btn: CGMouseButton = isRight ? .right : (isMiddle ? .center : .left)
        let downType: CGEventType = isRight ? .rightMouseDown : (isMiddle ? .otherMouseDown : .leftMouseDown)
        let upType: CGEventType = isRight ? .rightMouseUp : (isMiddle ? .otherMouseUp : .leftMouseUp)
        let clicks = type == "triple_click" ? 3 : (type == "double_click" ? 2 : 1)
        for c in 1...clicks {
            if let down = CGEvent(mouseEventSource: src, mouseType: downType, mouseCursorPosition: pt, mouseButton: btn),
               let up = CGEvent(mouseEventSource: src, mouseType: upType, mouseCursorPosition: pt, mouseButton: btn) {
                down.setIntegerValueField(.mouseEventClickState, value: Int64(c))
                up.setIntegerValueField(.mouseEventClickState, value: Int64(c))
                postEvent(down, pid: pid, background: bg)
                usleep(25_000)
                postEvent(up, pid: pid, background: bg)
            }
            if c < clicks { usleep(40_000) }
        }
    case "down":
        if let down = CGEvent(mouseEventSource: src, mouseType: .leftMouseDown, mouseCursorPosition: pt, mouseButton: .left) {
            postEvent(down, pid: pid, background: bg)
        }
    case "up":
        if let up = CGEvent(mouseEventSource: src, mouseType: .leftMouseUp, mouseCursorPosition: pt, mouseButton: .left) {
            postEvent(up, pid: pid, background: bg)
        }
    case "drag":
        let ex = params["endX"] as? Double ?? x
        let ey = params["endY"] as? Double ?? y
        let endPt = CGPoint(x: ex, y: ey)
        if let down = CGEvent(mouseEventSource: src, mouseType: .leftMouseDown, mouseCursorPosition: pt, mouseButton: .left) {
            postEvent(down, pid: pid, background: bg)
        }
        for step in 1...10 {
            let t = Double(step) / 10.0
            let cur = CGPoint(x: x + (ex - x) * t, y: y + (ey - y) * t)
            if let drag = CGEvent(mouseEventSource: src, mouseType: .leftMouseDragged, mouseCursorPosition: cur, mouseButton: .left) {
                postEvent(drag, pid: pid, background: bg)
            }
            usleep(12_000)
        }
        if let up = CGEvent(mouseEventSource: src, mouseType: .leftMouseUp, mouseCursorPosition: endPt, mouseButton: .left) {
            postEvent(up, pid: pid, background: bg)
        }
    case "scroll":
        let dy = Int32(params["deltaY"] as? Double ?? -5)
        let dx = Int32(params["deltaX"] as? Double ?? 0)
        if let ev = CGEvent(scrollWheelEvent2Source: src, units: .line, wheelCount: 2, wheel1: dy, wheel2: dx, wheel3: 0) {
            ev.location = pt
            postEvent(ev, pid: pid, background: bg)
        }
    default:
        break
    }
    return ["ok": true, "appliedMode": bg ? "background" : "foreground"]
}

func performKeyboardAction(params: [String: Any]) -> [String: Any] {
    let type = params["type"] as? String ?? "key_press"
    let pid = (params["pid"] as? Int).map { pid_t($0) }
    let bg = (params["targetMode"] as? String) == "background"
    let src = CGEventSource(stateID: .hidSystemState)

    if type == "type_text" {
        let text = params["text"] as? String ?? ""
        // In the background the field is the target process's own, not the front app's.
        if bg, let pid {
            if let result = backgroundType(pid: pid, text: text) { return result }
            if let el = appFocusedElement(pid: pid), isSecureElement(el) { return ["ok": false, "blockedSecureField": true] }
        } else if isFocusedElementSecure() {
            return ["ok": false, "blockedSecureField": true]
        }
        for scalar in text.utf16 {
            var ch = scalar
            if let down = CGEvent(keyboardEventSource: src, virtualKey: 0, keyDown: true),
               let up = CGEvent(keyboardEventSource: src, virtualKey: 0, keyDown: false) {
                down.keyboardSetUnicodeString(stringLength: 1, unicodeString: &ch)
                up.keyboardSetUnicodeString(stringLength: 1, unicodeString: &ch)
                postEvent(down, pid: pid, background: bg)
                postEvent(up, pid: pid, background: bg)
            }
        }
        return ["ok": true]
    }

    guard let key = params["key"] as? String, let code = keyCodeFor(key) else {
        return ["ok": false, "error": "Unsupported key"]
    }
    let modifierNames = params["modifiers"] as? [String] ?? []
    if bg, let pid, type == "press_key" || type == "key_press", isSelectAllKey(key, modifiers: modifierNames),
       let result = backgroundSelectAll(pid: pid) {
        return result
    }
    state.backgroundSelection = nil
    var flags: CGEventFlags = []
    for mod in modifierNames {
        switch mod {
        case "Control": flags.insert(.maskControl)
        case "Alt": flags.insert(.maskAlternate)
        case "Shift": flags.insert(.maskShift)
        case "Meta": flags.insert(.maskCommand)
        default: break
        }
    }

    if type == "hold_key" {
        let durationMs = max(50, min(10000, params["duration_ms"] as? Int ?? 500))
        if let down = CGEvent(keyboardEventSource: src, virtualKey: code, keyDown: true) {
            down.flags = flags
            postEvent(down, pid: pid, background: bg)
        }
        usleep(useconds_t(durationMs * 1000))
        if let up = CGEvent(keyboardEventSource: src, virtualKey: code, keyDown: false) {
            up.flags = flags
            postEvent(up, pid: pid, background: bg)
        }
        return ["ok": true]
    }

    let isPress = type == "press_key" || type == "key_press"
    if type == "key_down" || isPress {
        if let down = CGEvent(keyboardEventSource: src, virtualKey: code, keyDown: true) {
            down.flags = flags
            postEvent(down, pid: pid, background: bg)
        }
    }
    if isPress { usleep(20_000) }
    if type == "key_up" || isPress {
        if let up = CGEvent(keyboardEventSource: src, virtualKey: code, keyDown: false) {
            up.flags = flags
            postEvent(up, pid: pid, background: bg)
        }
    }
    return ["ok": true]
}

func setTakeoverWatch(enabled: Bool) {
    if let tap = state.takeoverTap {
        CGEvent.tapEnable(tap: tap, enable: false)
        if let src = state.takeoverSource {
            CFRunLoopRemoveSource(CFRunLoopGetMain(), src, .commonModes)
        }
        state.takeoverTap = nil
        state.takeoverSource = nil
    }
    if !enabled { return }

    let mask = CGEventMask((1 << CGEventType.leftMouseDown.rawValue) | (1 << CGEventType.rightMouseDown.rawValue) | (1 << CGEventType.keyDown.rawValue))
    guard let tap = CGEvent.tapCreate(
        tap: .cgSessionEventTap,
        place: .headInsertEventTap,
        options: .listenOnly,
        eventsOfInterest: mask,
        callback: { _, _, event, _ in
            if event.getIntegerValueField(.eventSourceUserData) != FLEXCREW_EVENT_TAG {
                writeJson(["jsonrpc": "2.0", "method": "human_input_detected"])
            }
            return Unmanaged.passUnretained(event)
        },
        userInfo: nil
    ) else { return }

    let src = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, tap, 0)
    CFRunLoopAddSource(CFRunLoopGetMain(), src, .commonModes)
    CGEvent.tapEnable(tap: tap, enable: true)
    state.takeoverTap = tap
    state.takeoverSource = src
}

func handleRequest(_ req: RpcRequest) {
    let params = req.params?.mapValues { $0.value } ?? [:]
    switch req.method {
    case "get_capabilities":
        respond(id: req.id, result: [
            "platform": "darwin",
            "displayServer": "quartz",
            "permissions": getPermissionsDict(),
            "features": ["screencapturekit", "ax_tree", "cgevent_tag", "takeover_watch"]
        ])
    case "request_permissions":
        _ = CGRequestScreenCaptureAccess()
        let opts = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
        _ = AXIsProcessTrustedWithOptions(opts)
        respond(id: req.id, result: getPermissionsDict())
    case "list_displays":
        respond(id: req.id, result: listDisplays())
    case "list_windows":
        let inc = params["includeMinimized"] as? Bool ?? false
        respond(id: req.id, result: listWindows(includeMinimized: inc))
    case "capture":
        let capRes = captureSync(params: params)
        if let cap = capRes.result {
            respond(id: req.id, result: cap)
        } else {
            respondError(id: req.id, message: capRes.error ?? "Screen capture failed.")
        }
    case "window_stack":
        let excluded = (params["excludePid"] as? Int).map { pid_t($0) }
        respond(id: req.id, result: windowStack(excludePid: excluded))
    case "get_ax_tree":
        guard let pidNum = params["pid"] as? Int else {
            respondError(id: req.id, message: "pid is required")
            return
        }
        let maxD = params["maxDepth"] as? Int ?? 14
        let maxN = params["maxNodes"] as? Int ?? 350
        let role = params["filterRole"] as? String
        respond(id: req.id, result: inspectAxTree(pid: pid_t(pidNum), maxDepth: maxD, maxNodes: maxN, filterRole: role))
    case "ax_action":
        guard let refId = params["refId"] as? String, let el = state.axCache[refId] else {
            respond(id: req.id, result: ["ok": false, "fallbackRecommended": true, "error": "Unknown or expired refId"])
            return
        }
        let action = params["action"] as? String ?? "press"
        if action == "set_value", let val = params["value"] as? String {
            if isSecureElement(el) {
                respond(id: req.id, result: ["ok": false, "error": "Cannot type into secure password field"])
                return
            }
            let err = AXUIElementSetAttributeValue(el, kAXValueAttribute as CFString, val as CFTypeRef)
            respond(id: req.id, result: ["ok": err == .success, "fallbackRecommended": err != .success])
        } else {
            let axAct = action == "focus" ? kAXRaiseAction : kAXPressAction
            let err = AXUIElementPerformAction(el, axAct as CFString)
            respond(id: req.id, result: ["ok": err == .success, "fallbackRecommended": err != .success])
        }
    case "focus_app":
        let pidVal = params["pid"] as? Int
        let appName = params["appName"] as? String
        var targetApp: NSRunningApplication?
        if let p = pidVal {
            targetApp = NSRunningApplication(processIdentifier: pid_t(p))
        } else if let name = appName?.lowercased() {
            targetApp = NSWorkspace.shared.runningApplications.first {
                ($0.localizedName?.lowercased() == name) || ($0.bundleIdentifier?.lowercased() == name)
            }
        }
        if let app = targetApp {
            let ok = app.activate()
            let pid = app.processIdentifier
            if let widStr = params["windowId"] as? String {
                let appEl = AXUIElementCreateApplication(pid)
                var winsRef: CFTypeRef?
                if AXUIElementCopyAttributeValue(appEl, kAXWindowsAttribute as CFString, &winsRef) == .success,
                   let axWins = winsRef as? [AXUIElement] {
                    let windows = listWindows(includeMinimized: true)
                    let targetTitle = windows.first { ($0["windowId"] as? String) == widStr }?["title"] as? String
                    for w in axWins {
                        let t = axStringAttr(w, kAXTitleAttribute)
                        if targetTitle == nil || t == targetTitle {
                            AXUIElementPerformAction(w, kAXRaiseAction as CFString)
                            AXUIElementSetAttributeValue(w, kAXMainAttribute as CFString, kCFBooleanTrue)
                            break
                        }
                    }
                }
            }
            respond(id: req.id, result: ["ok": ok, "pid": Int(pid), "appName": app.localizedName ?? ""])
        } else {
            respondError(id: req.id, message: "Target application not found")
        }
    case "mouse_action":
        state.backgroundSelection = nil
        respond(id: req.id, result: performMouseAction(params: params))
    case "keyboard_action":
        respond(id: req.id, result: performKeyboardAction(params: params))
    case "cursor_position":
        let loc = NSEvent.mouseLocation
        let mainH = NSScreen.screens.first?.frame.height ?? 0
        respond(id: req.id, result: ["x": Int(loc.x), "y": Int(mainH - loc.y)])
    case "set_takeover_watch":
        let enabled = params["enabled"] as? Bool ?? false
        DispatchQueue.main.async { setTakeoverWatch(enabled: enabled) }
        respond(id: req.id, result: ["ok": true])
    default:
        respondError(id: req.id, code: -32601, message: "Unknown method: \(req.method)")
    }
}

DispatchQueue.global(qos: .userInitiated).async {
    while let line = readLine() {
        guard let data = line.data(using: .utf8),
              let req = try? jsonDecoder.decode(RpcRequest.self, from: data) else {
            continue
        }
        handleRequest(req)
    }
    exit(0)
}

RunLoop.main.run()
