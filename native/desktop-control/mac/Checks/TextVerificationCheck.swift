// Checks the pure rules of TextVerification.swift.
// Run with `pnpm --filter @flexcrew/desktop test:native-helper` on macOS.
import Foundation

var failures = 0
func check(_ ok: Bool, _ what: String) { if !ok { failures += 1; print("FAIL", what) } else { print("ok  ", what) } }

check(normalizeAXText("a\r\nb\rc\u{00A0}d") == "a\nb\nc d", "line ends and non-breaking spaces read as the editor means them")
check(occurrenceCount(of: "ab", in: "ab ab abab") == 4, "counts every occurrence")
check(occurrenceCount(of: "", in: "abc") == 0, "an empty text occurs nowhere")

check(didAXInsert("hello", before: "", after: "hello", requireCountIncrease: false), "typing into an empty field")
check(didAXInsert("hello", before: "\n", after: "hello\n", requireCountIncrease: false), "an empty editor's lone newline stays")
check(didAXInsert("a b", before: "x", after: "xa\u{00A0}b", requireCountIncrease: false), "a non-breaking space counts as a space")
check(!didAXInsert("hello", before: "hello", after: "hello", requireCountIncrease: false), "nothing changed is no insert")
check(!didAXInsert("hello", before: "hi", after: "hi there", requireCountIncrease: false), "other text is no insert")
check(!didAXInsert("hi", before: "hi", after: "hi!", requireCountIncrease: true), "old text does not pass for new when the whole value was written")
check(didAXInsert("hi", before: "hi", after: "hihi", requireCountIncrease: true), "the text once more passes")
check(!didAXInsert("", before: "a", after: "b", requireCountIncrease: false), "empty text is never confirmed")

check(isSelectAllKey("a", modifiers: ["Meta"]) && isSelectAllKey("A", modifiers: ["Meta"]), "Cmd+A is select-all")
check(!isSelectAllKey("a", modifiers: ["Meta", "Shift"]) && !isSelectAllKey("a", modifiers: []) && !isSelectAllKey("s", modifiers: ["Meta"]), "nothing else is")

check(appendedValue(before: "\n", text: "hi") == "hi", "an empty editor's newline is dropped")
check(appendedValue(before: "ab", text: "c") == "abc", "text is added at the end")
check(appendedValue(before: "\n", text: "\nhi") == "\n\nhi", "a newline the user asked for stays")

print(failures == 0 ? "ALL PASSED" : "\(failures) FAILED")
if failures > 0 { exit(1) }
