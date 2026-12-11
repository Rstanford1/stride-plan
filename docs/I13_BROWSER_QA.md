# I13 browser QA evidence

Source baseline: `0502d8e` (merged I12). Scope: browser-only Phase 0 and 1.
The suite exercises the existing JSON 1.1 and 1.2 synthetic contract fixtures;
it does not change the contract. Browser preview cannot save a native draft or
preserve original FIT bytes. Invalid FIT input is synthetic. System appearance
is supported; there is no user-facing theme selector.

Playwright launches its own ephemeral Chromium context per test, never an
installed browser profile. The server uses a dedicated loopback port, refuses
an existing server, and the test guard checks the origin, fresh storage, and
absence of Tauri. HTTP requests outside that origin are blocked; service workers
are disabled, and WebSockets are blocked except for the local Vite server. A
synthetic outbound HTTP and WebSocket probe verifies the guard. The application selects browser localStorage in this mode;
native SQLite and credentials are not accessed. Failure artifacts contain only
the seeded demonstration state and synthetic fixture data. Do not add real
files, credentials, or personal data to this suite. Console contents are not
recorded separately; runtime errors are reported without their potentially
sensitive details. Traces and screenshots may contain page content, so use
only this isolated environment.

Reproduce with `pnpm install --frozen-lockfile --ignore-scripts`,
`pnpm exec playwright install --only-shell chromium`, and `pnpm test:e2e`.
The workflow summary records tested commit and OS; the runner provides the
actual job duration and Playwright reports the browser version. Failure
artifacts expire after seven days. The workflow is independent of existing
checks; branch protection is unchanged.

Review follow-up: Vitest retains its default exclusions and excludes the E2E
suite and nested `work/` directories. On Windows, `pnpm verify` passed all 366
Vitest tests, type checking, formatting and build. The 12 Chromium tests passed
in 16.7 seconds; two repetitions passed all 24 runs in 20.8 seconds. An initial
WebSocket handler error and an incorrect service-worker assertion were fixed
before these runs. Hosted checks on the follow-up commit are separate evidence.

Future native QA needs a distinct application identifier, data directory,
database, credential namespace, and source-file store, with explicit startup
checks that reject the production identity. It should exercise packaged Windows
startup, SQLite migration/persistence, draft save/reopen, FIT preservation,
native dialogs and recovery using disposable synthetic data. No native build or
packaged Windows acceptance is claimed here.

## Windows native probe during the reset

On 2026-12-10, the browser suite passed in the reset worktree. Rust itself
reported a version, but `cargo test --offline --locked --manifest-path
src-tauri/Cargo.toml --lib` failed when Windows Application Control refused
to execute dependency build scripts, including the script for `typeid`.
Cargo reported OS error 4551 before any Stride Plan native test executable
or window was reached. The probe used synthetic scope and a separate Cargo
target directory. This is the first failing boundary observed on that host.
It does not test the earlier I13 launch or PR #32 CDP attachment failures.
A repeat on the same host needs a changed execution environment or new
diagnostic evidence. Host protections stayed enabled.
