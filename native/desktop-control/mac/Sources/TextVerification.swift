import Foundation

// Pure rules for confirming what a write to a text field did (checked by
// Checks/TextVerificationCheck.swift). Used by BackgroundTyping.swift.

/// Line ends and non-breaking spaces the way editors report them.
func normalizeAXText(_ s: String) -> String {
    s.replacingOccurrences(of: "\r\n", with: "\n")
        .replacingOccurrences(of: "\r", with: "\n")
        .replacingOccurrences(of: "\u{00A0}", with: " ")
}

func occurrenceCount(of needle: String, in haystack: String) -> Int {
    guard !needle.isEmpty else { return 0 }
    var count = 0
    var start = haystack.startIndex
    while let range = haystack.range(of: needle, range: start..<haystack.endIndex) {
        count += 1
        start = range.upperBound
    }
    return count
}

/// Whether `after` shows `text` inserted into `before`. With `requireCountIncrease`, text that was
/// already there must now appear once more (a whole-value write must not pass on old text).
func didAXInsert(_ text: String, before: String, after: String, requireCountIncrease: Bool) -> Bool {
    let t = normalizeAXText(text)
    guard !t.isEmpty else { return false }
    let b = normalizeAXText(before)
    let a = normalizeAXText(after)
    guard a != b, a.contains(t) else { return false }
    if requireCountIncrease && b.contains(t) {
        return occurrenceCount(of: t, in: a) > occurrenceCount(of: t, in: b)
    }
    return true
}

/// Cmd+A and nothing else.
func isSelectAllKey(_ key: String, modifiers: [String]) -> Bool {
    key.lowercased() == "a" && modifiers == ["Meta"]
}

/// The value to write when setting the whole field: an empty editor's lone newline is dropped.
func appendedValue(before: String, text: String) -> String {
    (before == "\n" || before == "\r\n") && !text.hasPrefix("\n") ? text : before + text
}

