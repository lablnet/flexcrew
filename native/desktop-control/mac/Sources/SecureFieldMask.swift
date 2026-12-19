import AppKit
import ApplicationServices
import CoreGraphics

// Password fields are blacked out of every screenshot before it leaves the helper: their
// bounds only, never their values.
//
// - The focused field fails closed: when the focused element of the captured app is a
//   password field whose bounds cannot be read, no image is returned at all.
// - Other password fields are best effort: a scan of the app's windows bounded by node count
//   and depth, with a short Accessibility timeout so a hung app cannot stall a capture.
// - Without Accessibility nothing can be checked, so no image is returned.
//
// Limits: apps that do not report their fields to Accessibility, custom controls, and fields
// past the scan's budget.

/// Most elements a scan for password fields reads, and how deep it goes.
let secureScanMaxNodes = 400
let secureScanMaxDepth = 14
/// The longest one Accessibility read of the captured app may take, in seconds.
let secureScanTimeout: Float = 0.25
/// Extra points around a field, so a focus ring or a rounding edge never shows.
let secureMaskPadding: CGFloat = 3

/// What to do with one screenshot.
enum SecureFieldVerdict {
    /// Black out these rectangles (global points, top-left origin), then send.
    case mask([CGRect])
    /// Send nothing, for this reason.
    case hold(String)
}

/// Whether an element is a password field: its role, or (for standard text fields) its subrole.
func isSecureElement(_ el: AXUIElement) -> Bool {
    if axStringAttr(el, kAXRoleAttribute) == "AXSecureTextField" { return true }
    return axStringAttr(el, kAXSubroleAttribute) == "AXSecureTextField"
}

/// An element's frame in global points, or nil when it is missing, empty or not finite.
func axFrame(_ el: AXUIElement) -> CGRect? {
    var posRef: CFTypeRef?
    var sizeRef: CFTypeRef?
    guard AXUIElementCopyAttributeValue(el, kAXPositionAttribute as CFString, &posRef) == .success,
          AXUIElementCopyAttributeValue(el, kAXSizeAttribute as CFString, &sizeRef) == .success,
          let posVal = posRef, let sizeVal = sizeRef,
          CFGetTypeID(posVal) == AXValueGetTypeID(), CFGetTypeID(sizeVal) == AXValueGetTypeID() else { return nil }
    var pt = CGPoint.zero
    var sz = CGSize.zero
    guard AXValueGetValue(posVal as! AXValue, .cgPoint, &pt),
          AXValueGetValue(sizeVal as! AXValue, .cgSize, &sz) else { return nil }
    let rect = CGRect(origin: pt, size: sz)
    guard rect.origin.x.isFinite, rect.origin.y.isFinite, rect.width.isFinite, rect.height.isFinite,
          rect.width > 0, rect.height > 0 else { return nil }
    return rect
}

/// The process whose password fields matter for a capture: the captured window's app, or the
/// app that has keyboard focus (which may be another process's panel) for a screen capture.
func focusedProcess() -> pid_t? {
    let sys = AXUIElementCreateSystemWide()
    var appRef: CFTypeRef?
    if AXUIElementCopyAttributeValue(sys, kAXFocusedApplicationAttribute as CFString, &appRef) == .success,
       let app = appRef, CFGetTypeID(app) == AXUIElementGetTypeID() {
        var pid: pid_t = 0
        if AXUIElementGetPid(app as! AXUIElement, &pid) == .success, pid > 0 { return pid }
    }
    return NSWorkspace.shared.frontmostApplication?.processIdentifier
}

/// The password fields of `pid` that a screenshot must not show, or a reason to send nothing.
func secureFieldVerdict(pid: pid_t?) -> SecureFieldVerdict {
    guard AXIsProcessTrusted() else {
        return .hold("Screenshot held: Accessibility is off, so password fields cannot be hidden. Allow Accessibility for FlexCrew.")
    }
    guard let pid = pid ?? focusedProcess() else { return .mask([]) }
    let appEl = AXUIElementCreateApplication(pid)
    AXUIElementSetMessagingTimeout(appEl, secureScanTimeout)
    var rects: [CGRect] = []

    var focusedRef: CFTypeRef?
    if AXUIElementCopyAttributeValue(appEl, kAXFocusedUIElementAttribute as CFString, &focusedRef) == .success,
       let focused = focusedRef, CFGetTypeID(focused) == AXUIElementGetTypeID() {
        let el = focused as! AXUIElement
        if isSecureElement(el) {
            guard let frame = axFrame(el) else {
                return .hold("Screenshot held: a password field is focused and its position could not be read.")
            }
            rects.append(frame)
        }
    }

    var seen = 0
    func walk(_ el: AXUIElement, depth: Int) {
        if seen >= secureScanMaxNodes || depth > secureScanMaxDepth { return }
        seen += 1
        if isSecureElement(el), let frame = axFrame(el) { rects.append(frame) }
        var childrenRef: CFTypeRef?
        guard AXUIElementCopyAttributeValue(el, kAXChildrenAttribute as CFString, &childrenRef) == .success,
              let children = childrenRef as? [AXUIElement] else { return }
        for child in children {
            if seen >= secureScanMaxNodes { return }
            walk(child, depth: depth + 1)
        }
    }
    var windowsRef: CFTypeRef?
    if AXUIElementCopyAttributeValue(appEl, kAXWindowsAttribute as CFString, &windowsRef) == .success,
       let windows = windowsRef as? [AXUIElement] {
        for window in windows { walk(window, depth: 0) }
    }
    return .mask(rects)
}

/// Pixel rectangles (top-left origin) of `rects`, for an image of `width`×`height` pixels that
/// shows `logical` (global points). Rectangles outside the image are dropped. Pure.
func maskPixelRects(_ rects: [CGRect], logical: CGRect, width: Int, height: Int, padding: CGFloat = secureMaskPadding) -> [CGRect] {
    guard logical.width > 0, logical.height > 0, width > 0, height > 0 else { return [] }
    let sx = CGFloat(width) / logical.width
    let sy = CGFloat(height) / logical.height
    let image = CGRect(x: 0, y: 0, width: CGFloat(width), height: CGFloat(height))
    return rects.compactMap { r in
        let grown = r.insetBy(dx: -padding, dy: -padding)
        let px = CGRect(
            x: ((grown.minX - logical.minX) * sx).rounded(.down),
            y: ((grown.minY - logical.minY) * sy).rounded(.down),
            width: (grown.width * sx).rounded(.up),
            height: (grown.height * sy).rounded(.up)
        ).intersection(image)
        return px.isNull || px.isEmpty ? nil : px
    }
}

/// `image` with `rects` (global points) filled black; `logical` is the area the image shows.
func applySecureMask(_ image: CGImage, rects: [CGRect], logical: CGRect) -> CGImage? {
    let pixels = maskPixelRects(rects, logical: logical, width: image.width, height: image.height)
    if pixels.isEmpty { return image }
    guard let ctx = CGContext(
        data: nil,
        width: image.width,
        height: image.height,
        bitsPerComponent: 8,
        bytesPerRow: 0,
        space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    ) else { return nil }
    let h = CGFloat(image.height)
    ctx.draw(image, in: CGRect(x: 0, y: 0, width: CGFloat(image.width), height: h))
    ctx.setFillColor(CGColor(red: 0, green: 0, blue: 0, alpha: 1))
    // The context's origin is at the bottom left; the rectangles count from the top.
    for r in pixels { ctx.fill(CGRect(x: r.minX, y: h - r.maxY, width: r.width, height: r.height)) }
    return ctx.makeImage()
}
