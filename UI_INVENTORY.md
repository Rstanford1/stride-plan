# Stride Plan UI inventory

> Historical screen inventory and verification evidence. Use [Design](DESIGN.md) for approved behavior, [Project Status](docs/PROJECT_STATUS.md) for acceptance, and the [roadmap](ROADMAP.md) for upcoming work.

Current task references in this inventory use
[docs/TASK_ID_MAPPING.md](docs/TASK_ID_MAPPING.md). Legacy task labels remain
unchanged where they are part of historical branch, pull-request, commit, test,
evidence, or acceptance records.

## F1 shared foundation update — November 17, 2026

This section records the F1 implementation over the historical inventory below. **F1 implementation: Complete for approved scope; owner visual acceptance passed; PR #21 merged. Packaged installation and existing-profile compatibility remain deferred/unverified release requirements.** Automated verification, owner visual acceptance, and packaged acceptance remain distinct.

| Component                   | F1 implementation                                                                                                               | Status                         |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Main navigation and sidebar | Today, Training, Activities, Analytics, Shoes, Settings; `Alt+1`–`Alt+6`, active text and accessibility state, collapse control | Complete for approved F1 scope |
| Training grouping           | Existing Plan and Weekly Review screens remain selectable under Training; Today opens Plan                                      | Complete for approved F1 scope |
| Theme foundation            | Semantic warm-light/dark-charcoal tokens follow system appearance, including live system changes through CSS media queries      | Complete for approved F1 scope |
| Shoes landing               | Read-only existing shoe names, recorded mileage, default and retired status; empty state                                        | Complete for approved F1 scope |
| Shared layout and controls  | Tokenized surfaces, text, borders and states; focus, responsive shell and small-window stacking                                 | Complete for approved F1 scope |

F1 does not implement the later full-screen redesigns or shoe management. Owner visual acceptance passed: navigation, keyboard/focus, sidebar, Training tabs, browser system-following light/dark, native light/dark, and native 100%/150%/200% scaling were reviewed. The owner recommends 200% scaling; narrow layouts had no confirmed F1 visual merge blocker, while existing Training-table wrapping is deferred to F3. Prior `pnpm verify` passed 307 tests and hosted frontend/Rust checks passed on `a176f95`; those are automated evidence, not packaged acceptance. The locally built NSIS installer has not been installed or smoke-tested, and existing-profile compatibility, full native storage, and Garmin Credential Manager isolation remain unverified release requirements.

## B08.1 contract and read-only draft preview (legacy record: T08.1)

**Testing**. Owner-approved JSON 1.2 contract, read-only review and narrow draft
migration are implemented locally. Frontend/adapter and SQLite SQL checks are
recorded in DESIGN.md; native compilation/execution is blocked by Windows
Application Control. Packaged acceptance and user acceptance remain pending.
Historical 1.1 preservation is covered; no active-plan changes or publication.

Statuses: **Not reviewed**, **Under discussion**, **Design approved**, **Implementation in progress**, **Testing**, **Complete**.

All entries start as **Not reviewed**. “Potential” findings are audit observations, not approved changes.

## 1. Application shell

| Component          | Purpose and current behavior               | Appearance / interaction                                     | Source and dependencies                 | Potential issues                                                                                | Status       |
| ------------------ | ------------------------------------------ | ------------------------------------------------------------ | --------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------ |
| Loading state      | Covers repository initialization.          | Centered footprints icon and “Opening your plan…” text.      | `src/App.tsx`; `AppProvider.ready`      | No error or long-load state.                                                                    | Not reviewed |
| Skip link          | Moves keyboard focus to main content.      | Hidden until focused.                                        | `index.html`, `src/styles.css`          | Verified in code, not keyboard-tested across Tauri.                                             | Not reviewed |
| Sidebar / brand    | Identifies the app and anchors navigation. | Dark fixed-height sidebar, footprint mark, product/subtitle. | `src/App.tsx`, `src/styles.css`, Lucide | Consumes substantial width; subtitle disappears when collapsed.                                 | Not reviewed |
| Main navigation    | Switches among six in-memory screens.      | Icon, text, active fill, hover-revealed shortcut. `Alt+1…6`. | `src/App.tsx`; local `screen` state     | No route/history/deep link; selection resets to Today on reload.                                | Not reviewed |
| Local-only footer  | Communicates privacy.                      | Two-line note above collapse control.                        | `src/App.tsx`                           | Correct reassurance, repeated elsewhere.                                                        | Not reviewed |
| Collapse control   | Toggles 248/68 px sidebar.                 | Icon + “Collapse”; icon-only when collapsed.                 | `src/App.tsx`; local `collapsed` state  | Collapsed state is not persisted; label remains “Collapse” only when expanded.                  | Not reviewed |
| Main content frame | Hosts selected screen.                     | Centered max-width page with generous padding.               | `src/App.tsx`, `src/styles.css`         | Horizontal scrollbar was visible in rendered audit; minimum widths conflict with scaling goals. | Not reviewed |

## 2. Today dashboard

Source: `src/screens/TodayDashboard.tsx`, shared `Metric`, `StatusBadge`, `Modal`, and `RunEntryWorkflow`.

| Component/group    | Purpose and current behavior                                                                    | Appearance / interaction                                       | Dependencies                              | Potential issues                                                                                                                                    | Status       |
| ------------------ | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| Page header        | Identifies the current day and local-save state.                                                | Eyebrow date, “Today,” local-device pill.                      | Hard-coded `TODAY` constant               | Displays Nov 6, 2026 regardless of system date.                                                                                                     | Not reviewed |
| Session hero       | Shows the scheduled session, status, target, guidance, instructions, and original prescription. | Large bordered panel with green top rule.                      | Session lookup, `StatusBadge`             | Falls back to the first runnable session if no date match, which can silently show the wrong day.                                                   | Not reviewed |
| Primary actions    | Opens run review or weekly plan.                                                                | Two buttons for runnable days; one button on rest days.        | `RunEntryForm`, Plan navigation           | “Review today’s run” and “Update details” perform the same action; rest days cannot log an unplanned run.                                           | Not reviewed |
| Week progress      | Summarizes actual/core miles and run days.                                                      | Progress bar, three metrics, seven-day strip with status dots. | `calculateWeeklyMetrics`                  | Percentage is actual/core mileage, not completion; may exceed 100 in text while bar caps at 100. Manual journal runs do not increase run-day count. | Not reviewed |
| Week strip         | Shows each day’s planned mileage/status.                                                        | Seven compact cells, current day highlight, color dot.         | Week sessions                             | Dots rely on color; cells are not interactive; order follows stored array rather than explicit date sort.                                           | Not reviewed |
| Next up            | Previews the next session.                                                                      | Small panel with icon and supporting text.                     | Hard-coded Nov 7 lookup and copy          | Entire card is static and becomes incorrect after the first week.                                                                                   | Not reviewed |
| Import queue       | Shows recently imported activity count and links to review.                                     | Small panel with text action.                                  | Hard-coded import cutoff; Activity Review | Cutoff is fixed to Nov 3, 2026; FIT decoding is absent.                                                                                             | Not reviewed |
| Reference panel    | Shows easy pace, HR, and review-time guidance.                                                  | Definition list with three rows.                               | Static copy                               | Does not use editable settings or current session type.                                                                                             | Not reviewed |
| Medical disclaimer | Frames observations as non-medical.                                                             | Small muted footer line.                                       | Static copy                               | Very small text.                                                                                                                                    | Not reviewed |

**Unplanned manual logging — Testing.** Today can open manual run entry for a
selected date, including Rest days. The saved result appears in Other
activities and opens its History record. Chromium verified the Rest-day flow,
restart, and History. Installed Windows and owner acceptance remain open.

## 3. Run result dialog

Source: `src/components/RunEntryWorkflow.tsx` and `src/components/FormControls.tsx`, opened by Today and Plan.

Approved manual-entry redesign status: **Testing**. The FIT tab shares the Data & Settings import and preservation workflow. Manual entries support optional local start time, run type, and environment in entry, confirmation review, and Activity History.

| Component/group          | Purpose and current behavior                            | Appearance / interaction                                | Dependencies                             | Potential issues                                                                                                                | Status       |
| ------------------------ | ------------------------------------------------------- | ------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| Dialog shell             | Creates or edits one session journal entry.             | Native modal with title, close icon, two-column form.   | `Modal`, selected session                | No explicit Cancel button or unsaved-change warning; heading is not explicitly wired with `aria-labelledby`.                    | Not reviewed |
| Outcome selector         | Sets completed, modified, skipped, or moved.            | Full-width select, defaults planned/moved to completed. | `validateSessionUpdate`, `reviseSession` | “Substituted” exists only inside Modified; moved outcome semantics may be confusing after a prior plan move.                    | Not reviewed |
| Modification explanation | Records what changed.                                   | Conditional full-width text field.                      | Modified status                          | Validation requires the general note, not necessarily this replacement field, despite the label implying it is the explanation. | Not reviewed |
| Objective fields         | Records distance, duration, and average HR.             | Numeric inputs in two columns.                          | Journal persistence                      | Duration lacks domain validation; zero duration is not restored because a truthy check is used; unit is always miles.           | Not reviewed |
| Subjective fields        | Records RPE, sleep, soreness, location, and note.       | Descriptive selects; conditional location; textarea.    | Journal persistence, observation rules   | No field-level help explaining RPE scope; soreness location disappears if “none.”                                               | Not reviewed |
| Error summary            | Lists validation failures.                              | Red alert panel at top.                                 | Domain validation + component checks     | No inline association between messages and fields.                                                                              | Not reviewed |
| Save review              | Saves session status/revision and journal, then closes. | Bottom-right primary action.                            | `saveSession`, `saveJournal`             | Two state updates trigger separate full-snapshot saves; no success confirmation.                                                | Not reviewed |

## 4. Weekly Plan

Source: `src/screens/PlanScreen.tsx`, `PlanEditForm`, `RunEntryForm`, `StatusBadge`.

| Component/group         | Purpose and current behavior                                                  | Appearance / interaction                             | Dependencies                   | Potential issues                                                                                                             | Status       |
| ----------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- | ------------ |
| Header / Add session    | Describes traceable plan and opens create dialog.                             | Page title plus secondary button.                    | `PlanEditForm`                 | No distinction between plan authoring and actual logging in the header.                                                      | Not reviewed |
| Week toolbar            | Selects week and shows phase/total planned mileage.                           | Week dropdown, phase badge, right-aligned total.     | Sessions                       | Always starts at week 1; no current-week jump or date range.                                                                 | Not reviewed |
| Plan table              | Displays seven sessions with guidance, miles, and status.                     | Six-column table in bordered panel.                  | Session data, `StatusBadge`    | Horizontal pressure at scaling/small widths; storage order is assumed; no empty-week state.                                  | Not reviewed |
| Log-result action       | Opens historical run-entry dialog for non-rest sessions.                      | Clipboard icon with accessible label/native tooltip. | `RunEntryForm`                 | Function is visually undiscoverable and was added but has no dedicated UI test.                                              | Not reviewed |
| Edit action             | Opens plan-edit dialog.                                                       | Pencil icon.                                         | `PlanEditForm`                 | Icon-only; plan edits and actual results sit adjacent without grouping labels.                                               | Not reviewed |
| Move action             | Opens date-only move dialog and preserves identity.                           | Arrow icon.                                          | `saveSession`, `reviseSession` | Allows moving rest days; does not update week number when date crosses a week boundary.                                      | Not reviewed |
| Revision history        | Lists changed field, old/new value, and reason.                               | Panel below table; empty state or three-column list. | Session revisions              | Raw field names/values are user-facing; timestamps are not shown; revisions can become verbose.                              | Not reviewed |
| Plan edit/create dialog | Edits date, type, title, miles, phase, guidance, instructions, flexible flag. | Two-column modal form.                               | `PlanEditForm`                 | New sessions default to Nov 2, 2026 and the selected week even if date differs; limited domain validation; no Cancel action. | Not reviewed |
| Move dialog             | Changes scheduled date without creating a skip.                               | Explanation, date field, primary button.             | `saveSession`                  | No reason entry despite revision history; no cross-week handling.                                                            | Not reviewed |

## 5. Activity Review

FIT Activity Review is in **Testing**. Confirm supports verified single
recordings and non-overlapping groups. Explicit Keep Both preserves separate
credit. Merge supports one FIT recording and a manual source with historical
shoe attribution. History can revise notes, effort and recording shoes from
a confirmed result. Installed Windows interaction and owner acceptance remain
open.

Source: `src/screens/ActivityReviewScreen.tsx`.

| Component/group          | Purpose and current behavior                                                                                                            | Appearance / interaction                                                                            | Dependencies                             | Potential issues                                                                                       | Status          |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------ | --------------- |
| Header / top summary     | Anchors review to the planned session and unchanged original prescription; summarizes totals, match evidence, issues, and confirmation. | Persistent compact summary; confirmation includes its consequence and disabled reason.              | Planned session, batch, review draft     | Current button has no handler or reviewed state; approved design is not implemented.                   | Design approved |
| Issue queue              | Surfaces only unresolved decisions and takes the user directly to the affected activity/control.                                        | Compact action-oriented region below the summary; absent when ready.                                | Review validation                        | Current proposal makes blockers easy to miss inside a permanently open inspector.                      | Design approved |
| Empty/import states      | Explains no imports, decoding progress, partial success, cancellation, typed failures, and recovery.                                    | Actionable status regions with honest preservation state.                                           | Shared FIT import service                | Current empty state points to a file picker that does not decode.                                      | Design approved |
| Imported activity rail   | Selects one source activity while retaining every file in the session bundle.                                                           | Compact rail with time, distance, duration, role, match/review status, shoe, and duplicate warning. | Import batch, source activities          | Current list lacks shoes, duplicate decisions, persisted selection, and batch context.                 | Design approved |
| Activity summary         | Shows selected source facts and current decisions at a glance; suggested decisions remain visibly provisional and reversible.           | Compact aligned summaries with **Edit details**; no permanent third column when closed.             | Decoded facts, role, shoe                | Current title and confidence are hard-coded and source/decision data are not separated.                | Design approved |
| Pace timeline            | Inspects pace, optional overlays, laps, pauses, gaps, suggestions, selections, and user boundaries.                                     | Pace-first preview for structured workouts; optional detail for simple runs.                        | Persisted samples and segments           | No time-series sample model or timeline exists; always-expanded editing would overload simple reviews. | Design approved |
| Segmentation controls    | Creates, moves, snaps, merges, removes, classifies, zooms, and undoes boundaries without altering source data.                          | Contextual boundary/range tools in the same easy/workout workspace.                                 | Segment draft and validation             | Current lap-role select cannot represent continuous-activity segmentation.                             | Design approved |
| Lap/segment table        | Provides exact values and complete keyboard/non-visual alternative synchronized with the timeline.                                      | Semantic table distinguishing source laps from user segments.                                       | Laps, samples, segments, shoes           | Current table lacks pace, timestamps, shoe assignment, synchronization, and constrained layout.        | Design approved |
| Match, role, and primary | Confirms or corrects suggested plan association, activity role, and the bundle's single primary without duplicate controls.             | Compact summary plus contextual editor with suggestion/confirmed distinction.                       | Matching and bundle domain rules         | Separate role and primary controls can contradict one another and should be one coherent decision.     | Design approved |
| Shoe assignment          | Assigns reusable shoes to activities and optional segment overrides; mileage changes only on confirmation.                              | Dropdowns show shoe names and accumulated mileage.                                                  | Shoe library and allocation rules        | Current Activity Review has no shoe controls.                                                          | Design approved |
| Bundle summary           | Reviews every attached source, role, primary, totals, shoe allocation, journal scope, and unresolved warning before confirmation.       | Final coherent session summary within the same workspace.                                           | Review validation and atomic persistence | Current green note is not an editable or confirmable bundle.                                           | Design approved |
| Reviewed/revision state  | Reopens confirmed reviews read only and creates explicit revisions without rewriting prior decisions.                                   | Reviewed status, revision action, history, and save feedback.                                       | Review revision persistence              | No reviewed state or history exists.                                                                   | Design approved |
| Draft/recovery state     | Preserves edits across activity changes, navigation, resizing, reopen, save failure, and retry.                                         | Autosave status with non-destructive recovery and double-submit prevention.                         | Draft persistence, ordered saves         | A long review would otherwise be vulnerable to silent loss or partial confirmation.                    | Design approved |

## 6. Weekly Review

Source: `src/screens/WeeklyReviewScreen.tsx`, domain metrics and observations.

| Component/group         | Purpose and current behavior                                          | Appearance / interaction               | Dependencies             | Potential issues                                                                                 | Status       |
| ----------------------- | --------------------------------------------------------------------- | -------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------ | ------------ |
| Header / week selector  | Frames non-prescriptive review and selects week.                      | Page copy with top-right dropdown.     | Week count               | Defaults to week 1 rather than current/recent week.                                              | Not reviewed |
| Metric strip            | Shows core/flexible plan, actual, completion, long run, and run days. | Six columns, collapsing to three.      | `calculateWeeklyMetrics` | Manual journal runs contribute miles but not run days; adherence can exceed 100 without context. | Not reviewed |
| Outcome strip           | Gives a compact session-status overview.                              | Color segments above table.            | Session statuses         | Color-only visualization; table provides text but strip itself has only one aggregate label.     | Not reviewed |
| Outcome table           | Lists session, planned miles, and status.                             | Compact three-column table.            | `StatusBadge`            | No actual distance, date, or direct edit/log action.                                             | Not reviewed |
| Observation empty state | Reports no triggered rules and warns about missing data.              | Green-tinted callout.                  | `buildObservations`      | Positive styling may still imply “all clear” when most data is missing.                          | Not reviewed |
| Observation details     | Expands deterministic evidence and missing-data explanation.          | `<details>` list with evidence panels. | Eight rule families      | Triggered state was code-reviewed but not rendered in this audit.                                | Not reviewed |
| Medical disclaimer      | Prevents diagnostic interpretation.                                   | Small muted footer.                    | Static copy              | Small text.                                                                                      | Not reviewed |

## 7. Trends

Source: `src/screens/TrendsScreen.tsx`, Recharts.

| Component/group           | Purpose and current behavior                          | Appearance / interaction               | Dependencies             | Potential issues                                                                                                    | Status       |
| ------------------------- | ----------------------------------------------------- | -------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------- | ------------ |
| Mileage chart             | Compares core planned and actual miles for all weeks. | Two-series bar chart, tooltip, legend. | Weekly metrics, Recharts | Empty actual series looks unfinished; no unit adaptation; chart animation can delay stable values.                  | Not reviewed |
| Mileage table alternative | Provides exact accessible values.                     | Collapsible details/table.             | Chart data               | Hidden by default; completion shows 0% for no-core weeks rather than unavailable.                                   | Not reviewed |
| RPE chart                 | Plots recorded RPE over dates.                        | Line chart with 1–10 axis.             | Journals                 | Empty dataset renders an empty graph instead of an explanatory empty state; duplicate month/day labels can collide. | Not reviewed |
| RPE table alternative     | Lists date, RPE, and HR.                              | Collapsible details/table.             | Journal data             | Dates omit year; HR units are not displayed.                                                                        | Not reviewed |

## 8. Data & Settings

I05 portable backup export is in **Testing**. Data & Settings offers a native
Save As action for the verified ZIP. Clean-profile restore, packaged Windows
interaction and owner acceptance remain open.

B04 addition (legacy T04): **Integrations → Garmin Connect — Testing**. Approved by the owner's
B04 request (legacy T04), implemented as one focused panel using existing settings/form/button
styles. Masked/show-hide key, official key link, connect/verify/replace, saved
credential and verification status, confirmed disconnect, explicit recent list,
single selection/retrieval, cancellation and safe differentiated errors. Browser
mode is explicitly unavailable. No automatic network or training mutation.
Focused rendered tests cover disconnected/connected/restart, busy/disabled,
empty/error/retry, secret clearing, selection and disconnect confirmation.
One isolated synthetic browser check exercised keyboard/focus and 680/1360 px
layouts without horizontal overflow. Packaged Windows keyboard/200% scaling and owner acceptance evidence remain pending;
this component is not Complete. See DESIGN.md for verification and limitations.

Source: `src/screens/DataScreen.tsx`, import/backup domain modules.

| Component/group           | Purpose and current behavior                                                                             | Appearance / interaction                                                                                             | Dependencies                                                            | Potential issues                                                                                                                                                                    | Status       |
| ------------------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| Privacy header            | Reinforces local-only behavior.                                                                          | Page title and privacy pill.                                                                                         | Static copy                                                             | Accurate for current architecture.                                                                                                                                                  | Not reviewed |
| Status message            | Reports import/restore/reset outcomes.                                                                   | Green inline status panel.                                                                                           | Local message state                                                     | Errors use the same positive styling; messages are not dismissible.                                                                                                                 | Not reviewed |
| Plan import card          | B07 Start, Get files, Use AI, Import, Review; separate offline downloads and explicit clipboard actions. | Keyboard tabs, two starting choices, four simultaneous AI instructions.                                              | Unchanged B01 validation, B05 draft store, scoped native artifact save. | PDF provenance guidance and packaged Windows acceptance pending; see DESIGN.md.                                                                                                     | Testing      |
| Import preview            | Valid candidate, latest failed file and persisted record remain separate; warnings stay saveable.        | Valid selection opens Review; failure stays on Import with exact details and copyable feedback.                      | Unchanged B01 validator, B05 store.                                     | 273 frontend/domain tests pass; populated browser upload not authorized; native checks blocked.                                                                                     | Testing      |
| FIT import card           | Starts the shared one-or-many-file import workflow used by Data & Settings and run entry.                | File picker followed by progress, per-source results, cancellation, preservation state, and Activity Review handoff. | Shared FIT import service                                               | Data & Settings now decodes sequentially, records partial success, supports stop-after-current-file, and reports exact duplicates. Per-source result UI and run-entry reuse remain. | In progress  |
| Backup export             | Downloads full AppData JSON.                                                                             | Icon card and button.                                                                                                | `serializeBackup`, browser download                                     | No encryption; appropriate for portable local backup but sensitivity is not stated.                                                                                                 | Not reviewed |
| Restore                   | Replaces all local data from JSON.                                                                       | Icon card and button + hidden file input.                                                                            | `inspectLegacyRestore`, `restoreBackup`                                 | B02: deep validation, preview, confirmation, verified safety copy, staged durable replacement; missing FIT blocks.                                                                  | Testing      |
| Personal reference values | Edits unit and three HR values immediately.                                                              | Four-column form in a panel.                                                                                         | Settings state                                                          | Unit selection does not change displayed values; no numeric ranges or save feedback.                                                                                                | Not reviewed |
| Reset local demo data     | Resets state to seed plan.                                                                               | Red text button below settings.                                                                                      | `window.confirm`, `resetDemo`                                           | Label says demo even when it would replace real local data; browser confirm is visually inconsistent.                                                                               | Not reviewed |

## A3 FIT state-integrity verification — November 17, 2026

**Testing, not Complete.** The FIT card now commits through a generation-bound
context operation against latest state and reports reconciled duplicates or an
invalidated import. Existing progress, cancellation, picker and layout remain.
Synthetic rendered React tests and SQLite tests are recorded in
[the A3 record](docs/A3_FIT_IMPORT_STATE_SAFETY.md). Packaged Windows keyboard,
focus, errors/cancellation and persistence acceptance remain pending. This record
updates only A3 safety behavior, not the broader FIT workflow's acceptance status.

## 9. Shared primitives

| Component     | Purpose / behavior                                                   | Source                           | Potential issues                                                                                 | Status       |
| ------------- | -------------------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------ | ------------ |
| `Metric`      | Label/value/detail stack used on Today and Weekly Review.            | `src/components/Metric.tsx`      | Semantic structure is generic `<div>` rather than a definition list.                             | Not reviewed |
| `StatusBadge` | Text + icon badge for five statuses.                                 | `src/components/StatusBadge.tsx` | Clear non-color label; status vocabulary needs product review.                                   | Not reviewed |
| `Modal`       | Native dialog, close button, Escape handling.                        | `src/components/Modal.tsx`       | No explicit title association, footer convention, or unsaved-state handling.                     | Not reviewed |
| Buttons       | Primary, secondary, text, icon, disabled variants.                   | `src/styles.css`                 | Icon actions lack a consistent visible-label strategy; destructive pattern is only a text link.  | Not reviewed |
| Inputs        | Shared text/select/number/textarea styling.                          | `src/styles.css`                 | No standardized help/error/required pattern; global outline removal depends on `:focus-visible`. | Not reviewed |
| Tables        | Shared headings/cells plus compact variants.                         | `src/styles.css`                 | No horizontal-scroll wrapper for every table and no stacked alternative.                         | Not reviewed |
| Empty states  | Dashed generic panel plus specialized activity/observation variants. | Multiple screens/CSS             | Tone and available next action vary.                                                             | Not reviewed |

## 10. Approved slice verification status

B05 JSON plan draft and draft-only recovery (legacy T05): **Testing** on
`codex/t05-persist-plan-draft`. The proposed three-table schema, ownership,
migration/safety-copy policy, recovery limits and focused Data-screen workflow
are recorded in DESIGN.md and were approved by the owner on November 14, 2026.
Implemented the focused panel, validation/preview, durable native save/reopen,
and draft recovery. Synthetic verification is recorded in DESIGN.md; packaged
Windows UI restart/recovery and owner acceptance remain pending.

B05 export acceptance correction (legacy T05): **Testing**. The owner's request approves a
native Save As dialog with the suggested recovery filename, verified file writes,
and confirmation/cancellation/errors immediately beside Export draft recovery.
Frontend filesystem permissions and the recovery format are unchanged. Focused
rendered tests cover acknowledgement timing, location, cancellation, failures and
focus; native verification and packaged-dialog acceptance are recorded in DESIGN.md
and the existing legacy T05 PR.

B01 training-plan JSON 1.1 domain contract (legacy T01): **Testing**. The approved contract and
verification record are in [schemas/training-plan/README.md](schemas/training-plan/README.md).
This is a domain-only addition with no UI integration or changed screen behavior;
owner acceptance remains pending. Four-tier workbook parity is not run.

| Component             | Implemented behavior                                                                                    | Status  |
| --------------------- | ------------------------------------------------------------------------------------------------------- | ------- |
| Today date navigation | Literal local date, previous/next, horizontal week selector, recorded and missing-data states           | Testing |
| Manual run entry      | FIT-first shell, actual-vs-plan separation, time/pace entry, RPE, soreness, sleep, shoes, notes, review | Testing |
| Shared form controls  | Consistent labels, segmented controls, fixed module geometry, auto-growing note                         | Testing |
| Persistence           | Atomic session/journal/shoe update, schema-v3 upgrade, SQLite migration                                 | Testing |

B02 loading/recovery and legacy JSON restore (legacy T02): **Testing**. Approved scope and
compatibility policy and browser/SQLite/native evidence are recorded in DESIGN.md. User acceptance is pending.

B03 native FIT source preservation (legacy T03): **Testing; native verification blocked**.
The existing FIT import UI now uses scoped Rust store/read commands through
FitSourceStore, with typed failures and byte/hash verification. No UI redesign.
Restore previews clear stale verification metadata when original bytes cannot
be verified. Focused frontend tests pass; native tests were blocked before
execution by Windows Application Control. Contract, compatibility, verification
limits and deferred work are recorded in DESIGN.md. User acceptance is pending.
