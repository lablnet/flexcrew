/** Product-grounded guide to the local code index and its published measurements; shared by Astro and the static generator. */
/** @type {import('../src/components/FeatureDirectory.js').Feature} */
export const codeIndex = {
  slug: 'code-index',
  title: 'Local code index',
  category: 'Coding & creation',
  status: 'current',
  eyebrow: 'FIND CODE FAST. READ LESS OF IT.',
  headline: 'An index of your project that finds a function in under a millisecond, in the way you would say its name.',
  summary: 'FlexCrew can keep a private index of the declarations in a project, in 18 languages, so you and the agent find a function, see what a file contains and see where a name is used without reading whole files or searching the whole folder. It lives on your computer, follows your edits, and is measured against the search it replaces.',
  intro: [
    'Coding agents spend much of their time looking: which file holds this function, what is in this file, who calls this. Without help that means searching the whole project again and reading files that mostly do not matter, and every line read costs time and tokens.',
    'The code index answers those questions from a small database on your computer. It stores where each declaration is, never your code, and reads the real file when you ask for the body. We publish how it performs, including where it does not help.',
  ],
  highlights: [
    'Finds a name in under a millisecond, in any naming style',
    '18 languages, parsed with real grammars',
    'Private: a database on your computer, no code stored or sent',
    'Follows your edits; unchanged files are never re-read',
    'Where a file is imported and where a name is used',
    'Measured against the search it replaces, with the results published',
  ],
  image: {
    id: 'overview',
    title: 'The project pane with index status and symbol search',
    description: 'The Project pane of a Code chat for an 11-file project: the index is Ready, with its file, symbol and size counts and eight languages, each read in full.',
  },
  sections: [
    {
      id: 'search',
      title: 'Ask for a name the way you would say it',
      paragraphs: [
        'Search for parseConfig, parse_config, "parse config" or just "parse conf" and get the same function first. Results are ranked: the exact name first, then definitions over mentions, exported over internal, source over tests. You can narrow by kind, language or folder.',
        'On the FlexCrew repository, a name typed as separate words or in the other naming style is found 100% of the time. The search it replaces finds none of those, because it matches only the exact letters.',
      ],
      image: {
        id: 'search',
        title: 'One function found four ways',
        description: 'Searching "parse config" in the Project pane finds parseConfig, ParseConfig and parse_config in Dart, Go, Swift, TypeScript, R, Rust and Python, with the file and line of each.',
      },
    },
    {
      id: 'languages',
      title: 'Eighteen languages, read by real parsers',
      paragraphs: [
        'TypeScript and JavaScript are read with the TypeScript compiler\'s own syntax tree. Sixteen more languages use tree-sitter grammars, one per language: Python, Go, Rust, Java, C, C++, C#, PHP, Ruby, Kotlin, Scala, Lua, Haskell, Swift, Dart and R. If a build ever lacks one of them, a simpler built-in reader is used, and the pane says which parser read each language, so a simpler reading is never passed off as a full one.',
        'Accuracy is measured against sample files in every language where each declaration was marked by hand, so the answer never comes from the parser being tested: all 272 hand-marked declarations are found, and everything reported is a real declaration. The samples are a few dozen lines per language, so this shows the parsers work rather than how they do on your whole project.',
      ],
    },
    {
      id: 'private',
      title: 'On your computer, and only what is needed',
      paragraphs: [
        'The index is one SQLite file under your FlexCrew folder. It holds each declaration\'s name, kind, signature and position, the names a file uses, and what it imports. It does not hold your code: when the agent asks for a function\'s body, FlexCrew reads the current file.',
        'Indexing is switched on in Settings, can be paused per project, and is deleted with one button in the project pane. The pane shows live progress, which languages were read and how, and any file that could not be parsed.',
      ],
    },
    {
      id: 'current',
      title: 'Always about the files you have now',
      paragraphs: [
        'FlexCrew follows your edits, branch switches and the agent\'s changes. A file is read again only when its size or modification time shows it changed. With nothing changed, a refresh reads no file at all, in a project of 50,000 files as in one of 50.',
        'Reopening FlexCrew on an indexed project reads and parses nothing either, so the index is ready at once.',
      ],
    },
    {
      id: 'relations',
      title: 'Who imports this, and where it is used',
      paragraphs: [
        'The index knows which project file each import points to, in TypeScript, JavaScript, Python and the other supported languages, so "who imports this file" and "where is this function used" start from the files that matter. Results say how sure they are: a file that imports the definition is listed apart from one that merely uses the same name.',
        'These are text matches on non-comment lines, not a full understanding of types, and they are labeled that way.',
      ],
    },
    {
      id: 'benchmarks',
      title: 'Measured, with the weak spots shown',
      paragraphs: [
        'Speed. On the FlexCrew repository (2,500 files) a lookup takes 0.6 ms with the index against 614 ms with the search it replaces. In a generated project of 10,000 files it still takes about 0.3 ms; at 50,000 files, 0.8 ms.',
        'Scale. Indexing 10,000 files takes about 3 seconds and 47 MB; 50,000 files take 20 seconds and 242 MB. One edited file is updated in 3 to 67 ms depending on project size.',
        'Tokens. For the same job, an agent reads 61% fewer tokens to see what a file contains (the outline instead of the whole file), 30% fewer to find where a name is used and 43% fewer, in one call instead of two, to find a function and read all of it; the index returned a complete function for 30 of 30 targets where reading a 60-line window was complete for 25. The saving depends on the names: for a name used in one or two places a text search costs about the same, and a differently drawn set of names gave 4% for that job. We report the range instead of leaving the weak case out.',
        'Correctness. Who-imports-a-file was exact (100% precision and recall) in generated projects up to 50,000 files, checked against how the project was built, never against the index itself.',
        'Every figure comes from a benchmark in the open repository that runs in CI, and the checks that gate a release count work done and answers found, never how fast a machine is.',
      ],
    },
  ],
  workflow: [
    'Turn on code indexing in Settings, then open a Code chat in your project.',
    'Open the Project pane to watch it index and see which languages were read.',
    'Search for a function by name, in any style, from the pane or by asking the agent.',
    'Let the agent use the outline, source and references instead of reading whole files.',
    'Edit as usual; the index follows without a manual refresh.',
  ],
  notes: [
    'Part of the FlexCrew desktop app and CLI; off until you turn it on.',
    'Timings come from one developer machine; yours will differ. Token counts use the cl100k tokenizer and measure the tools\' replies, not a model\'s whole bill.',
    'If a language\'s grammar is missing from a build, the simpler built-in reader is used, can miss declarations, and is shown as Basic in the project pane.',
    'Where used results are text matches, not a type-aware analysis.',
  ],
  related: ['code', 'review-and-ship', 'parallel-chats'],
};
