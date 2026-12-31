# DataHub

DataHub turns websites into structured datasets: build a template by clicking on a page or by asking the agent, run it, schedule it, and compare the results.

## Point-and-click templates

Open a URL in DataHub, then choose the pointer icon (**Build template by selecting elements**).
The compact editor has **Fields** and **Preview & save** tabs. Choose **Pick a field**, click page
content, label it, and choose text, link URL, or image URL. Picking never activates links or buttons.
Escape cancels selection. Editable inputs and embedded frames are excluded.

For repeated cards or table rows, select fields from the same record group and choose **All similar
records** in the preview tab. Optional fields remain empty on their own rows. **Preview rows** reopens
the source URL and displays actual results without saving. Review the results and generated JSON,
then choose **Validate & save template**. Saving reruns extraction and rejects errors or empty results.
Use **Run template** on the saved template to persist a dataset.

For list-to-detail extraction, select a link as **Link URL**, then choose **Open link & add fields**
on its field card. The same Electron browser opens that sample page. Select and label its fields,
then choose **Return to source** and preview. Each source record is captured before navigation;
its linked page's fields are joined to that same record. Missing links leave empty detail cells.
A linked page with no usable detail data fails validation. The source page is restored after success;
failed/cancelled runs leave the relevant page available for inspection. The builder currently supports
one link column and one detail-page level, bounded to 100 linked visits per step. Its generated `follow`
step is a **DataHub desktop-native extension**, not an action supported by the external StepWright runtime.

If the source needs menus or other setup, record those interactions first and enable **Include recorded
navigation/setup**. Draft selections belong to their browser chat and are never saved implicitly.
Selection supports ordinary main-document DOM elements; iframe/shadow DOM content is excluded.
Website changes can require selecting fields again.

## Browser tabs and links

Use **+ (New browser tab)** in the DataHub browser strip to open a blank tab. Enter a full URL or
hostname, then use the tabs to switch pages or the tab's **×** to close it. Up to six tabs are retained
per chat while the app runs. Tabs share that chat's login cookies but retain their own page, history,
recording, and builder draft. Agent tools and template runs use the currently selected tab. Finish or
cancel an active run/sign-in before changing tabs. Closing the browser closes all of its chat's tabs.

Link extraction accepts complete HTTP(S) URLs, `/root/paths`, `relative/paths`, `../parent` paths,
query strings, and protocol-relative links. Relative hrefs use their source document's base URL,
including `<base href>`. Field cards show the resolved destination before opening it. The address
bar also accepts relative paths after a website is open; a blank tab requests a website URL first.
Unsupported protocols and credential-bearing URLs are rejected with readable feedback.

The desktop Vite build resolves workspace core source files so development reloads include changed
IPC schemas. If the renderer was hot-reloaded while an older Electron backend remained running,
restart Electron to load the matching backend. The UI reports this mismatch without a raw schema dump.

## Sign-in handoffs, runs and template repairs

When a visible sign-in, two-factor, or human-verification gate is detected, DataHub waits and asks you
to finish it directly in the shared browser. Choose **Continue** after signing in. The browser checks that
the gate disappeared before resuming the same workflow. Credentials and handoff interactions are excluded
from recordings; the agent does not solve CAPTCHA. Detection uses visible form/challenge evidence and may
not recognize a site's custom access gate.

The browser shows step/page progress, extracted row counts, elapsed time, and the remaining run budget.
**Cancel run** stops execution; failed/cancelled/timed-out runs preserve previous successful records.
Exports use the latest successful run. **Retry run** starts a fresh execution; **Propose repair with agent**
validates a repair proposal. Document replacement retries are limited to safe reads on the same URL;
a changed URL requires fresh inspection. Clicks and submissions are never automatically replayed.

`FLEXCREW_DATAHUB_RUN_TIMEOUT_MS` controls the browser execution budget (default `180000`). Human handoff
pauses that budget and has its own `FLEXCREW_DATAHUB_HANDOFF_TIMEOUT_MS` limit (default `600000`).
Set these in `.env` and restart the app. Allowed values are integers from `100` to `3600000` milliseconds.

Saving a new template still requires successful extraction. Repairing an existing template now stages a
verified proposal instead of replacing the active definition. Open **View template JSON / history** (or
**Review repairs**) to compare current/proposed definitions and sample records, then **Approve replacement**
or **Reject repair**. Approvals are transactional and reject stale competing repairs. Approved definitions
remain available in the version selector, and runs retain the version they used. Existing templates are
imported as their first available version; edits made before version history existed cannot be reconstructed.

## Scheduled runs and change alerts

Open **Templates → Schedule runs** on a saved template. Choose **Daily**, **Weekdays**, or **Weekly**,
a local time, an IANA timezone (for example `Asia/Karachi`), and a **Unique record identity** column.
Use a stable URL or ID that is present and unique on every record. Save the schedule to enable it;
**Edit schedule** lets you disable it, run it now, cancel queued/running work, or remove it with confirmation.
Removing a schedule keeps its template and extracted datasets. DataHub definitions also appear on the
main **Scheduled** page, labelled **DataHub · Template**. Both entry points open the same editor and
manage the same stored definition and job; editing there preserves the original browser login session.
Run and monitor controls work independently of the active chat. **Open monitor** can open an idle window
before the first run, and does not start extraction; choose **Run now** to execute the template.
The button is labelled **Open browser monitor**. Idle windows offer Run now; sign-in and cancellation
controls appear only while relevant. Completed runs show record count, duration, change counts, and
**View results** for the exact saved run (up to 100 records in the monitor preview). Failed runs show
a clear error and **Retry**. Manual runs keep their window visible. Successful automatic runs hide
their monitor unless you explicitly opened it during the run; errors and sign-in requests keep it open.

Schedules run locally while the desktop process is open, without an LLM turn. They do not wake a sleeping
computer or catch up missed runs after shutdown. The selected timezone controls daylight-saving changes;
a repeated wall-clock minute is deduplicated. Definitions, last outcomes, comparison baselines, and alerts
persist in the DataHub SQLite catalog. Interrupted runs are reported on the next startup.

The latest successful extraction becomes the initial baseline when available. Otherwise, the first
successful scheduled run establishes it quietly. Later runs compare added, removed, and updated records,
ignoring row order and nested object property order. Missing/duplicate identities and empty extractions
fail clearly; failed or cancelled runs preserve the previous comparison baseline. Successful runs reuse
the template's dataset and retain run history, so its records can be viewed and exported normally.

Each schedule uses a dedicated native browser monitor, without navigating your interactive tab. It reuses
the source chat's login session within the current app process; **Use this chat's browser login session**
explicitly rebinds it when editing from another chat. Login cookies are not persisted across app restarts.
When a supported login/CAPTCHA gate is detected, an attention alert asks you to open the monitor, finish
signing in yourself, then choose **Continue after sign-in**. An unsuccessful continuation keeps the controls
available. Closing the monitor or cancelling a run stops its extraction. Run and handoff timeout settings
also apply to scheduled work. At most four completed monitors are retained.

**Alerts** in the DataHub header shows the durable inbox, including events missed by system notifications.
Data changes produce counts and **View changes** shows retained before/after records (up to 100 per change
type). Unchanged runs and baseline creation send no notification. Errors and required human sign-in also
notify; repeated identical failures remain quiet until a successful run resets them. OS delivery depends
on system notification permissions; alerts remain available inside the app regardless. Deleting a dataset
disables its schedule and clears its baseline; deleting a template removes its associated schedule/alerts.

## Compare saved runs

Open a dataset's **Open records** view and choose **Compare runs**. Select any two completed runs
from that dataset and choose a stable, unique identity field. Before and After define the direction
of additions/removals; changing an identity value counts as a removal and an addition. Missing or
duplicate identities produce a visible error. Failed and in-progress runs cannot be compared.

The view shows total counts for added, removed, and changed records. Changed records show their
fields side by side with differences highlighted, including fields introduced or removed between runs.
Comparisons use all saved records, ignoring row order and nested object key order, with 50 changes
per page. Switch back to **Records** to inspect the original run. Comparison does not modify data.

Comparison performance: the desktop computes new comparisons in a dedicated worker thread. Records
are read in batches into a disk-backed identity index; full source runs are not sent to the renderer
or held in JavaScript maps. A completed comparison persists in SQLite, keyed by dataset, run pair,
identity field, direction, and algorithm version. Category switches and paging read indexed cached
differences rather than recomputing them, including after app restart.

The comparison view shows progress and **Cancel comparison**; changing selections or closing the view
also cancels its unfinished request. Cancellation and failures never publish a partial ready comparison.
Source changes invalidate cached pairs, and source dataset/run deletion removes dependent cached data.
Expired results are recomputed after 30 days; new computations prune expired entries and retain at most
100 comparisons. Comparisons run one at a time with a five-minute deadline and a bounded queue.

## Browser proxy

Set `FLEXCREW_DATAHUB_PROXY_URL` in `.env` and restart the desktop app:

```dotenv
FLEXCREW_DATAHUB_PROXY_URL=http://proxy.example.com:8080
# Optional authentication for HTTP/HTTPS proxies:
FLEXCREW_DATAHUB_PROXY_USERNAME=your-user
FLEXCREW_DATAHUB_PROXY_PASSWORD=your-password
# Optional semicolon-separated Chromium bypass rules:
FLEXCREW_DATAHUB_PROXY_BYPASS=localhost;127.0.0.1;*.internal.example
```

HTTP, HTTPS, and unauthenticated SOCKS5 (`socks5://host:1080`) proxies are supported.
URL-encoded credentials in HTTP/HTTPS proxy URLs are also accepted; separate credential variables take precedence.
Chromium does not support SOCKS5 authentication, so these configurations are rejected.
Credentials are supplied only to the configured proxy's authentication challenge, never website HTTP login prompts.
An unreachable configured proxy causes navigation to fail; no direct fallback is added. Explicit bypass rules and
Chromium's default localhost bypass still apply. Leaving the variables unset preserves the browser's normal system settings.

This configuration applies to DataHub's embedded browser, including validation, saved template runs, navigation,
and page resources. It does not configure model API calls, `web_search`, `read_url`, or an external StepWright CLI runtime.
