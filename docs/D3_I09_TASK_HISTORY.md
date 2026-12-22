# D3 + I09 task record

## Local Windows VM smoke

From the checkout with locked pnpm dependencies installed, use PowerShell 7.4+,
Node 22.16+ and a trusted, extracted D3 CI artifact. Supply the full source
SHA independently from its build. A matching manifest checks integrity only.

```powershell
pwsh -File .\scripts\d3-vm.ps1 -Candidate C:\QA\d3-package -SourceCommit <40-character-build-SHA>
```

Replace the SHA placeholder. Append `-PreflightOnly` to check packaging and VM
configuration without restoring. A full run loads the locally stored DPAPI credential when available, otherwise prompts for the disposable guest's
local credentials and **discards changes since Clean-Windows-Baseline** on the
powered-off StridePlan-Windows11-Education VM. Keep the VM available exclusively
for this run. Guest Additions, WebView2 and desktop access for native dialogs
are required. The runner sends the password over stdin, stages Node and the
existing smoke via Guest Control, and powers off after the run. RemoteSigned
applies to the guest PowerShell process only.

Inspect `result.json` and `run.log` in the printed temporary directory. If startup
times out, check the VM state before retrying. A smoke pass covers the existing
synthetic D3 checks only. Manual Windows acceptance remains separate.

The first VM run timed out reading both Guest Control streams 30 seconds
after launching the readiness probe, before transfer. The guest exit status
was unavailable. The runner now starts each command once and collects
`readiness.log` and `package.log` after the guest publishes each result.
Check `phase` in `result.json` for failures after boot. Run
`pwsh -File scripts/d3-vm.tests.ps1` for synthetic transport checks.

The next run reached package verification. Guest NTFS metadata showed a
zero-byte ZIP despite successful `copyto --no-replace`. Use ordinary `copyto`
with a fresh, checked destination. Compare the host and guest byte counts and
SHA-256 values in the same run's `run.log`. Rebuilding the ZIP can change its
hash even for the same installer.

## Current work

- Starting main: `2c5ef17afbd1e0bac1a5838f935ddc844cc03161`.
- Isolated branch: `codex/d3-i09-confirmed-activity`.
- Draft PR: https://github.com/Rstanford1/stride-plan/pull/32. It is a work in progress, not ready for acceptance.
- Previously accepted hosted-check revision: `b46ad9dd6fe5c62066cf468032480be4c54c060e`. Confirm the current remote head before further work.
- The paused I13 PR #27 overlaps native command registration and FIT-source storage; preserve its worktree and reconcile its changes when I13 resumes.

## Evidence and remaining work

- The hosted frontend, browser, and Windows Rust checks passed for `b46ad9d`; they do not cover subsequent changes.
- On November 25, `pnpm verify` passed on the in-progress application changes (450 tests and frontend build), and the existing Playwright suite passed all 16 tests on the same worktree.
- Hosted checks for `51285f0db8fcc1d1e61686ed83b6963a90e22f26` passed frontend and browser checks but failed native compilation in two test fixtures. The fixture corrections are present locally and require hosted native verification.
- An isolated Windows installer was built for `ca8c62c04180df303e83c5f28c34eb9413bb8fc9` and installed into initially empty D3/I09-only locations. Its installer hash matched the CI manifest, but the installed executable hash did not match the recorded build-output hash. The application was not launched. Tauri's build log reports patching the executable for NSIS; a revised CI check measures the executable extracted by the installer on a disposable hosted runner before publishing its manifest. Packaged confirmation and recovery remain pending.
- Manual confirmation, explicit legacy-duplicate review, source preservation, historical shoe attribution, and corrections have in-progress changes. Their current tests passed locally; hosted checks and packaged acceptance for these changes remain pending.
- The full local gate exposed intermittent plan-review focus assertions. The focused tests now wait for the component's existing asynchronous focus effect; the focused tests and the full gate passed after that correction.
- The isolated native transaction uses the canonical SQLite snapshot and a verified safety copy; no physical SQLite migration has been added. Packaged Windows confirmation, complete database-and-source recovery, and recovery after later edits remain unverified.
- FIT and Garmin evidence builders and native source verification exist; synthetic application-boundary tests cover FIT confirmation and explicit Garmin association. Their full F4 review interface remains outside this task; native and packaged verification remain pending. Review Later stores unconfirmed source evidence in the canonical snapshot; local tests cover reopen and later confirmation.
- Historical Garmin receipt enumeration and cross-hash provider identity handling are implemented in the current worktree; native and packaged verification are required before claiming complete duplicate protection.
- Active-plan unplanned mileage uses the plan's week calendar. Legacy-only data has no equivalent authoritative week boundary and retains its existing date-range behavior.
- Historical shoe attribution requires explicit user review; unresolved cases must not be treated as verified shoe totals. Confirm that corrections after an explicit attribution are exercised end to end.
- Run `pnpm verify`, applicable browser and native tests, hosted CI, and isolated packaged acceptance on the exact final commit. Update this record and the draft PR with results; do not merge without owner authorization.

## December 11 integration checkpoint

Owner authorized merging the dated Training schedule at `3112be1`. Main now
includes foundation PR #33 (`e898df6`) and Training PR #34 (`0f6547b`). This
draft reconciles both with the prior D3/I09 head `b7ee6c6`.

The reconciled manual workflow waits for the confirmed or corrected activity
transaction. A skip awaits the ordinary snapshot write. Concurrent confirmation
clicks are guarded synchronously, and retries reuse the same command. The
provider flushes only outstanding ordinary edits before a logical command.
Training and weekly review share distance accounting and full-completion
semantics. Recorded zero stays distinct from absent mileage. The existing
immutable source and activity receipt checks remain in place.

Local `pnpm verify` passed 459 tests in 45 files and the frontend build.
Targeted Chromium exercised the Training table and the manual confirm, retry,
shoe correction, and reload flow with one Training credit. Rust formatting
passed. The reviewed revision and hosted checks belong in the draft PR.
The known packaged smoke failure stopped at the WebView debug connection.
Installed renderer-to-IPC confirmation, correction, restart and complete
recovery after later edits remain separate acceptance requirements.

## December 20 local VirtualBox acceptance

- Candidate source: `56dfa742396e61754351a53d4f6a6a7e102a243c`.
- Verified VM automation revision: `43a9f3e`.
- Evidence directory: `StrideD3-45a2843b-259e-4935-9a65-8d7309321ec9` under the host's local temporary directory.
- Result: `smoke-passed`, `D3_VM_SMOKE_OK`, and `D3_COMMAND_OK`.
- Verified installer and payload integrity, activity confirmation, correction,
  persistence, single credit, SQLite/FIT recovery, portable ZIP export,
  preview cancellation, clean-profile restore, and restart.
- Automatic authentication uses a DPAPI-protected credential stored outside
  the repository at `%LOCALAPPDATA%\StridePlan\vm-credential.xml`.
- Native dialog automation succeeded using verified control handles without
  requiring global foreground ownership in the dedicated VM. Thread focus,
  process identity, filename readback and confirmation control checks remain.
- Hosted foreground requirements remain unchanged.
- Repeatability, final review and owner merge authorization remain outstanding.
