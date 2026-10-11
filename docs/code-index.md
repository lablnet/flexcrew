# Local code indexing

**Settings → Code indexing → Enable code indexing** is the global master switch. It works without opening a chat or choosing a project. It defaults to off; turning it on lets Code chats index their projects automatically.

Open a Code chat and click **Project** in the chat header to manage its index in the right-side dock. The pane shows the actual project/worktree folder, progress, file and symbol counts, a project pause switch, **Rebuild index**, and **Delete project index**. The command palette also offers “Show project settings and code index.” Project overrides and caches are separate for each canonical workspace root, so worktrees keep separate caches while sharing the global master switch.

The capabilities catalog is `services/codeIndex/catalog/languages.ts`; discovery and the Settings list share it.

## Code layout

`packages/core/src/services/codeIndex/` has one concern per folder:

| Folder | Holds |
| --- | --- |
| `catalog/` | The languages, their file extensions and which parser each uses |
| `discovery/` | Which files may be indexed (`indexPolicy.ts`) and the folder walk (`walker.ts`) |
| `parsing/` | `typescript/` (compiler syntax tree), `structural/` (tokenizer and declaration extraction), and the worker thread |
| `store/` | The SQLite cache |
| `indexing/` | `CodeIndexService`: reconciling the cache with the files, watching, freshness checks |
| `search/` | Ranking of symbols for a query (pure) |
| `benchmark/` | Report shaping for the benchmark scripts |

`types.ts` and `runtime.ts` stay at the top; `runtime.ts` is the only module that picks adapters and the one hosts import.

Parsing runs in a worker thread that is an ordinary file, `parsing/parseWorker.ts`. Every request carries an id that the worker echoes, so a late reply can never answer another file. Core finds the worker beside itself (`parseWorkerEntry`, built or run from source). The desktop app bundles core into one file, so it builds its own entry (`apps/desktop/src/main/codeIndex/codeIndexWorker.ts`) and names it at startup with `configureCodeIndexParseWorker`. Any other host that bundles core must do the same.

| Parser | Languages |
| --- | --- |
| TypeScript compiler syntax tree | TypeScript, JavaScript, TSX, JSX, MTS, CTS, MJS, CJS |
| tree-sitter grammar of the language | Python, PHP, Ruby, Rust, C, C++, Go, Haskell, Java, C#, Kotlin, Scala, Lua |
| Structural fallback (our own tokenizer) | Swift, Dart, R |

Source is parsed as data, never imported or executed. Parsing runs in a bounded worker thread. SQLite holds signatures, locations, imports and content hashes; implementations are read from the current files when requested. No Python/PHP/Ruby/etc. installation or API key is required. TypeScript and the tree-sitter engine are runtime dependencies of core and desktop, including packaged builds.

### tree-sitter languages

Each of these languages is read with its own grammar, the one its community maintains, so its real lexing and syntax rules apply (Ruby heredocs, Rust raw strings, Python indentation, Haskell names ending in a prime). A grammar is a prebuilt WebAssembly file inside the grammar's npm package, pinned to an exact version in `packages/core/package.json` (`optionalDependencies`) and by integrity in the lockfile. Nothing is compiled on install: `pnpm-workspace.yaml` turns the packages' native build scripts off, because only the `.wasm` file is used. The engine is `web-tree-sitter`.

One file per language in `services/codeIndex/parsing/treeSitter/languages/` holds its grammar and a query that says which syntax-tree nodes are declarations (functions and methods, classes, structs, interfaces and traits, enums and their members, type aliases, modules and namespaces, constants, fields and properties). Queries match top-level and member declarations only; variables inside a function body are never indexed. `extract.ts` turns the matches into symbols: names are qualified by what contains them (a Rust `impl` qualifies its functions without being a symbol itself), a decorated or templated declaration includes its decorators or `template` line, and a declaration whose extent a syntax error makes uncertain (a broken header, an unclosed body) is left out so a partial body is never returned. An error deep inside a declaration does not remove it.

When a build has no grammar file for a language (the optional package is not installed), that language is read by the structural fallback instead and its symbols carry `parser: structural`. Indexing never stops because a grammar is missing.

The desktop app bundles core into one file, so its build copies the engine and every installed grammar into `out/main/code-index-grammars/` (the `codeIndexGrammars` plugin in `electron.vite.config.ts`, about 28 MB) and its parse worker tells core to look there.

To add a language: add its grammar package (it must ship a `.wasm` that the installed `web-tree-sitter` can load), write its file in `languages/`, register it in `languages/index.ts`, set `parser: 'tree-sitter'` in the catalog, add a marked sample file and run the accuracy benchmark. Swift, Dart and R have no prebuilt grammar that the current engine loads; they need a grammar compiled with the tree-sitter command-line tool first.

### Structural fallback

Structural indexing uses a local tokenizer with balanced delimiters, indentation and keyword-block boundaries. Comments and strings are skipped, including supported raw strings, Python triple quotes, Lua long strings and Ruby/PHP heredocs. It extracts common named functions, methods, classes, structs, interfaces and enums. Results carry `parser: structural`: they are navigation hints, not a full language grammar, type checker or reference resolver. Macros, metaprogramming, operator definitions and unusual declaration forms may be omitted; use ordinary search when a declaration is missing. Ambiguous `.h` files are treated as C; `.hpp`/`.hh`/`.hxx` use C++. Haskell literate sources and embedded PHP templates are not advertised as fully parsed languages.

Turning global indexing off cancels work, closes live watchers and databases across projects, and routes symbol lookup through the existing search adapter. It does not delete caches. A project's pause switch only affects that project. **Delete project index** removes its cached metadata and pauses that project. **Rebuild index** replaces that project's cache. Remote projects continue using ordinary search. Project controls are bound to their chat: a delayed request cannot be redirected into a newly opened chat's project.

The CLI uses `FLEXCREW_CODE_INDEX_ENABLED=true` for its global gate; the desktop reads the saved preference. Benchmark commands set their own isolated global gate and never change the application's saved preference.

## Retrieval and freshness

- `symbol_search` returns concise symbol ids, signatures and locations for supported source when enabled. An empty or failed index falls back to ordinary search.
- `code_index` supports `status`, `outline`, `source` and `context`. The context action adds types mentioned in the signature, import module names and likely test paths within `max_tokens`, counted with cl100k_base. Relationships are lexical and filename hints, not compiler-resolved references. Large implementations return an explicit budget warning rather than an incomplete function.
- `text_search` and `read_file` remain available for configuration, literals, unsupported languages and wider context.

### Keeping the index current

There are two kinds of pass, and only one runs at a time.

- **A full pass** walks the project and looks at every file. It runs the first time a project is used, when an ignore file changes, when a query finds nothing (a file nobody was told about may hold the answer), when more than 200 paths changed at once (a branch switch), and as a safety net every 30 seconds of use with a live watcher (every 5 seconds without one).
- **A path pass** looks only at the paths a file system event named. Events are collected for 300 ms first, so a save that writes twice is one look. A folder that appeared is sent to a full pass; one that went takes its files with it. Events inside hidden or generated folders (`.git`, `node_modules`, `dist`, `build`) are ignored, so a git operation costs nothing. A result that a search finds out of date is also followed by a path pass, not a full one.

A file is read only when its stat cannot vouch for it. The index stores each file's size and modification time with the time its content was read. When size and time still match, and the file had been still for more than two seconds when it was read, nothing is read. (An edit in the same timestamp tick with the same size would otherwise look unchanged, so a file edited within two seconds of being read is read again and re-stamped.) An unchanged project therefore costs a walk and one stat per file. On this repository (about 2,500 source files) that went from about 6 s to about 0.65 s, and the first full index from about 8 s to about 3.7 s.

Ignore rules are compiled once per pass and every answer is remembered for the pass, so a path the walker already checked costs nothing when it is checked again.

A file the parser cannot read (a parser error, a timeout, running out of memory) is recorded in the index with no symbols and the reason, and the pass goes on. It is not read or parsed again until its content changes. A binary file is recorded the same way. A file over 1 MB, or one that cannot be read, is skipped and counted. The project pane's status carries `skipped`, `failed` and the first 50 files with their reasons (`problems`). A failure that says nothing about one file (the parser cannot start) stops the pass and shows as an error instead of being recorded against every file.

Returned symbol files are checked against current ignore policies and against the file on disk (by stat when that proves it, otherwise by content hash); source reads check their revision again. Edits, deletions and branch changes invalidate affected ids. Cached implementations are never served after their source hash changes. The parser worker is kept between passes so its start-up is paid once. Unused watchers, the parser and database connections close after a minute.

Index discovery applies workspace boundaries, private skill protection, root and nested `.gitignore` rules, default ignores and file-size limits. Symlinks are not traversed. Files over 1 MB, binary files and unreadable files are excluded. An index is a navigation aid, not proof that an absent search result has no implementation.

## Automated checks and reports

From the repository root:

```sh
pnpm --filter @flexcrew/core run test:code-index
```

This runs correctness tests, native SQLite persistence/rollback checks and paired retrieval benchmarks. No model key or model call is required. The benchmark wrapper uses Electron's Node runtime if the installed SQLite native module was built for Electron, preserving the desktop dependency instead of rebuilding it.

### Extraction accuracy

```sh
pnpm --filter @flexcrew/core run benchmark:code-index:accuracy
```

This measures how well each language's parser finds declarations. `packages/core/tests/unit/codeIndex/accuracy/corpus/` holds one realistic sample file per cataloged language. Every declaration in it is marked by hand in a trailing comment on the line of its name, so the expected answer never comes from a parser:

```rust
pub fn load() -> usize {     //@ function load
    0
}                            //@end load
pub const MAX: u32 = 3;      //@ variable MAX end
    id: Id,                  //@ variable id end optional
```

`//@`, `#@` and `--@` all work. The categories are `function`, `class`, `interface`, `enum`, `type`, `variable` and `module`. `end` means the declaration ends on the same line; `optional` means reporting it is right but leaving it out is not a miss (fields, enum members, nested helpers); `@end a b` closes the most recent open `a` and `b`; `@alt name` marks a second line the name may be reported on. A malformed mark fails the run. Marks are removed before parsing and line numbers do not change.

The report (`artifacts/code-index-benchmark/accuracy/results.md`) gives, per language:

- **Recall**: the share of marked declarations that were found.
- **Precision**: the share of reported symbols that are marked. Function-local variables are not marked, so they lower it.
- **Kind**: the share of matched symbols reported in the right category.
- **End line**: the share of matched symbols whose marked last line is right.

It also lists every missed declaration, every reported symbol that is not one, and every wrong kind or end.

`tests/unit/codeIndex/accuracy/baseline.json` holds the current rates as a floor. The unit tests (and so CI) fail when any rate of any language falls below it, or when a cataloged language has no sample file. After a real improvement, raise the floor with `--update-baseline` and commit the file. To cover more syntax, add marked code to a sample file (or another file of that language in the folder) and update the baseline.

The numbers involve no model, network, timing or SQLite, so they are identical on every machine.

### Retrieval comparison

```sh
# Fixture corpus, three repeated runs per mode by default
pnpm --filter @flexcrew/core run benchmark:code-index

# Read-only retrieval against this FlexCrew repository
pnpm --filter @flexcrew/core run benchmark:code-index --repo ../.. --repeat 3 --out ../../artifacts/code-index-benchmark/repository

# Paired retrieval checks across the additional languages
pnpm --filter @flexcrew/core run benchmark:code-index --languages --repeat 3 --out ../../artifacts/code-index-benchmark/languages

# Actual model coding runs, with hidden behavioral acceptance checks
pnpm --filter @flexcrew/core run benchmark:code-index --agent --model openai:YOUR_MODEL --repeat 3
```

The agent command requires provider credentials in the environment and incurs model usage. It operates only on fresh fixture copies, with bounded turns, a per-run budget and a timeout; it does not change the working repository. Two tasks cover JavaScript queue behavior and TypeScript billing behavior. The hidden checks live outside the agent's workspace, and its tools are limited to search, reading and editing.

Outputs are `artifacts/code-index-benchmark/results.json` and `results.md`; `--out` chooses another directory. The CI **Code index comparison** job runs TypeScript/JavaScript fixtures, multi-language fixtures and FlexCrew repository retrieval and uploads the reports, including failures. The multilingual baseline falls back from symbol search to text search where the existing regex adapter cannot identify a definition. Small files can cost more tokens with index metadata than with direct reads; negative savings stay visible in the report.

Reports include individual successes/failures, response tokens, tool counts, query latency, initial indexing time, the time of a refresh of an unchanged project, fixture update times (through a query and through one changed path), skipped and failed file counts, environment and corpus hashes. Mode order alternates across repetitions. The baseline uses actual `symbol_search` and `read_file` with a 60-line window, not entire-file or entire-repository reads. Token counts include the serialized responses from both calls.

Agent results additionally include model usage, tool traces, hidden-check results and cache counts where the provider exposes them. Missing usage is `null`, not zero. Costs are estimates, not provider bills, and provider cache isolation is not guaranteed. The small deterministic suite is a regression signal; it does not establish an end-to-end cost reduction or measure every kind of code search. CI fails on correctness failures, not on a promised savings percentage or machine-dependent timing threshold.
