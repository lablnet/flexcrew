import ApplicationServices
import Foundation

// Typing into an app in the background (its window behind others, input sent to its process).
// A background app can ignore posted shortcuts and keys, so the helper writes through
// Accessibility where it can and reads the result back; what it cannot confirm is an error the
// planner hears about, never a silent success. Every check is on the focused element of the
// target process itself, never on whatever app is in front.

// The pure rules are in TextVerification.swift.

// MARK: Accessibility

private let textRoles: Set<String> = ["AXTextField", "AXTextArea", "AXSearchField", "AXComboBox", "AXSecureTextField"]

/// The element that has keyboard focus inside process `pid`, when it belongs to that process.
func appFocusedElement(pid: pid_t) -> AXUIElement? {
    let app = AXUIElementCreateApplication(pid)
    var ref: CFTypeRef?
    guard AXUIElementCopyAttributeValue(app, kAXFocusedUIElementAttribute as CFString, &ref) == .success,
          let value = ref, CFGetTypeID(value) == AXUIElementGetTypeID() else { return nil }
    let el = value as! AXUIElement
    var owner: pid_t = 0
    guard AXUIElementGetPid(el, &owner) == .success, owner == pid else { return nil }
    return el
}

private func isSettable(_ el: AXUIElement, _ attribute: String) -> Bool {
    var settable: DarwinBoolean = false
    return AXUIElementIsAttributeSettable(el, attribute as CFString, &settable) == .success && settable.boolValue
}

private func isTextElement(_ el: AXUIElement) -> Bool {
    if let role = axStringAttr(el, kAXRoleAttribute), textRoles.contains(role) { return true }
    return isSettable(el, kAXSelectedTextAttribute)
}

private func readValue(_ el: AXUIElement) -> String? {
    var ref: CFTypeRef?
    guard AXUIElementCopyAttributeValue(el, kAXValueAttribute as CFString, &ref) == .success else { return nil }
    return ref as? String
}

private func readRange(_ el: AXUIElement) -> CFRange? {
    var ref: CFTypeRef?
    guard AXUIElementCopyAttributeValue(el, kAXSelectedTextRangeAttribute as CFString, &ref) == .success,
          let raw = ref, CFGetTypeID(raw) == AXValueGetTypeID() else { return nil }
    var range = CFRange()
    return AXValueGetValue(raw as! AXValue, .cfRange, &range) ? range : nil
}

private func setRange(_ el: AXUIElement, _ range: CFRange) -> Bool {
    var r = range
    guard let value = AXValueCreate(.cfRange, &r) else { return false }
    return AXUIElementSetAttributeValue(el, kAXSelectedTextRangeAttribute as CFString, value) == .success
}

private func setText(_ el: AXUIElement, _ attribute: String, _ text: String) -> Bool {
    AXUIElementSetAttributeValue(el, attribute as CFString, text as CFTypeRef) == .success
}

/// Polls the field (10 ms steps) until `accept` holds or the time is up; the value it saw, or nil.
private func waitForValue(_ el: AXUIElement, timeout: TimeInterval = 0.4, _ accept: (String) -> Bool) -> String? {
    let deadline = Date().addingTimeInterval(timeout)
    repeat {
        if let value = readValue(el), accept(value) { return value }
        usleep(10_000)
    } while Date() < deadline
    return nil
}

private func sameRange(_ a: CFRange?, _ b: CFRange) -> Bool {
    guard let a else { return false }
    return a.location == b.location && a.length == b.length
}

/// A select-all the helper confirmed, so the next typing replaces exactly that text.
struct BackgroundSelection {
    let pid: pid_t
    let element: AXUIElement
    let range: CFRange
    /// Detects an edit without keeping the field's text.
    let valueHash: Int
}

/// Cmd+A to a background app: selects the whole focused field through Accessibility and reads the
/// selection back. Nil when no text field has focus there (the key is posted as usual).
func backgroundSelectAll(pid: pid_t) -> [String: Any]? {
    state.backgroundSelection = nil
    guard let el = appFocusedElement(pid: pid), isTextElement(el) else { return nil }
    if isSecureElement(el) { return ["ok": false, "blockedSecureField": true] }
    guard let value = readValue(el) else { return ["ok": false, "error": "selection_unverified: the field's text could not be read"] }
    let range = CFRange(location: 0, length: value.utf16.count)
    guard isSettable(el, kAXSelectedTextRangeAttribute), setRange(el, range), sameRange(readRange(el), range) else {
        return ["ok": false, "error": "selection_unverified: the app did not select the field's text"]
    }
    state.backgroundSelection = BackgroundSelection(pid: pid, element: el, range: range, valueHash: value.hashValue)
    return ["ok": true, "via": "ax-select-all"]
}

/// Typing to a background app. Nil when Accessibility cannot write here (the keys are posted to the
/// process instead); otherwise the confirmed result or the reason it could not be confirmed.
func backgroundType(pid: pid_t, text: String) -> [String: Any]? {
    let selection = state.backgroundSelection
    state.backgroundSelection = nil
    let focused = appFocusedElement(pid: pid)
    if let el = focused, isSecureElement(el) { return ["ok": false, "blockedSecureField": true] }

    if let selection, selection.pid == pid {
        // Replace what the select-all selected, and check the whole result. A write that cannot be
        // confirmed is never tried again as typing: that would add the text a second time.
        guard let el = focused, CFEqual(el, selection.element), let value = readValue(el),
              value.utf16.count == selection.range.length, value.hashValue == selection.valueHash,
              sameRange(readRange(el), selection.range) else {
            return ["ok": false, "error": "stale_target: the selection changed before typing; select the text again"]
        }
        let expected = normalizeAXText(text)
        guard let attribute = [kAXSelectedTextAttribute, kAXValueAttribute].first(where: { isSettable(el, $0) }),
              setText(el, attribute, text), waitForValue(el, { normalizeAXText($0) == expected }) != nil else {
            return ["ok": false, "error": "replacement_unverified: the field's text could not be confirmed; look before typing again"]
        }
        return ["ok": true, "via": attribute == kAXSelectedTextAttribute ? "ax-insert" : "ax-value"]
    }

    guard let el = focused, isTextElement(el), !text.isEmpty else { return nil }
    let before = readValue(el) ?? ""
    if isSettable(el, kAXSelectedTextAttribute), setText(el, kAXSelectedTextAttribute, text),
       waitForValue(el, { didAXInsert(text, before: before, after: $0, requireCountIncrease: false) }) != nil {
        return ["ok": true, "via": "ax-insert"]
    }
    if isSettable(el, kAXValueAttribute), setText(el, kAXValueAttribute, appendedValue(before: before, text: text)),
       waitForValue(el, { didAXInsert(text, before: before, after: $0, requireCountIncrease: true) }) != nil {
        return ["ok": true, "via": "ax-value"]
    }
    return nil
}
