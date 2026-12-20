# Student workspace

This tracks the 50 recommendations against the local app. Sections list the implemented behavior and any remaining scope. Data stays under the signed-in user's path. No public note access or changes to security rules are required.

## Offline Notes

- Open Notes on each personal device once while connected. Tap the sync status for the number of local documents, site storage use, and a persistent storage request where supported. The browser can still evict data. Back up important notes before clearing storage.
- Drafts are scoped to the signed-in UID. Local edits are queued and replayed when the app is open and connected, including from other dashboard sections. If a newer change or deletion is detected, look under Recovered for the local version. The app cannot guarantee uploads while closed.
- Sign in again online when required. Keep shared-device tabs open until edits have synced. External files, remote links, cloud AI, account management and destructive note actions require connectivity.

## Deployment notes

- Use `npm run build` to generate `public/offline-build.js` from the production chunks after Next compiles. The service worker installs a release only after caching its anonymous HTML, JS, CSS, fonts and icons. It never caches authenticated pages, API calls or note content.

- Use a single rollout. Reload open tabs after deployment. Older apps that still issue unchecked saves cannot participate in conflict detection.
- On first connection, Notes builds a compact index for legacy pages. Each legacy page can require a read and an index write in addition to normal loading. Each new save reads the current version and writes the note and index together. Automatic history adds a write at most once every five minutes per actively edited page. Consider measuring project usage before a larger rollout.
- Backup ZIP files can contain personal material, embedded images and reference URLs. Store them privately. For classmates, use a single-page export and inspect the preview.
- Shared device mode applies to new sign-ins. It uses session authentication and in-memory Firestore. This does not wipe earlier trusted-device data, other app preferences or downloaded files. Use a fresh browser profile on a public computer.
- A timetable archive only closes the weekly schedule. Review grades and download notebooks first. Existing course records remain accessible. Avoid reusing the exact course label for a retake until term-specific gradebooks are available.

## Data and editor

| ID | Available in this version | Remaining scope or limit |
| --- | --- | --- |
| A01 | Transactions check base revisions. Stale edits become recovered pages. Tools → Compare & split can append the other version. | Manual merge. No live coediting. |
| A02 | Trash, immediate Undo, restore as copy, eight rotating automatic checkpoints and named revisions | Trash lasts until manually removed. Removing a trash copy does not purge version subcollections. |
| A03 | Page-specific sync states, retry, pending count, last sync, raw JSON rescue | Test blocked storage and exhausted quotas on Safari. |
| A04 | Offline startup on personal devices with a signed-in session. A locked session still has a scratchpad. | Open Notes online in the same installed app and wait for Offline ready. A member needs a current Firebase token and an approved cached membership to reopen offline. |
| A05 | Full notes, Questions only and Current view across Word, Markdown and print with text preview | Physical print layout varies by browser. Only collapsible answers are filtered. |
| A06 | Markdown ZIP includes PNG, JPEG and WebP data images as relative files | External images depend on their host. |
| A07 | Searchable slash picker, arrow keys, Enter, Escape and touch Insert | |
| A08 | Viewing protects title, editing controls and destructive actions | Viewing is a personal mode, not a separate permission level. |
| A09 | Find navigation, case, whole word and reveal in collapsed sections | Whole-word boundaries use English word characters. |
| A10 | Schema version, invalid document boundary, download and version rescue | Recovery depends on the integrity of the saved source. |
| A11 | Subject tap filters pages. Chevron folds independently. | |
| A12 | Blank pages stay local until edited. Desktop title focus and first-line label fallback | No automatic naming of saved pages. |
| A13 | Mobile titles, date, draft state, recent, pinned, offline, recovered, sort and Trash | Offline lists locally available documents. Pending lists unsynced drafts. Movement and deletion require a connection. |
| A14 | Compact mobile actions, More and selection actions | Advanced formatting uses the expanded toolbar. |
| A15 | Scrollable tables, stacked rows, wide view and larger task targets | Wide view remains inside the document. |
| A16 | Search text, tags and switcher snippets. Global search excludes raw JSON. | Exact paragraph jumps and all cross-library filters remain open. |
| A17 | Overview uses three recent metadata records and a server count after indexing. Library displays groups of 30. | Full library and global search still subscribe to bodies. |
| A18 | IndexedDB draft buffer plus browser storage fallback on trusted devices. Remote writes are debounced. | Rich serialization still runs on editor updates. Profile large pages before expanding limits. |
| A19 | Size warnings, compression choice, draft download and copy selection into a new page | Text split is intentionally non-destructive. No cloud media store. |
| A20 | New note, New paper & import, Copy Markdown and search icon | |
| A21 | Schedule-based output selector and lecture notes reuse existing course mappings. CSV adds term, room and teacher. | Legacy subject reconciliation and durable course-attempt IDs remain open. |
| A22 | Next class, due today, lecture capture, recent pages, quick notes and optional Wallet | No arbitrary dashboard rearrangement. |
| A23 | Five labeled phone destinations with academic tabs and Wallet in More | Desktop links are preserved. |
| A24 | Schedule or Calendar → Semester setup, sample and CSV preview | Simple comma-separated fields. No embedded commas. |
| A25 | Shared devices use session-only sign-in and in-memory Firestore. Members on shared devices must reconnect to verify membership on startup. | Previously cached membership can be revoked remotely while a personal device is offline. The server rechecks access on reconnect. |
| A26 | Focus outlines, reduced motion, live save text and larger controls | Screen reader and hardware keyboard verification remain open. |
| A27 | View → Capture, Paper, Review and saved layout preference | |
| A28 | Eight preset layouts and File → Save as template | |
| A29 | Selection to new assignment, or attach and unlink existing outputs | Backlinks target a page. Outputs retain the 48-hour alert default. |
| A30 | Manual flashcards, hidden-answer extraction, cloze, reveal, interval scheduling and source link in Study | Source links target pages. |
| A31 | Shared focus timer, start from note and takeaway prompt | Sessions are tracked by course. |
| A32 | Editable KaTeX, language-aware code, math symbols, superscripts and subscripts | Word uses equation source. Tab width is fixed. |
| A33 | Print breaks, title block, contents snapshot, captions and assignment preset | Automatic numbering, linked contents, live pagination breaks and style library remain open. |
| A34 | Editable sources, numbered citations, notes and bibliography | Manual formatting. No automatic style compliance. |
| A35 | Tags, page links and backlinks, session scroll position, compare view | No stable paragraph anchors. |
| A36 | Export scope, image and heading checks, course filename and image proportions | Submitted checkpoints are manual. No link checking. |
| A37 | Notebook ZIP with original pages and Markdown, single-copy recovery, text, simple Markdown and Word text imports | Import one page at a time. Word styling and automatic tree restoration are excluded. |
| A38 | Output stages, milestones, time filter, team and submission receipt | Stage and completion status are separate. Grade entry remains manual. |
| A39 | Rolling agenda, meeting cancellations and ICS exchange | Manila time. Import individual UTC or floating events only. Recurrence, travel time, other time zones and alternate weeks remain open. |
| A40 | Delivery while Notes is open, quiet hours and 30-minute pause | Browser must be running. No server push. |
| A41 | Course weights, date window, equal vs points, lowest quiz, official mark and preview | Fixed categories and one active date window. |
| A42 | Late ratios, excused handling, cancelled marks and dated catch-up checklists | Contact-hour policies remain open. |
| A43 | Weekly recommendations with assignment, weak course, recent note and habits | Recent note is a suggestion, not a verified unread note. |
| A44 | Hide or rename wallet cards, hide Overview card and preserve IDs | Hidden accounts still contribute to totals. |
| A45 | Local PDF reader, page bookmark and citation | Requires browser PDF support and reopening the file. |
| A46 | Canvas strokes, pen, eraser, grid, undo, caption, editable embedded sketch | No lasso. Physical Pencil testing remains open. |
| A47 | Explicit single-page export for sharing | Downloaded copies cannot be revoked. No named recipients or comments. |
| A48 | Owner-only desktop AI question suggestion with excerpt preview and manual approval | Requires enabled Seraaa and a working server key. No live AI requests during verification. |
| A49 | Archive timetable with confirmation and download, preserve prior records | No automatic notebook or gradebook rollover. |
| A50 | Run `npm test` for synthetic regressions and `npm run build` for production verification | Pilot and physical hardware checks remain open. |

## Pilot checklist

Use disposable accounts. Ask each participant for consent. Record only task time, retry count and missing work. Do not collect document content, balances, credentials or personal grades.

1. Import the example timetable and start a lecture note. Try a physical iPhone and an iPad with a hardware keyboard.
2. Type a title, press Enter, insert a task and add a diagram. Verify typing, scrolling, undo and keyboard transitions.
3. Open one lab report on a phone and laptop. Disconnect the phone, add results there, add a deadline on the laptop and reconnect. A fresh session must show both versions. Repeat after deleting the laptop copy.
4. Delete and recover a notebook page. Confirm a second account cannot see its drafts or history.
5. Create a reviewer with a collapsed answer. Compare downloads for each answer mode. Check images, page breaks and print on the target browser.
6. Turn a passage into a flashcard and an assignment. Find both, review the card and navigate back to the source.
7. Check grade rules against a hand calculation, then simulate a missed class and finish the catch-up checklist.
