import type { Recovery, Session, Target } from "./training-plan-contract";

export function sessionPaceReferences(session: Session) {
  const ids = new Set<string>();
  function targets(items?: Target[]) {
    for (const target of items ?? [])
      if (target.kind === "pace-reference") ids.add(target.referenceId);
  }
  function recovery(value?: Recovery) {
    if (!value) return;
    if ("components" in value && Array.isArray(value.components)) {
      for (const interval of value.components) targets(interval.targets);
    } else
      targets((value as Exclude<Recovery, { components: unknown }>).targets);
  }
  targets(session.targets);
  for (const block of session.workout?.blocks ?? []) {
    if (block.role === "recovery") {
      recovery(block.recovery);
      continue;
    }
    for (const set of block.sets) {
      targets(set.targets);
      for (const rep of set.repetitions) {
        targets(rep.targets);
        recovery(rep.recoveryAfter);
      }
      recovery(set.recoveryAfter);
    }
    recovery(block.recoveryAfter);
  }
  return ids;
}
