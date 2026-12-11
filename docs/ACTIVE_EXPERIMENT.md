# Active experiment — AI-native reset

Find the attached worktree or run `git worktree list` and select
`experiment/ai-native-reset`. This file is the current checkpoint. The
master project tracker stays on main.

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

## Next authorized step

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
