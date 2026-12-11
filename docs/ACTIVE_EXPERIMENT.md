# Active experiment — AI-native reset

This record preserves the reset experiment and its evidence. Use
[Active work and resumption](ACTIVE_TASK.md) to find the current task. The
reset checkout was `experiment/ai-native-reset`.

## Objective and boundaries

Prove a resumable browser development loop on one genuine manual-logging
defect. Confirm a synthetic run, retry without duplicate credit, reassign
its shoe and reload. Use the Run-entry workflow in [DESIGN](../DESIGN.md),
the [architecture map](ARCHITECTURE_MAP.md), and the [browser isolation
procedure](I13_BROWSER_QA.md). The local preservation supplement
`START-HERE.md` points to the later frontend handoff and F2 v1.1 excerpt.

Use synthetic data. Existing worktrees, PRs #27/#32, the normal installed
profile and the archive are outside the experiment's mutation scope.
Later owner approval governs earlier prototypes. Keep source prescription
and actual outcome distinct. This is a bounded experiment.

## Verified checkpoint

- Baseline `2c5ef17` came from GitHub main. The archived and restored
  manifests match. Off-device protection remains unverified.
- The offline VirtualBox guest had no usable desktop in the inspected
  screenshot. Saved its state with Secure Boot on and networking disabled.
  No installed application or native automation was verified.
- Baseline `pnpm test:e2e` passed 16 Chromium tests. A deferred browser
  repository save reproduced early success: the modal called its completion
  callback before the write finished. The confirmation command now returns
  the promise for its own snapshot through the serialized repository.
  The form waits and disables repeat confirmation while the write is pending.
- Targeted tests cover a deferred save and rejection. The browser workflow
  exercises explicit shoe selection, re-confirmation, reassignment and
  reload. The complete browser suite passed all 17 scenarios, including this one. The first two browser
  attempts reached the application and failed on navigation labels with
  shortcut suffixes. The existing navigation test established the selector
  pattern. This is already evident in the test.
- Run `pnpm verify` for the complete frontend gate and `pnpm test:e2e`
  for browser interaction. The full gate passed 401 Vitest tests, type checking,
  formatting and the production build. The new scenario alone is
  `pnpm test:e2e -g "double-crediting shoes"`.

- A new shell located the active worktree, checked the clean revision and
  read the test evidence and next action without a handoff. This was a
  mechanical resumption check rather than a fresh-agent trial.
- The host native test probe stopped before a Stride Plan executable ran.
  See [the Windows native probe](I13_BROWSER_QA.md#windows-native-probe-during-the-reset).

## Native follow-up

Use an environment approved to execute native build artifacts. Check whether
a direct native development build can use a test-only
credential target and guard its actual application, SQLite and FIT paths
before opening them. Consult the archived original I13 and D3 diagnostics.
The host command environment and Chromium work. Neither the browser reload
nor a successful native build certifies native restart or installed recovery.

The browser result shows that a bounded correction is feasible with
simplified continuation. Keep a clean foundation in play. If the next
comparison is useful, use one equivalent synthetic workflow with the same
expected result and compare native debugging, data authority and restart
evidence, rather than adding a second full application.

## Stage 5 comparison checkpoint

The existing browser result above remained the baseline. No baseline checks
were rerun. The next turn located this clean worktree and its checkpoint
without an owner handoff. A fresh-agent resumption remains pending.

- Windows CI at main `2c5ef17` passed its native Rust tests
  ([run](https://github.com/Rstanford1/stride-plan/actions/runs/45514891630)).
  PR #32 passed its Rust checks and isolated package build at `b7ee6c6`.
  Its packaged UI probe failed with CDP connection refusal. These are
  historical checks for those revisions. The host's Rust 4551 boundary
  above remains unchanged.
- A small clean TypeScript SQLite module passed explicit shoe validation,
  transactional constraint rollback, replay after reassignment, conflicting
  token and stale revision rejection, single credit, and reopen in a
  separate Node process. It used real synthetic SQLite storage.
- The official portable Electron 45.7.0 Windows x64 ZIP matched the release
  SHA-256 checksum. Its executable launched on this host with security
  settings intact. Playwright exercised a sandboxed window, a two-method
  preload, transaction-backed confirmation, retry, reassignment and close
  and reopen. The original status locator was ambiguous because HTML output
  has an implicit status role. The scoped locator passed. No installer,
  production profile, Garmin connection, historical migration or full
  recovery was exercised.
- Reproduce the comparison from the desktop chat's workspace
  `Documents/Codex/2026-12-10/files-pasted-by-the-user-stride/work/stage5`.
  Run `node node-probe.mjs`. For the GUI, run `node electron-probe.cjs`
  with the active reset worktree's `package.json` and the extracted
  `electron-runtime/electron.exe` as the first and second arguments.
  `electron-verification.txt` records the passing run. Runtime files and
  synthetic profiles stay outside Git.

**Foundation approved by owner on 2026-12-10:** retain React/TypeScript/Tauri
and the existing SQLite foundation through simplified continuation. Keep
the browser feedback loop and existing Windows CI. Consolidate a write
boundary only when a product slice demonstrates the need. Electron is a
working local-native alternative if packaged verification becomes a
recurring blocker. Clean Tauri adds a port without addressing the observed
host policy or the existing automation boundary. No rebuild, merge or
production migration has been authorized by this checkpoint.

## Stage 7 checkpoint

The active worktree carries the reviewed baseline, the browser workflow,
and the synthetic SQLite regressions. The [roadmap](../ROADMAP.md) sets
the next user-facing outcomes. Retain Stage 5 prototypes in the original
scratch directory with their evidence manifest. They are comparison evidence.

- The new version-4 integration exercises the real AppProvider save and the
  shipped SqliteRepository statements against a disk SQLite database, through
  a Node driver adapter. Confirm, retry, correction and reopen passed.
- The new version-5 Rust test runs the shipped active-store transaction against
  a fresh synthetic database. It covers stale write rejection, replay, shoe
  correction, reopen and unchanged coach source bytes. Run on Windows CI.
- Installed Tauri renderer-to-IPC verification remains open. Prior host 4551
  and package CDP diagnostics describe separate boundaries.

Review the foundation change against main first. PR #32 remains an
independent draft and overlaps this branch in RunEntryWorkflow, AppProvider,
and the active store. Reconcile its logical activity path and the awaited
save contract against the accepted foundation before combining changes.
PR #27 remains paused.

The foundation review is [draft PR #33](https://github.com/Rstanford1/stride-plan/pull/33).
The independent F3 schedule table is in [draft PR #34](https://github.com/Rstanford1/stride-plan/pull/34),
branch `feature/training-week-schedule`. Consult those drafts for exact revisions
and verification.
