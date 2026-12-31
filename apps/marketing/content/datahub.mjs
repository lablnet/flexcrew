/** Product-grounded DataHub guide, shared by development and static page generation. */
/** @type {import('../src/components/FeatureDirectory.js').Feature} */
export const datahub = {
  slug: 'datahub', title: 'DataHub', category: 'Research & data', status: 'current',
  eyebrow: 'YOUR RESEARCH. READY TO REUSE.',
  headline: 'From a website to a dataset you can actually use.',
  summary: 'Research in a shared browser, select the fields that matter, and turn a verified extraction into a reusable template.',
  intro: [
    'DataHub brings browsing, structured extraction, reusable templates, and saved datasets into one desktop workspace. Start with a URL and the information you need. The agent inspects the page you can see, works through the site, and returns records you can review instead of leaving you with a table buried in a conversation.',
    'You can work conversationally or build a template yourself by clicking page elements. Both paths meet at the same practical checkpoint: run the extraction, inspect actual records, and explicitly save a verified template when you want to use it again. The browser stays available throughout the process so you can follow along, navigate, or take over.',
  ],
  highlights: [
    'Shared, visible browser',
    'Point-and-click field selection',
    'Multi-page pagination & collection',
    'List-to-detail extraction',
    'Post-extraction field cleaning & normalization',
    'Deterministic field quality checks',
    'Scheduled runs & quiet change alerts',
    'Visual run comparison',
    'Export changes only to Excel & CSV',
    'Verified reusable templates',
    'Persistent datasets & exports',
    'Human sign-in handoff',
  ],
  image: {id:'overview',title:'The whole research workflow, in one view',description:'Add a full desktop capture showing chat, the browser, and a dataset preview side by side.'},
  sections: [
    {id:'start-with-a-question',title:'Start with a question, not a scraper project', paragraphs:[
      'Describe the source and the fields you want: company names and websites, product prices and descriptions, or people and their roles. The agent can use web search and URL reading for research, then inspect the actual browser document before constructing an extraction. You can see the site it is working with and the tool activity as the request progresses.',
      'A structured extraction is different from an answer written in chat. The workflow executes against real page content and checks for usable records. If a selector does not work or a page does not contain the requested information, the agent has to inspect and repair the extraction or report the problem. A plausible-looking table in a message is not treated as a saved dataset.',
    ], example:'Visit this company directory and extract company name, website, and description. Open the company links if the descriptions are on separate pages.'},
    {id:'shared-browser',title:'A browser you and the agent can both see', paragraphs:[
      'The browser is embedded directly in DataHub. The agent can navigate, inspect the document, take screenshots, click, scroll, type into suitable page controls, drag, and use keyboard shortcuts. You can use the address bar, back and forward buttons, and reload controls yourself. This makes menus, navigation items, and other interactive page content part of the research workflow.',
      'Open additional browser tabs with the + button, switch between pages, or close a tab when you are finished. Each tab keeps its own page, history, interaction recording, and builder draft. Tabs within a chat share its sign-in cookies; different chats use separate browser sessions. Up to six tabs can be retained per chat while the app runs. The agent works in the selected tab, and active runs or sign-in handoffs must finish or be cancelled before you switch.',
      'Manual interaction pauses automation so you can take over deliberately. The browser and catalog can be shown together or separately, and their panels can be collapsed and resized. You do not need to lose the page simply because a response or an extraction has finished.',
    ], image:{id:'browser-tabs',title:'Browse together, with room to work',description:'Add a capture of multiple browser tabs and the resizable browser/catalog layout.'}},
    {id:'pick-your-fields',title:'Build a template by pointing at the data', paragraphs:[
      'Open the template builder from the browser toolbar and choose Pick a field. Click the company name, a website link, an image, or another piece of page content. Give the selection a useful column name and choose whether you want its text, link URL, or image URL. The field appears in a draft card with a sample value, so you can see exactly what you have selected.',
      'Selection mode intercepts the click before the page activates it. Picking a link for its URL does not unexpectedly leave the page or trigger a button. Escape cancels selection. Editable controls and sensitive input values are excluded, and selections are checked again before being added so a replaced or missing element is not silently accepted.',
      'The Fields tab keeps the draft focused on your columns. Preview & save holds the template name, record scope, extraction preview, and explicit save action. You can remove a field, clear the draft, or inspect the generated template definition. The picker currently supports ordinary elements in the main document; iframe and shadow-DOM selection are not supported.',
    ], image:{id:'field-picker',title:'A field becomes a column',description:'Add a capture showing a highlighted company name, its field label, and the field value selector.'}},
    {id:'repeat-records',title:'Extract repeated records with multi-page pagination', paragraphs:[
      'Lists, cards, and table rows often contain the same kind of information repeated across multiple pages. When building your template, enable multi-page pagination using a Next page button selector or smooth infinite scroll with configurable maximum page boundaries.',
      'Empty page detection automatically halts pagination when no new items appear, avoiding infinite navigation loops. Optional values stay associated with their original record: if a company has no website, its website cell stays empty instead of inheriting the next company’s URL.',
      'The extraction preview lets you verify row counts and data alignment across page transitions before trusting a template.',
    ]},
    {id:'linked-pages',title:'Open a record’s link and extract its details', paragraphs:[
      'A listing page may only show a name and a short link. Save that link as a Link URL field, then choose Open link & add fields on its card. DataHub opens the sample destination in the same browser. Select and label the description, address, role, or other fields on that detail page, then choose Return to source.',
      'During preview or replay, the runner captures the source records and their link destinations before leaving the list. It visits each supported link, extracts the detail fields, and joins those values to the original source record. A missing link leaves empty detail cells. A linked page that returns no usable detail data fails validation instead of producing a misleading successful save.',
      'Complete URLs and relative paths are both supported. A destination such as /project/example or ../team is resolved using the source document’s base URL, including a base tag when the page defines one. The field card shows the resolved destination before you open it. Unsupported protocols and URLs containing embedded credentials are rejected with readable feedback.',
      'The builder currently supports one link column and one detail-page level, with at most 100 linked visits per step. Successful execution restores the source page; failed or cancelled runs leave the relevant page available for inspection. This detail-following workflow requires the desktop’s native runner.',
    ], image:{id:'linked-records',title:'One record, enriched from its detail page',description:'Add a before/after capture: source company cards, a detail page, and the joined dataset columns.'}},
    {id:'verify-and-save',title:'Preview first. Save only what has been verified', paragraphs:[
      'Preview rows reopens the source and executes the current draft. It shows actual extracted rows, a row count, and the generated template definition without creating a saved template or dataset. This gives you a concrete result to review rather than asking you to approve selectors on faith.',
      'Validate & save template is a separate, explicit action. Saving executes validation again and requires usable records. Errors and empty results block the save. Asking the agent to extract information does not automatically authorize it to save a reusable template; you can request saving when the workflow is ready.',
      'Saved templates describe how to collect the data again. Running an existing template executes that definition without asking a model to reconstruct its selectors for each replay. The website can still change, require a fresh login, or return different content, so a reusable template is not a promise that a site will remain stable forever.',
    ], image:{id:'verified-preview',title:'Review the records before you keep the workflow',description:'Add the Preview & save screen with real rows, a missing optional value, and the save action.'}},
    {id:'field-quality-checks',title:'Deterministic field quality rules and run reports', paragraphs:[
      'Extraction templates can be configured with deterministic field quality checks before data is saved. Mark specific columns as required to reject null values, blank whitespace, and empty collections while preserving legitimate numeric zero and boolean false. Enable HTTP(S) URL syntax validation to flag malformed links without sending network requests, with an option to permit relative URLs resolved against the source page.',
      'Duplicate-row detection uses canonical hashing across entire records independent of object property order, catching duplicate records and identifying the first row they repeat. You can also specify minimum and maximum row-count expectations. Zero-record extractions are always treated as failures regardless of configured boundaries.',
      'Choose between a strict blocking policy (which rejects corrupted extractions and safeguards prior successful datasets) and a non-destructive warning policy (which saves all rows while highlighting issues). Every run stores a structured quality report, visible in the desktop records inspector with full counts and jump-to-row pagination.',
    ]},
    {id:'field-cleaning-transformers',title:'Post-extraction field cleaning and normalization', paragraphs:[
      'Scraped web text is notoriously messy: prices formatted like “$ 1,299.00 / mo”, phone numbers with irregular punctuation, or complex IDs embedded within paragraphs. DataHub includes deterministic field transformers configured directly in your template settings.',
      'Normalize numbers into clean floats and integers with parse_number (handling currency symbols, commas, units, and European comma-decimals). Clean strings with strip_whitespace, lowercase, uppercase, and text replacement. Extract SKUs or identifiers with regex_extract, or set default fallback values for missing records.',
      'Transformers are applied immediately after extraction before quality rules and storage. Records land in your SQLite dataset cleanly typed, and the interactive template inspector includes a live testing playground to preview your pipeline on sample values before saving.',
    ]},
    {id:'record-setup',title:'Keep the clicks that make the content reachable', paragraphs:[
      'Some pages require opening a menu, revealing a section, or moving through navigation before their records appear. Interaction recording captures supported navigation and page actions as reusable setup. You can include recorded navigation/setup when building the extraction, so the next run has the steps needed to reach the content.',
      'Recording excludes sensitive input fields and human authentication handoffs. Inspecting a sample detail link in the builder is kept separate from source-page setup, so the editor’s own browsing does not become an accidental fixed navigation in your saved workflow. Screenshot-coordinate gestures are useful for interacting with a page, while reusable templates rely on document-based steps.',
    ]},
    {id:'sign-in-handoff',title:'Sign in yourself, then let the workflow continue', paragraphs:[
      'When the browser detects a visible login, two-factor, or CAPTCHA challenge, the current operation waits for you. Complete the sign-in or challenge directly in the shared browser, then choose Continue. DataHub checks that the gate has disappeared before resuming the suspended workflow.',
      'Credentials are not requested in the conversation, and sign-in actions are excluded from recordings. The agent does not solve CAPTCHA on your behalf. Time spent in the handoff is excluded from the normal execution budget, with a separate handoff timeout to prevent an abandoned operation from waiting indefinitely. Custom access gates may need manual recognition and takeover.',
    ], image:{id:'login-handoff',title:'A clear handoff when a site needs you',description:'Add the sign-in-needed banner above a safe demo login page. Do not include real credentials.'}},
    {id:'runs-and-recovery',title:'Know what a run is doing—and stop it when you need to', paragraphs:[
      'Execution feedback includes the current activity, step and page progress, extracted row counts, elapsed time, and the remaining budget where available. Cancel run interrupts execution. Navigation readiness checks avoid treating every slow image or background resource as a reason to block a usable document.',
      'Failed, cancelled, and timed-out runs retain previous successful dataset records. Retry starts a fresh execution rather than silently replaying unknown clicks after a failure. Safe document reads can recover from certain same-page replacements, while a changed page or selector can require fresh inspection. Errors are shown as errors; an empty extraction is not presented as a completed save.',
    ]},
    {id:'dataset-library',title:'Keep the records, not just the conversation', paragraphs:[
      'Templates, datasets, extracted records, and run history are stored persistently in the local DataHub catalog. Open records from a dataset card to inspect the data and available run history. Re-running a saved template creates a new extraction run, making it possible to return to the output instead of relying on a chat message as your only copy.',
      'Export persisted datasets as Excel, CSV, TSV, or JSON. The desktop catalog offers direct Excel and CSV actions, while the extraction tools support the additional formats. Exports use saved records rather than trying to insert a manually written table from the conversation. Dataset comparison tools can identify added, removed, and changed records between runs.',
      'Deletion is explicit and confirmed in the desktop UI. Removing a template keeps its already extracted datasets. Removing a dataset deletes that dataset’s records and run history. These are separate resources because a useful result should not disappear simply because you no longer need its extraction recipe.',
    ], image:{id:'datasets-exports',title:'A dataset you can inspect and take with you',description:'Add the records inspector and export actions, with non-sensitive example company data.'}},
    {id:'visual-run-comparison',title:'Compare any two runs and see what changed', paragraphs:[
      'Open Compare runs from any dataset to inspect differences between any two completed executions. Choose a unique identity field (such as an item ID, URL, or name) to track records across runs. DataHub computes added, removed, and updated records with clear inline diffs highlighting exactly which field values changed.',
      'Comparisons execute in a dedicated background worker thread with disk-backed SQLite caching. Large datasets can be compared without blocking the desktop application or freezing the interface, and computed comparisons are indexed for instant pagination and reuse across app restarts.',
    ]},
    {id:'export-changes-only',title:'Export changes only directly to Excel, CSV, or JSON', paragraphs:[
      'Comparing multi-thousand-row datasets no longer requires exporting full spreadsheets and manually diffing them in Excel. DataHub allows you to export only the observed differences between any two completed snapshots.',
      'Generate multi-sheet Excel (.xlsx) workbooks organized into dedicated Summary & Insights, Added Records, Removed Records, and Changed Records sheets—complete with item keys and exact before-and-after values for every modified field.',
      'Export category-filtered CSVs for instant piping into other systems, or full JSON diff payloads. Runs stay fast, file sizes stay minimal, and changes are immediately actionable.',
    ]},
    {id:'scheduled-runs',title:'Scheduled extraction and quiet change alerts', paragraphs:[
      'Put saved templates on a recurring schedule with timezone-aware daily or weekly executions. Scheduled runs execute through an isolated background browser monitor, establishing a baseline and checking for changes over time without manual intervention.',
      'Scheduled extraction stays quiet when data has not changed: native desktop notifications fire only when record additions, removals, or updates are detected, or when a quality warning or human sign-in handoff requires attention. An active queue prevents duplicate or overlapping executions.',
    ]},
    {id:'template-maintenance',title:'Repair templates with a reviewable history', paragraphs:[
      'When a saved template needs a repair, a verified replacement is staged as a proposal. You can inspect the current and proposed definitions alongside actual sample records before deciding whether to approve replacement or reject the repair. An agent does not silently overwrite the active template simply because it found a different selector.',
      'Approved definitions remain in version history, and runs retain the version they used. Concurrent review decisions are checked against the expected revision so an older proposal does not overwrite a newer approval. History begins with the first available saved definition; edits made before version tracking existed cannot be reconstructed.',
    ]},
    {id:'boundaries-and-proxies',title:'A focused data agent with clear boundaries', paragraphs:[
      'DataHub has a dedicated tool allowlist for its research and extraction work. It does not receive the coding agent’s general Git, shell, project filesystem, delegation, or injected plugin-tool access. Remote browser pages are isolated from Node.js, the application preload, and application IPC. Page content is treated as source material rather than instructions for the agent.',
      'Environment-based proxy configuration is available for the embedded browser, including proxy authentication and bypass rules supported by the configured transport. Configure the environment and restart the desktop app to apply it. Proxy setup is not currently a settings-page workflow, and a proxy does not remove a website’s authentication requirements or guarantee access.',
    ]},
  ],
  workflow: [
    'Open the source URL and describe the records you need.',
    'Inspect the live page or pick and label your own fields with multi-page pagination.',
    'Configure field cleaning transformers and deterministic quality rules.',
    'Preview actual rows and verify normalized values and row alignment.',
    'Explicitly save the verified template, then run it or schedule it.',
    'Inspect datasets, compare runs visually, export changes or full datasets to Excel/CSV/JSON, and review repairs when the source changes.',
  ],
  notes: ['DataHub is part of the desktop app, which you build from source for now. Ready-made installers are not out yet.', 'Website structure, access controls, dynamic content, and supported template steps affect extraction reliability.', 'Browser tabs are retained while the app runs; the dataset catalog and saved templates persist across sessions.'],
  related: ['models','schedules','permissions','sessions'],
};
