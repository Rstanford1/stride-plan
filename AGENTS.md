# Stride Plan project instructions

## Resume and load context

“Resume development or Continue development” means resume the authorized queue and keep working
through implementation, verification, and recoverable checkpoints. Continue
independent approved work while a separate decision is pending. After each
verified integration update the checkpoint and start the next eligible slice.
The owner resumed feature work and authorized routine PR creation, updates,
review and merges. This supersedes earlier pauses and per-merge approval
language. Respect explicit holds. Personal trial and release still require approval.

1. Start at [Active work and resumption](docs/ACTIVE_TASK.md). Use its live PRs
   and `git worktree list` to find an existing authorized checkout and its
   checkpoint. Ignore closed or merged drafts when choosing active work.
2. Confirm the checkpoint against the actual branch, edits, commits, PR checks
   and running operations. Resume the next unfinished authorized action in
   that checkout. Check whether interrupted operations already succeeded before
   retrying. Use evidence that still applies to the revision and environment.
3. When ready for a new task, select the next unblocked approved slice from the
   [roadmap](ROADMAP.md). Use the
   [architecture map](docs/ARCHITECTURE_MAP.md) to locate relevant code and
   [DESIGN.md](DESIGN.md) and the recovered product handoffs for approval. Load
   only the relevant sections. The latest explicit owner approval governs. See
   the [README reference index](README.md#project-references) for other sources.

## Product and decision boundaries

- Windows-only, local-first running plan and journal. No accounts, hosted
  backend, telemetry, social features, gamification, embedded AI or cloud
  storage. Never diagnose injury, prescribe treatment or training, or
  automatically rewrite a plan.
- Preserve original prescriptions separately from revisions and actuals.
  Flexible mileage cannot complete a missed core session.
- Intake supports [Training Plan JSON 1.1 and 1.2](schemas/training-plan/README.md).
  Preserve historical 1.1 validation and recovery without upgrading the source.
  Convert other formats externally. Validate JSON, preserve exact bytes and coach
  instructions, and save a draft for separate explicit activation.
- Implement approved behavior autonomously in small, coherent increments. Record
  the governing approval and evidence in the existing task record or draft PR.
  Obtain explicit owner approval for unresolved product decisions, changes to
  approved functionality, conflicting approvals, consequential dependencies,
  major architecture changes, broad refactors, protected data access, security
  changes, consequential host changes, production migrations, paid services,
  and releases.

## Architecture and reuse

React 19, TypeScript and Vite run inside Tauri 2 on Windows. `src/screens/` and
`src/components/` compose the UI, `src/domain/` owns testable rules, and
`src/data/` owns application state and persistence adapters. Browser development
uses localStorage. Tauri uses SQLite via the SQL plugin and Rust commands for
native storage boundaries. Preserve a single authoritative write path per
workflow.

Reuse existing project code, fixtures and tools first. Prefer mature, compatible
open-source components or narrowly useful workflow practices where they reduce
custom code and verification effort. Check fit, license and maintenance before
adopting a dependency. Adopt individual procedures or skills when useful. Avoid
overlapping frameworks and speculative tooling projects.
Before complex work, consult the roadmap's External Reuse Map entry and
verify promising libraries, components, subsystems, or skills at adoption
time. Favor verified product progress per unit of coding usage and owner
effort. Add shared foundations when they materially reduce rework or risk.

Use `$stride-engineering` for diagnosis, test-first changes and PR review.
Routine dependencies, tools, skills and MCP setup are authorized. Inspect source,
scripts, license, maintenance, permissions, dependencies, compatibility and
network behavior first. Adopt useful scoped tools, verify discovery and use
them. Prefer Git, gh and existing scripts over duplicate services. Limit context
and logs, avoid redundant reviewers and retain settled decisions. Require owner
approval for new account grants, sensitive access or host protection changes.

For UI changes use `$make-interfaces-feel-better` for layout and feedback,
`$better-accessibility` for controls and focus, and `$improve-animations`
only for motion issues. Load relevant references only. Verify with focused
Playwright and `pnpm test:a11y`. The approved visual spec governs.

## Debug, verify and checkpoint

- For a familiar failure, search [task history](docs/TASK_HISTORY.md) and
  relevant tests first. Reproduce the smallest failure, identify the failing
  boundary and retry when evidence supports a change. Escalate material
  product, integration, data or security decisions and genuine blockers.
- Use targeted tests and isolated Chromium during iteration. For code review,
  run `pnpm verify` and the relevant browser or native checks. Check UI keyboard
  access, focus, relevant states and window sizes. Use existing Windows CI
  where needed. For persistence changes, verify realistic failure, retry and
  recovery with synthetic data.
- Report the exact tested revision and separate unit tests, browser behavior,
  native builds/tests, native interaction and installed-package acceptance.
  Record gaps. Mark a component complete only after its specification,
  implementation, checks and owner acceptance are recorded.
- Keep a recoverable checkpoint in the existing workstream at meaningful steps,
  including the next action and remaining evidence. Use small scoped commits
  and keep draft PRs current. Capture expensive, verified discoveries through
  fixes, regression tests, reusable procedures or existing skills first. Use
  optional task history for durable knowledge those mechanisms cannot convey.
  Keep one authoritative home for each kind of knowledge and update it in
  place. Learning cannot change approvals, permissions or safeguards.

## Git, coordination and safety

- Inspect worktrees, status and overlapping PRs before edits. Fetch
  `origin/main` before starting a new task and branch from it in a dedicated
  worktree. Follow [parallel development](docs/PARALLEL_DEVELOPMENT.md) for
  overlapping changes. Review staged paths and use draft PRs.
- The owner authorizes agents to merge routine work autonomously within
  approved product scope. Before merging, review the final diff for correctness,
  regressions, scope, and security. Require all applicable checks to pass on the
  exact current PR revision, complete risk-proportionate verification, confirm
  mergeability against current main, and reconcile overlaps. Resolve material
  defects and consequential decisions before integration. Recheck before merging.
  Record outstanding visual, installed Windows, and release acceptance in the
  task record. Integration and final owner acceptance are separate.
  Follow branch protection and verification requirements. Never change GitHub
  security settings to enable a merge.
- Project Coordination owns [PROJECT_STATUS.md](docs/PROJECT_STATUS.md),
  `ROADMAP.md` and `UI_INVENTORY.md` unless it expressly assigns an update.
- Protect other worktrees and archives. Never reset, clean, stash, switch,
  overwrite, delete or force-push protected work without explicit authority.
  Use synthetic or isolated data and profiles. Never access the normal
  installed profile or weaken Windows protections. Keep source workbooks and
  FIT files intact. Never commit personal data, databases, FIT files, backups,
  imports, credentials or generated output.
