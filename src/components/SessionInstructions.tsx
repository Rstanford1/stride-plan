import { SessionTargets, StructuredWorkout } from "./StructuredWorkout";
import type { PlannedSession } from "../domain/types";
import type { ProjectedSession } from "../domain/active-plan-projection";
import type { TrainingPlan } from "../domain/training-plan-contract";
import "./SessionInstructions.css";
export function SessionInstructions({
  session,
  source,
  references,
}: {
  session: PlannedSession;
  source?: ProjectedSession["source"];
  references?: TrainingPlan["paceReferences"];
}) {
  const originalInstructions =
    source?.coachText.join("\n") ??
    session.revisions.find((revision) => revision.field === "instructions")
      ?.from;
  return session.guidance ||
    session.instructions ||
    originalInstructions ||
    source?.workout ||
    !!source?.targets?.length ? (
    <details className="session-instructions">
      <summary>Instructions</summary>
      <SessionTargets items={source?.targets} references={references} />
      {session.guidance && <p>{session.guidance}</p>}
      {typeof originalInstructions === "string" &&
        originalInstructions !== session.instructions &&
        originalInstructions && (
          <p>Original instructions: {originalInstructions}</p>
        )}
      {session.instructions && <p>{session.instructions}</p>}
      {source?.workout && (
        <StructuredWorkout workout={source.workout} references={references} />
      )}
    </details>
  ) : null;
}
