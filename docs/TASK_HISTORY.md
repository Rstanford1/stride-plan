# Task history index

Use this index to find existing technical evidence when it is relevant. It is not
an activity log, status tracker, approval record, or requirement for every PR.
Project Coordination retains ownership of [PROJECT_STATUS.md](PROJECT_STATUS.md)
and the shared trackers described in [parallel development](PARALLEL_DEVELOPMENT.md).

## Existing evidence

- [A3 FIT import state safety](A3_FIT_IMPORT_STATE_SAFETY.md): failure modes,
  root cause, correction, and verification for stale and overlapping imports.
- [I13 browser QA](I13_BROWSER_QA.md): isolated browser QA setup and limits.
- [Training-plan contract](../schemas/training-plan/README.md): versioned
  contract decisions, validation, and historical evidence.
- [T07 Windows acceptance](T07_WINDOWS_ACCEPTANCE.md),
  [T08.1 Windows acceptance](T08_1_WINDOWS_ACCEPTANCE.md), and
  [T08.1 packaged acceptance results](T081_PACKAGED_ACCEPTANCE_RESULTS.md):
  task-specific Windows and recovery evidence. These are historical, not proof
  of acceptance for a later revision.
- [Task ID mapping](TASK_ID_MAPPING.md) preserves links between current and
  historical identifiers. Consult the original task or PR for other evidence.

## Optional records

For a familiar failure, search this index and the relevant code, tests and
procedures before retrying prior approaches. At a meaningful verified checkpoint,
capture a discovery only if it is non-obvious, useful beyond the current change,
and costly or risky to rediscover. Prefer a fix, a regression check, a reusable
script or an improvement to an existing skill. Use a short record only for
reasoning those mechanisms cannot preserve. Skip capture when they already
explain the result.

Update or retire the existing entry when the same lesson is found. A useful
record gives the symptom, verified cause, unsuccessful approaches worth avoiding,
working solution, applicability and evidence. Mark hypotheses and
environment-specific limits explicitly. Maintain the current experiment record
separately so interruptible work can resume before a problem is solved. Lessons
cannot alter approved requirements, authorization or security protections.

When a record is needed, use `docs/task-history/` or the relevant task evidence.
Prefer updating its existing home. Link the exact revision and source evidence.

For a fault crossing UI, domain and storage, trace a synthetic case through
each boundary and compare the first incorrect state with a known working path.
During Training rearrangement, tracing the projected Rest day into the native
save guard showed that imported day records are immutable. The swap therefore
uses a scheduled Rest placeholder, with a native save-and-reopen regression.
This technique was reviewed against the upstream MIT-licensed
[Superpowers systematic-debugging skill](https://github.com/obra/superpowers/tree/main/skills/systematic-debugging).
The upstream skill is a reference. The repository's existing debugging and
checkpoint guidance remains the entry point.
