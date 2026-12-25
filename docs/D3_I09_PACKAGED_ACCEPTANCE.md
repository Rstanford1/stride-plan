# D3 + I09 packaged acceptance

Use this procedure under the test runner's existing Windows security policy.
Use only the verified isolated package named
**Stride Plan D3 I09 Acceptance**, with application identifier
`com.strideplan.d3i09test` and the matching CI manifest and hashes. Keep the normal Stride Plan
installation and profile outside the test.

The acceptance operator verifies the installation, executable hash, separate
test data and credential locations, and that the test profile is fresh before
launch. All activities and files used below must be synthetic. If any identity,
path, process state or security check is uncertain, stop.

1. In the isolated app, use a planned demo run and enter a synthetic manual
   result of 4.5 miles in 42:21. Review and confirm it. Expect the completed
   result to appear once, with 4.5 miles credited once.
2. Close and reopen the test app. Expect the same completed run, mileage and
   notes. The acceptance operator captures and verifies its persisted receipt,
   revision and confirmation timestamp in the closed test profile.
3. Update the same entry's note with `synthetic correction` and save it. Close
   the app. Expect the result to remain credited once; the operator verifies
   that the revision and correction history changed while the original
   confirmation event and timestamp did not.
4. With the test app closed, the operator creates and integrity-checks a
   complete SQLite safety copy, plus copies and hashes of every associated
   synthetic source file. Keep the database and source files together. No JSON
   export alone constitutes complete recovery.
5. Reopen the test app, make a second identifiable synthetic note correction,
   and close it. The operator preserves this later state before replacing only
   the isolated test profile with the verified safety copy and associated source
   files. Never replace a database while the test app is running.
6. Reopen the isolated app. Expect the first correction, original confirmation
   time, completed run and single mileage credit to be restored; the later note
   must be absent. The operator verifies database integrity, receipt, revision,
   and original source hashes after recovery.

Record the exact revision, package and executable hashes, test environment,
each observed result, and any limitation. A synthetic manual run alone does not
prove FIT or Garmin source recovery; exercise and verify each applicable source
separately before claiming it passed. Local browser or unit tests are not a
substitute for packaged confirmation and restart.

## First Usable Windows Candidate

Use the same isolated runner and package for one integrated pass. Import the
repository's synthetic JSON 1.2 plan and activate it on a later plan day.
Check Today, Training and Weekly Review. Swap a movable workout with Rest
through the keyboard flow and verify that a fixed workout cannot move.

Confirm one manual result and one preserved FIT recording on separate planned
sessions. Correct each through its supported workflow. Compare activity
identities, original confirmation and source records, current shoe credit, and
the durable plan source. Reopen the journal before export. Confirm the verified
ZIP is written at the guarded test path, cancel the restore preview without a
write, then restore it into a clean test profile. Reopen and compare the exact
journal snapshot, plan source and synthetic FIT bytes.

Record the tested source revision, installed artifact hashes and log links
here. Keep the isolated acceptance result separate from release installation,
owner usability and visual review, independent data-integrity audit, and
permission to start a personal-use trial.

## Isolated WebView follow-up

PR #32 merged as `8786209`. Its build and install verification passed, but
the hosted WebView refused the CDP connection before any UI was exercised.
Microsoft documents that current elevated WebView2 hosts ignore external
debug flags. The Wry report reproduces the symptom on hosted Windows runners.
This explains a likely failure boundary. That runner's exact process token
and runtime were not captured in the old log.

This follow-up passes the loopback debug flag through Tauri's generated
acceptance-only window configuration. It leaves the production configuration
and Windows security settings intact. Use the debug-enabled package only
on a disposable hosted test runner. The smoke job verifies application
identity and native IPC, then exercises confirmation, shoe correction,
restart and restoration of an earlier SQLite/FIT pair after a later edit.
The FIT is synthetic and imported through the app. Garmin account behavior,
normal-profile compatibility and release acceptance remain separate.

Evidence: [Microsoft WebView2 flags](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/webview-features-flags),
[Wry issue 1782](https://github.com/tauri-apps/wry/issues/1782),
and [PR #32 smoke log](https://github.com/Rstanford1/stride-plan/actions/runs/48847624656/job/150213287145).

On the first completed follow-up run the installed renderer attached on three
launches. Confirmation, restart, shoe correction and FIT preservation reached
their assertions. The recovery harness then tried to rename a FIT file from
`C:` to `D:` and received `EXDEV`. Keep moves that preserve the prior file
on the test-profile volume. Copy verified backup bytes across volumes. See
[the hosted smoke log](https://github.com/Rstanford1/stride-plan/actions/runs/48917751424/job/150451822892).

The next run attached before WebView2 navigated away from `about:blank`.
The harness now waits for the packaged Tauri origin and DOM readiness before
checking its IPC marker. [Startup race log](https://github.com/Rstanford1/stride-plan/actions/runs/48918822827/job/150455344499).

## Verified checkpoint and reuse

[PR #35](https://github.com/Rstanford1/stride-plan/pull/35) merged as `bf628c1`.
At `d3a5618`, the [installed smoke test](https://github.com/Rstanford1/stride-plan/actions/runs/48919846070/job/150458219841)
passed all four launches, native confirmation and its persisted receipt,
correction, single mileage credit, restart, and restoration of the previous
SQLite state and exact synthetic FIT bytes. Production installation,
normal-profile compatibility, a real Garmin account, and release acceptance
remain separate.

Use the [isolated workflow](../.github/workflows/d3-i09-isolated-package.yml)
for changes whose correctness depends on the installed app, such as native
import, durable writes, upgrade or recovery. Use targeted tests and browser
checks for ordinary UI changes. Reuse the package identity, loopback guards,
fresh-profile checks and synthetic setup. The same-repository CI trigger also
covers the portable restore PR branch. Its synthetic test uses the native Save
As and Open dialogs to export, cancel a restore preview, and restore into a
fresh test profile. The prior test profile stays on its original volumes and
the probe checks the journal and original FIT bytes after reopening. A passing
run on the exact PR revision is required as evidence of this workflow.

The pinned installer from `9231624` verified both guarded native dialogs,
exact filename readback, ZIP creation, preview cancellation, restore into a
clean profile, and restart with a synthetic journal. Verify FIT bytes and the
exact release candidate separately in the full packaged workflow.
[Hosted disposable verification](https://github.com/Rstanford1/stride-plan/actions/runs/50239798061/job/154949400355).

On the installed `58184fb` candidate, two attempts reached the Training Plan
preview and then entered the application's writes-disabled recovery screen.
The second used the actual native date. An activation-only diagnostic found
SQLite `user_version = 0` with zero activation rows after the failure.
A fresh journal legitimately starts at version zero. Its direct native
activation path accepted versions 3–5 only. The change installs the existing
draft DDL through the same checked safety-copy and activation transaction.
[Same-installer portable recovery pass](https://github.com/Rstanford1/stride-plan/actions/runs/50241901802/job/154959481669) ·
[Native-date activation failure](https://github.com/Rstanford1/stride-plan/actions/runs/50243845900/job/154962594984) ·
[Activation-only SQLite evidence](https://github.com/Rstanford1/stride-plan/actions/runs/50244103426/job/154963449286).

## Independent integrity audit closure

The isolated Windows installer built from `e53b40c` passed hosted and
dedicated VirtualBox recovery acceptance. Two interrupted publications
preserved the manifest identity and FIT bytes. A third attempt restored
the snapshot and survived restart. The installed tests used normal restarts
after injected failures. Physical power loss remains untested.

[PR #78](https://github.com/Rstanford1/stride-plan/pull/78) merged `2078896`
as `f959a4d` with unchanged application code. See the
[installer hashes, VM evidence and test boundaries](ACTIVE_TASK.md#verified-audit-candidate).
Release acceptance remains on hold.
