# Bundled tree-sitter grammars

Grammars the code index uses that no npm package ships in a form the engine (`web-tree-sitter`
0.27.2) can load. Each is the grammar's own generated parser compiled to WebAssembly, unchanged.

| File | Grammar source (npm tarball) | tarball sha256 | wasm sha256 |
|---|---|---|---|
| `tree-sitter-swift.wasm` | `tree-sitter-swift@0.7.1` (alex-pinkus/tree-sitter-swift, MIT) | `abd89284f1b0f1375ba5efaa9ddf99ad4b16ac91fc7751ef10c5f013cca06f8c` | `24a6afb13db61ffd7d53dd848bbf684ec1c3aacea685a0857dcd1db673d28c7e` |
| `tree-sitter-dart.wasm` | `@sengac/tree-sitter-dart@1.1.6` (sengac/tree-sitter-dart, ISC) | `3bad817f8ba650de011142f909454b9a78c7a642c2c0a4114755bcc00eac4830` | `49824dccd3a5e4ae81a9e8414232c070584be5b9f5bbf8fccee1ffd9f12a5051` |

(R needs no file here: `@davisvaughan/tree-sitter-r` ships a loadable one.)

Why compiled: `tree-sitter-swift` ships no `.wasm`; the one in `tree-sitter-dart@1.0.0` uses the old
`dylink` section the engine rejects; `tree-sitter-wasms` was built for another engine version. The
Dart package chosen supports Dart 3 (class modifiers, enhanced enums); the older one fails to parse them.

## Rebuild

```sh
mkdir build && cd build && npm init -y
npm i tree-sitter-cli@0.27.2        # the CLI matching web-tree-sitter 0.27.2
npm pack tree-sitter-swift@0.7.1 @sengac/tree-sitter-dart@1.1.6
# check each tarball's sha256 against the table, extract it, then in its folder:
npx tree-sitter build --wasm -o tree-sitter-<language>.wasm .
```

The CLI downloads its own WASI toolchain on first use. A rebuild is not byte-identical across
CLI or toolchain versions, so `tests/unit/codeIndex/grammarFiles.test.ts` pins the sha256 of the
committed files, not of a rebuild: change both together, and run the accuracy benchmark.
