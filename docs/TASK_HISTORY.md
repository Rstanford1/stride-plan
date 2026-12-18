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

## Hosted Windows and FIT regression evidence

- **D3 I09 portable backup, PR #56.** The hosted Save As dialog exposed the
  filename label with a read-only ValuePattern and the native `1001` Edit and
  `1` Button as UI Automation panes with no patterns. Read the actual pattern
  capabilities and native handles. Log foreground identity, the GUI-thread
  query, the active window and editor focus separately. A disposable competing
  dialog briefly left the original dialog foreground without editor focus, then
  took foreground itself. Scope interaction to the verified process, exact
  dialog and named child controls. Fail closed on competing windows, keep the
  destination in the isolated runner directory, and read the exact value back
  before confirmation. Reusing the pinned acceptance artifact established this
  evidence without rebuilding it. A verified native button click then produced the expected synthetic ZIP.
  [Hosted native-control observations](https://github.com/Rstanford1/stride-plan/actions/runs/50008247873/job/154151002330) · [Verified ZIP](https://github.com/Rstanford1/stride-plan/actions/runs/50239171525/job/154947347309).
- **FIT import status test, PR #67.** The full frontend gate missed the
  invalidated-import status assertion. The focused local and hosted suites
  passed, and the same test passed with a bounded parallel hosted workload.
  Match the checked-out tree, runner image, Node and pnpm before comparing
  results. Check the assertion's asynchronous prerequisites and whether any
  fixture state is shared before changing product behavior or wait budgets.
  A single rerun of the unchanged required job passed. Load and shared state remain hypotheses for this failure.
  [Original gate](https://github.com/Rstanford1/stride-plan/actions/runs/50004964377/job/154140068925) ·
  [Focused hosted comparison](https://github.com/Rstanford1/stride-plan/actions/runs/50007491590/job/154148490199) ·
  [Parallel hosted comparison](https://github.com/Rstanford1/stride-plan/actions/runs/50008247873/job/154151002784) · [Passing exact-head frontend rerun](https://github.com/Rstanford1/stride-plan/actions/runs/50004964377/job/154947331196).
