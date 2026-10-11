/** Paired source and independently specified complete target spans for every advertised language. */
export const LANGUAGE_FIXTURES = [
  { language: 'python', file: 'sample.py', name: 'greet', target: 'def greet(name: str) -> str:\n    text = "} def fake():"\n    return text + name', suffix: '\ndef next_one():\n    return 2\n' },
  { language: 'php', file: 'sample.php', name: 'greet', prefix: '<?php\n', target: 'function greet(string $name): string {\n  return "} function fake() {}" . $name;\n}', suffix: '\nfunction next_one() { return 2; }' },
  { language: 'ruby', file: 'sample.rb', name: 'greet', target: 'def greet(name)\n  if name\n    "end def fake"\n  end\nend', suffix: '\ndef next_one\n  2\nend' },
  { language: 'swift', file: 'sample.swift', name: 'greet', target: 'func greet(_ name: String) -> String {\n  return "} func fake() {}" + name\n}', suffix: '\nfunc nextOne() -> Int { return 2 }' },
  { language: 'dart', file: 'sample.dart', name: 'greet', target: 'String greet(String name) {\n  return "} void fake() {}" + name;\n}', suffix: '\nint nextOne() => 2;' },
  { language: 'rust', file: 'sample.rs', name: 'greet', target: 'pub fn greet(name: &str) -> String {\n  let text = r#"} fn fake() {}"#;\n  format!("{}{}", text, name)\n}', suffix: '\nfn next_one() -> i32 { 2 }' },
  { language: 'c', file: 'sample.c', name: 'greet', target: 'int greet(int value) {\n  const char *text = "} int fake() {}";\n  return value + 1;\n}', suffix: '\nint next_one(void) { return 2; }' },
  { language: 'cpp', file: 'sample.cpp', name: 'greet', target: 'std::string greet(const std::string& name) {\n  auto text = R"tag(} int fake() {})tag";\n  return text + name;\n}', suffix: '\nint next_one() { return 2; }' },
  { language: 'go', file: 'sample.go', name: 'greet', prefix: 'package main\n', target: 'func greet(name string) string {\n  text := `} func fake() {}`\n  return text + name\n}', suffix: '\nfunc nextOne() int { return 2 }' },
  { language: 'haskell', file: 'sample.hs', name: 'greet', prefix: 'module Sample where\n', target: 'greet name =\n  "} fake value = 1" ++ name', suffix: '\nnextOne = 2\n' },
  { language: 'r', file: 'sample.R', name: 'greet', target: 'greet <- function(name) {\n  paste("} fake <- function() {}", name)\n}', suffix: '\nnext_one <- function() 2\n' },
  { language: 'java', file: 'Sample.java', name: 'greet', prefix: 'class Sample {\n', target: 'public String greet(String name) {\n  return "} void fake() {}" + name;\n}', suffix: '\nint nextOne() { return 2; }\n}' },
  { language: 'csharp', file: 'Sample.cs', name: 'Greet', prefix: 'class Sample {\n', target: 'public string Greet(string name) {\n  return "} void Fake() {}" + name;\n}', suffix: '\nint NextOne() { return 2; }\n}' },
  { language: 'kotlin', file: 'sample.kt', name: 'greet', target: 'fun greet(name: String): String {\n  return "} fun fake() {}" + name\n}', suffix: '\nfun nextOne(): Int = 2' },
  { language: 'scala', file: 'sample.scala', name: 'greet', target: 'def greet(name: String): String = {\n  "} def fake() {}" + name\n}', suffix: '\ndef nextOne(): Int = 2' },
  { language: 'lua', file: 'sample.lua', name: 'greet', target: 'function greet(name)\n  if name then\n    return "end function fake" .. name\n  end\nend', suffix: '\nfunction next_one()\n  return 2\nend' },
] as const;
