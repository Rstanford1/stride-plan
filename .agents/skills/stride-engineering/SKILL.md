---
name: stride-engineering
description: Diagnose Stride Plan regressions, implement behavior test-first, evaluate domain boundaries and review PRs before integration.
---

Use the matching section only. Follow AGENTS.md for authority and verification.

## Diagnose and implement

- Identify the smallest observable failure using synthetic inputs. For elusive bugs compare competing explanations and predict which observation distinguishes them. For performance use the same workload before and after.
- Test one behavior through its public interface. Derive expected values from the approved rule or a worked example. Observe the failure before fixing it. Mock unavailable boundaries only. Repeat with the smallest fix, then remove probes.
- Keep ownership, assigned dates and unknown values explicit. Trace the rule from source through storage to display. Reuse the authoritative operation. Remove duplicate paths within scope. Extract a module when it hides real complexity shared by callers.

## Review and integrate

- Inspect the base-to-head diff, changed assertions and affected callers. Check untracked paths. For destructive operations resolve the target and verify ownership and recovery first. Prefer a new worktree for uncertain state.
- Ask what a revert leaves behind. Exercise failed reads, rejected writes, retry, restart and old data as applicable. Compare original records directly. For UI inspect the rendered result, keyboard focus, narrow layouts and both themes against the visual spec.
- Reproduce material findings independently. Recheck the repair and affected neighbors. Use Git and gh to match PR head, current base, checks, reviews and holds before merging with --match-head-commit. Confirm the resulting main commit. Never deploy from this workflow.
- Link the governing decision to the regression or evidence in ACTIVE_TASK. Replace stale next steps. Keep full diagnostics local and redact sensitive values.

See [sources](SOURCES.md) for adaptations and licenses.
