# Local code indexing

**Settings → Code indexing → Enable code indexing** is the global master switch. It works without opening a chat or choosing a project. It defaults to off; turning it on lets Code chats index their projects automatically.

Open a Code chat and choose **Project index** in the panel beside it (from the **+** at the end of its tabs, or the list an empty panel shows) to see and manage its index. The pane has two cards.

- **Code index**: a state pill (Ready, Indexing with a progress bar and "1,200 of 2,500 files", Paused, Off in Settings, Error with the message, Not available for remote projects), the project folder, when the index was last updated, the project switch, three tiles (files, symbols, size of the cache on disk), a bar per language with its file count and a **Full** or **Basic** label, the files that were skipped or could not be parsed with the reason for each (a list you open), **Rebuild index**, and **Delete index**, which asks first because it also pauses indexing for the project.
- **Find a symbol**: a box that finds functions, classes and types by name in any style (`pauseQueue`, `pause_queue` and `pause queue` are the same search), with filters for kind, language and exported-only. Pressing a result opens its file.

**Full** means the language was read completely, with the TypeScript compiler or the language's own grammar; **Basic** means the simpler built-in parser read it (only for a language whose grammar is missing in this build), and some declarations may be missing; ordinary search still finds them. The pane does not poll: the host pushes the status when it changes (a few times a second while indexing, at once when a pass ends, when a setting changes, or when the project switch is used), and the pane follows the project only while it is open. Its search runs after a short pause in typing and again when the index finishes a pass. The command palette also offers “Show project settings and code index.” Project overrides and caches are separate for each canonical workspace root, so worktrees keep separate caches while sharing the global master switch.

The capabilities catalog is `services/codeIndex/catalog/languages.ts`; discovery and the Settings list share it.

## Code layout

`packages/core/src/services/codeIndex/` has one concern per folder:

| Folder | Holds |
| --- | --- |
| `catalog/` | The languages, their file extensions and which parser each uses |
| `discovery/` | Which files may be indexed (`indexPolicy.ts`) and the folder walk (`walker.ts`) |
| `parsing/` | `typescript/` (compiler syntax tree), `treeSitter/` (16 WASM grammars + queries), `structural/` (tokenizer fallback), and the worker thread |
| `resolution/` | Per-language import resolution (`imports.ts`), path suffix index (`pathIndex.ts`), import graph (`graph.ts`), and lexical references (`references.ts`) |
| `store/` | `sqliteStore.ts` (SQLite + FTS5 trigram/word cache) and `memoryStore.ts` (in-memory fallback when native SQLite is unavailable) |
| `indexing/` | `CodeIndexService`, `IndexWatcher`, `fileAccess.ts`, `queryHelpers.ts`: reconciling the cache with files, watching, freshness checks |
| `search/` | Query terms, candidate selection, and ranking of symbols (pure) |
| `benchmark/` | Report shaping and benchmark runners (excluded from `@flexcrew/core` `dist/` builds) |

`types.ts` and `runtime.ts` stay at the top; `runtime.ts` is the only module that picks adapters and the one hosts import.

Parsing runs in a worker thread that is an ordinary file, `parsing/parseWorker.ts`. Every request carries an id that the worker echoes, so a late reply can never answer another file. Core finds the worker beside itself (`parseWorkerEntry`, built or run from source). The desktop app bundles core into one file, so it builds its own entry (`apps/desktop/src/main/codeIndex/codeIndexWorker.ts`) and names it at startup with `configureCodeIndexParseWorker`. Any other host that bundles core must do the same.

| Parser | Languages |
| --- | --- |
| TypeScript compiler syntax tree | TypeScript, JavaScript, TSX, JSX, MTS, CTS, MJS, CJS |
| tree-sitter grammar of the language | Python, PHP, Ruby, Rust, C, C++, Go, Haskell, Java, C#, Kotlin, Scala, Lua, Swift, Dart, R |
| Structural fallback (our own tokenizer) | Any of the above whose grammar file a build lacks |

Source is parsed as data, never imported or executed. Parsing runs in a bounded worker thread. SQLite holds signatures, locations, imports and content hashes; implementations are read from the current files when requested. No Python/PHP/Ruby/etc. installation or API key is required. TypeScript and the tree-sitter engine are runtime dependencies of core and desktop, including packaged builds.

### tree-sitter languages

Each of these languages is read with its own grammar, the one its community maintains, so its real lexing and syntax rules apply (Ruby heredocs, Rust raw strings, Python indentation, Haskell names ending in a prime). A grammar is a prebuilt WebAssembly file inside the grammar's npm package, pinned to an exact version in `packages/core/package.json` (`optionalDependencies`) and by integrity in the lockfile. Nothing is compiled on install: `pnpm-workspace.yaml` turns the packages' native build scripts off, because only the `.wasm` file is used. The engine is `web-tree-sitter`.

One file per language in `services/codeIndex/parsing/treeSitter/languages/` holds its grammar and a query that says which syntax-tree nodes are declarations (functions and methods, classes, structs, interfaces and traits, enums and their members, type aliases, modules and namespaces, constants, fields and properties). Queries match top-level and member declarations only; variables inside a function body are never indexed. `extract.ts` turns the matches into symbols: names are qualified by what contains them (a Rust `impl` qualifies its functions without being a symbol itself), a decorated or templated declaration includes its decorators or `template` line, and a declaration whose extent a syntax error makes uncertain (a broken header, an unclosed body) is left out so a partial body is never returned. An error deep inside a declaration does not remove it.

When a build has no grammar file for a language (the optional package is not installed), that language is read by the structural fallback instead and its symbols carry `parser: structural`. Indexing never stops because a grammar is missing.

The desktop app bundles core into one file, so its build copies the engine and every installed grammar into `out/main/code-index-grammars/` (the `codeIndexGrammars` plugin in `electron.vite.config.ts`, about 33 MB) and its parse worker tells core to look there.

To add a language: add its grammar package (it must ship a `.wasm` that the installed `web-tree-sitter` can load), write its file in `languages/`, register it in `languages/index.ts`, set `parser: 'tree-sitter'` in the catalog, add a marked sample file and run the accuracy benchmark. Swift and Dart have no npm package that ships a `.wasm` the engine loads, so their grammars are compiled from the grammars' own generated sources and committed in `packages/core/grammars/` (`GrammarSource.bundled`); `grammars/README.md` records each source version and checksum and how to rebuild, and a test fails when a file no longer matches. R uses the `.wasm` its npm package ships. Dart's grammar keeps a method's body beside its signature, so its queries end in `@extent` and the declaration runs to the end of the body.

### Structural fallback

Structural indexing uses a local tokenizer with balanced delimiters, indentation and keyword-block boundaries. Comments and strings are skipped, including supported raw strings, Python triple quotes, Lua long strings and Ruby/PHP heredocs. It extracts common named functions, methods, classes, structs, interfaces and enums. Results carry `parser: structural`: they are navigation hints, not a full language grammar, type checker or reference resolver. Macros, metaprogramming, operator definitions and unusual declaration forms may be omitted; use ordinary search when a declaration is missing. Ambiguous `.h` files are treated as C; `.hpp`/`.hh`/`.hxx` use C++. Haskell literate sources and embedded PHP templates are not advertised as fully parsed languages.

Turning global indexing off cancels work, closes live watchers and databases across projects, and routes symbol lookup through the existing search adapter. It does not delete caches. A project's pause switch only affects that project. **Delete index** removes its cached metadata and pauses that project. **Rebuild index** replaces that project's cache. Remote projects continue using ordinary search. Project controls are bound to their chat: a delayed request cannot be redirected into a newly opened chat's project.

The CLI uses `FLEXCREW_CODE_INDEX_ENABLED=true` for its global gate; the desktop reads the saved preference. Benchmark commands set their own isolated global gate and never change the application's saved preference.

## Retrieval and freshness

- `symbol_search` returns concise symbol ids, signatures and locations for supported source when enabled. An empty or failed index falls back to ordinary search.
- `code_index` supports `status`, `outline`, `definition`, `source`, `context`, `imports`, `importers` and `references`. `definition` takes a name and returns the best match with its source, and says where else the name is declared. The context action adds types mentioned in the signature, import module names and likely test paths within `max_tokens`, counted with cl100k_base. Relationships are lexical and filename hints, not compiler-resolved references. Large implementations return an explicit budget warning rather than an incomplete function.
- `text_search` and `read_file` remain available for configuration, literals, unsupported languages and wider context.

### Storage and search

SQLite holds one row per file (`files`: content hash, size, modification time, when it was read, imports, any recorded problem) and one row per symbol (`symbols`: name, qualified name, kind, a category shared by all languages, language, parser, signature, offsets, lines, whether it looks exported, how deeply it is nested). A project's symbols are never all held in memory: a search, a read of one symbol or an outline is a query, and only a small stamp per file stays in memory for refreshes.

Each symbol also has a row in a full-text index (SQLite FTS5 with the `trigram` tokenizer) over its search keys: the name and the qualified name with every separator removed and lower-cased (`pauseQueue`, `PauseQueue` and `pause_queue` all become `pausequeue`), and the path as separate words. A trigram index stores every three-letter piece of every key, so finding the symbols whose key contains a piece of a name (`essageQue`) reads the index instead of every row. A search piece shorter than three characters cannot use it and is looked for directly. If a SQLite build lacks the tokenizer, every search scans the table; results are the same, only slower.

How a search works (`search/`):

1. The query is split at spaces into terms, each reduced to lower-case letters and digits. A name written in any style is one term, so it must appear whole: `pauseQueue` and `pause_queue` find `pauseQueue`, `PauseQueue` and `pause_queue`, and do not find a symbol that merely has `pause` in its name and `queue` in its folder. Words separated by spaces may appear anywhere in the name, qualified name or path, so `queue pause` finds both. `User.name` finds the member `name` of `User`.
2. The store returns up to 1,000 candidates in which every term appears, cut by a cheap order (exact name, name prefix, shorter name). A query of several words that finds nothing is retried needing just one of them; a single name is not, because a symbol holding only part of a name is a different thing.
3. The ranker scores those candidates in one pure function (`search/ranker.ts`): the whole name (with a bonus when typed in the same case), then the start of the name, then a word of the name, then somewhere in the name, then the container, the path and the signature. Small adjustments prefer definitions over variables, exported over private, top-level over nested, source over tests and shorter names over longer ones.
4. `symbol_search` can narrow a search with `kind` (function, class, interface, enum, type, variable, module), `language`, `path_prefix` and `exported`.

"Exported" is a heuristic per language (an `export` keyword in TypeScript, `pub` in Rust, a capital letter in Go, no leading underscore in Python, no `private`/`protected`/`internal` in Java, C#, Kotlin, Scala, Swift and PHP, not `static` in C and C++). It is used to rank and to filter, never as a statement about what other code can reach. There is no typo tolerance: a misspelled name finds nothing.

Symbol ids are stable: a hash of the file, the kind and the qualified name, with nothing about position or content. Editing a function's body, or moving it, keeps its id, so an id from a search stays usable while the agent edits; `code_index` reads the symbol from the file as it is now (looking at the file again if it changed since it was indexed). Renaming or removing the declaration ends the id, and reading it then says so instead of returning another function. Declarations of one kind and name in a file (overloads) are told apart by their signature, so adding a second overload ends the id of a lone first one.

The TypeScript and JavaScript parser reports functions, methods, constructors, accessors, classes, interfaces, enums, type aliases, namespaces, class properties, and constants and properties that hold a function (as functions). A variable is reported only at the top of a file or a namespace, not inside a function, a block or a loop header, so a search for `result` does not find every local called that.

### Imports and references

`code_index` can answer three more questions, all from what the index already holds:

- `imports` (a path): what a file imports. Imports that name a file of the project are listed with that file (`kind: relative` when the path says exactly where, `inferred` when it was matched by name); the rest (libraries, the standard library, anything ambiguous) are listed as written.
- `importers` (a path): the project files that import it. For a Go package or a Java or Scala wildcard import, any file of the package counts.
- `references` (a `symbol_id`, or a plain `name`): lines that use a name, with the file, line and the line's text.

**Imports** (`resolution/imports.ts`). Each parser reports what a file imports as written (a module specifier, or the import statement's text), including `require('x')` and `import('x')` calls in TypeScript and JavaScript, `require` in Lua and `mod x;` in Rust. A resolver per language turns that into project files: TypeScript and JavaScript (`./a.js` finds `a.ts`, a folder finds its `index`, a workspace path such as `@scope/pkg/sub/file.js` is matched by its path inside the project), Python (relative imports, packages, and a name imported from a package that is a module), Go (a package is all its non-test files, matched from the end of the import path), Java, Kotlin and Scala (classes, wildcards, Scala's braces), C and C++ (beside the file first, then by the end of the path), Ruby, PHP (a namespace without its vendor and source folders), Lua, Rust (`mod` and `crate::` paths), Dart and Haskell. C#, Swift and R imports name namespaces or modules, not files, so they stay as written. A name matched against the project's files is used only when one file is clearly the one (the nearest if several share the name, nothing if two are equally near), so an inferred import can be wrong but never guesses between equals. The graph in both directions is built from the stored imports when first asked for and dropped whenever the index changes, so it cannot disagree with the files.

On this repository (about 2,500 source files): 5,999 TypeScript import edges are exact paths, 1,136 more are matched by workspace path, and 2,815 stay external (libraries and `node:` modules).

**References** (`references`). Every file's index entry includes the distinct names it uses (3 or more characters; taken from the syntax tree, so names inside strings and comments are not included, and keywords are not names), kept in an FTS5 word index with underscores and `$` as part of a word. A reference search for a symbol reads, in this order, its own file (`via: same-file`), the files that import it (`imports-definition`), and the other files that use the same name (`same-name`), up to 200 files, and lists the lines of their current source that contain the name as a whole word in the same case, skipping comment-only lines and the declaration line. It does not know scopes or types: a `same-name` result may be an unrelated symbol that shares the name, and `imports-definition` is the safer signal. At most five lines per file and 30 in all are returned unless more are asked for (up to 100), and the total is reported. The benchmark checks the files it reads against the files found by parsing every file again: on four symbols of this repository every file that uses the name is found (recall 100%), in 3 to 25 ms.

### Keeping the index current

There are two kinds of pass, and only one runs at a time.

- **A full pass** walks the project and looks at every file. It runs the first time a project is used, when an ignore file changes, when a query finds nothing (a file nobody was told about may hold the answer), when more than 200 paths changed at once (a branch switch), and as a safety net every 30 seconds of use with a live watcher (on every query when the folder cannot be watched).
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

The agent command requires provider credentials in the environment and incurs model usage. It operates only on fresh fixture copies, with bounded turns, a per-run budget and a timeout; it does not change the working repository. Three tasks need more than one file, each hidden among 60 generated filler files: find and fix a discount bug without being told where it is, rename a function across its definition and three importers, and add a parameter to a formatter and thread it through two callers. The request never names a file. The hidden check compiles the result and runs it (and, for the rename, requires that no mention of the old name remains); it lives outside the agent's workspace, and the agent's tools are limited to search, reading and editing.

The tasks themselves are tested without a model (`tests/unit/codeIndex/agentTasks.test.ts`): every task carries an `oracle`, the files a correct solution leaves, and the test requires that the project as given fails its check while the oracle's version passes, so a task that cannot be failed or cannot be solved is caught before any money is spent. Results are summarized per task and mode by `benchmark/agentReport.ts`.

Outputs are `artifacts/code-index-benchmark/results.json` and `results.md`; `--out` chooses another directory. The CI **Code index comparison** job runs TypeScript/JavaScript fixtures, multi-language fixtures and FlexCrew repository retrieval and uploads the reports, including failures. The multilingual baseline falls back from symbol search to text search where the existing regex adapter cannot identify a definition. Small files can cost more tokens with index metadata than with direct reads; negative savings stay visible in the report.

`pnpm --filter @flexcrew/core run test:code-index` also runs the store contract (`tests/unit/codeIndex/storeContract.ts`) against the real SQLite store under Electron, with the trigram index and without it. The same cases run against an in-memory store in the unit tests, and a battery of queries must give the same candidates from both, so ranking cannot depend on where the index is kept. `tests/unit/codeIndex/searchQuality.test.ts` asks for the hand-marked declarations of the accuracy corpus in five ways (exact, lower-case, as words, in another naming style, by a prefix or a middle piece) and requires the previous search to be beaten where naming style matters.

### Retrieval against the regex search

```sh
pnpm --filter @flexcrew/core run benchmark:code-index:retrieval --repo ../.. --out ../../artifacts/code-index-benchmark/retrieval
```

Asks for declarations of this repository the ways people ask, and scores the index and the regex `symbol_search` it replaced against the same answers. The answer for each query is the file a declaration lives in, taken by parsing the sources with the TypeScript compiler, never from the index. Queries: the exact name, lower-case, as words (`parse config file`), in the other naming style (`parse_config_file`), a prefix, a piece from the middle, and a one-letter swap (typo). It also asks for names that exist nowhere (false positives) and for names declared in several files (how many of their files appear in the first ten results). 300 declarations are asked for with the index and 20 with the regex search, because the regex search reads the whole project on every query (about 0.6 s here).

Measured on this repository (2,531 files): both find an exact or lower-case name at rank 1 every time; only the index finds a name given as words or in the other naming style (100% against 0%); for a prefix or a middle piece the index ranks the right file first more often (82% and 86% against 70% and 65%); a median query takes 0.6 ms against 614 ms; neither corrects a typo. The gates are in `benchmark/retrievalReport.ts` (`retrievalFailures`): exact recall@1 at least 99%, words and other style recall@10 at least 95%, prefix and middle-piece recall@10 at least 90%, absent names at most 2% false positives, and paired MRR@10 no worse than the regex search beyond a 0.02 margin (typos excepted). For partial names, the margin also allows one query's worth of MRR change, capped at 0.05, because different declarations can legitimately match the same fragment. Both searchers are scored on their first ten results. Time is reported and never gated.

### Tokens an agent reads

```sh
pnpm --filter @flexcrew/core run benchmark:code-index:tokens --repo ../.. --out ../../artifacts/code-index-benchmark/tokens
```

Three jobs an agent does constantly, each done with the index off and on, on this repository, counting cl100k_base tokens over everything the tools returned: finding a function and reading all of it (30 functions), seeing what a file contains (12 files), and finding where a name is used (15 names). The targets come from parsing the sources, and each answer is checked for completeness against them: a line from the end of the function is in the reply, every top-level name of the file is listed, every file that uses the name is named. Without the index the agent uses what it would use: regex symbol search then a 60-line read, the whole file, or a text search.

Measured here with the pinned targets: finding and reading a function returns 43% fewer tokens (53% counting only targets where both were complete) in one call instead of two, and the index's answer is complete for 30 of 30 functions where the 60-line read is complete for 25 (the baseline stops early on long functions, so a cheap baseline answer is not always a whole one); seeing what a file contains returns 61% fewer (the outline instead of the file); finding where a name is used returns 30% fewer. The last figure depends on the names: an earlier, differently drawn set of 15 names gave 4%, because for a name used in one or two places the index's answer costs about what a text search does and it wins only on names used widely. Read the figures as a range for this repository, not a promise. What the index adds besides tokens is correctness (no matches in comments, the files that import the definition first) and speed.

The first version of the function lookup used `symbol_search` and then `code_index source`, which returned five ranked matches to read one and saved 19%. `code_index definition` takes the name, reads the best match and adds only a line saying where else the name is declared (or that the match was the closest, not exact); that is the call the system prompt now tells the agent to use for a name it knows.

The targets are pinned in `packages/core/scripts/code-index-token-targets.json` (names only), so a later run asks the same questions and a change in the figures is the index's. The answers are read from the sources as they are at run time; a pinned name that no longer exists is reported, and the run fails when more than a fifth are gone (`--update-targets` chooses again). The regex baseline's own output varies a little between runs (a few tokens in thousands).

The first run of this benchmark showed the index returning 20% more tokens for "where is this used". The agent-facing output of `references` is now grouped by file and drops what is the usual case (`referencesForAgent` in `indexing/queryHelpers.ts`; the service's own result is unchanged). Gates (`tokenFailures`): the index is never less complete than the baseline, is complete for at least 90% of targets, and never returns more than 10% more tokens in total for a job. These are model-free; they do not say what an agent saves in a whole task, which needs the paid agent runs described above.

### Scale

```sh
pnpm --filter @flexcrew/core run benchmark:code-index:scale --sizes 1000,5000,10000 --out ../../artifacts/code-index-benchmark/scale
```

Builds a generated project of the given sizes (`benchmark/projectGenerator.ts`: seeded, so the same project every time; every function and class has a name no other file has; each file imports 0 to 3 earlier files of its own language and calls what it imports; about 10% is Python) and measures the index on the real SQLite store, phase by phase:

1. **Cold index**: time, files parsed and read, peak memory, the longest stretch the main thread was blocked, database size.
2. **Reopen**: a new service over the stored index, as the app starts. Nothing may be parsed or read.
3. **Queries**: p50 and p95 for each way of asking, recall@1/@10 for each, searches for absent names, and who imports a file (precision and recall against how the project was generated), and the share of the relative imports that resolved.
4. **Refresh with nothing changed** (three times): nothing may be parsed or read.
5. **One edited file** refreshed by path: exactly one parse and one read.
6. **A batch**: 5% of the files edited, 1% added, 1% deleted: parses must equal edited plus added.

The gates count work (`scaleFailures` in `benchmark/scaleReport.ts`), never time, so a slow machine cannot fail them. The answers are known from how the project was built, so the index is checked against something it did not produce. The change phases use explicit refresh calls with the watcher off, because a running watcher would apply the edits first and the counters would not say which call paid.

Measured at 1,000 / 5,000 / 10,000 files (cold index 0.6 / 1.7 / 3.2 s, database 2.5 / 23.6 / 47.3 MB, refresh with no change 69 / 340 / 692 ms and zero files read, one edited file 3 / 6 / 12 ms, query median about 0.3 ms at every size). Peak memory is the whole process, including the runtime, so it says little about the index alone. The scale run found one real cost: a search that returns nothing (a typo, an absent name) walked the whole project once more before answering, about 67 ms at 1,000 files and growing with size (about 0.7 s at 10,000). In a project of more than 1,000 files it now does so only when the last full look is older than two seconds (`CHEAP_FULL_LOOK_FILES`, `EMPTY_RESULT_RECHECK_MS`; tested in `incremental.test.ts`): the watcher and the periodic full check keep the index fresh, and the extra look only mattered for a file that appeared a moment ago and whose event had not arrived. Smaller projects keep the extra look because it is cheap. At 50,000 files (200,000 symbols) a cold index took 20 s, the database 242 MB, a refresh with nothing changed 3.5 s with no file read, one edited file 67 ms, and a query 0.8 ms at the median.

CI runs 1,000 and 5,000 files and the repository retrieval in the **Code index comparison** job. `.github/workflows/code-index-scale.yml` runs 1,000, 10,000 and 50,000 files weekly or on demand and posts the table to the run summary.

`tests/unit/codeIndex/scaleRun.test.ts` runs the same measurement on 120 files against the in-memory store inside the unit tests, so the runner and its gates are tested without Electron.

Reports include individual successes/failures, response tokens, tool counts, query latency, initial indexing time, the time of a refresh of an unchanged project, fixture update times (through a query and through one changed path), skipped and failed file counts, environment and corpus hashes. Mode order alternates across repetitions. The baseline uses actual `symbol_search` and `read_file` with a 60-line window, not entire-file or entire-repository reads. Token counts include the serialized responses from both calls.

Agent results additionally include model usage, tool traces, hidden-check results and cache counts where the provider exposes them. Missing usage is `null`, not zero. Costs are estimates, not provider bills, and provider cache isolation is not guaranteed. The small deterministic suite is a regression signal; it does not establish an end-to-end cost reduction or measure every kind of code search. CI fails on correctness failures, not on a promised savings percentage or machine-dependent timing threshold.
