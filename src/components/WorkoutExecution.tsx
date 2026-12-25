import { useState } from "react";
import type { LogicalActivityCredit } from "../domain/logical-activity-accounting";
import type { PlannedSession } from "../domain/types";
import { formatDate } from "../utils/format";
import { SessionHistoryLinks } from "./SessionHistoryLinks";

const labels = {
  all: "Workouts scheduled through today",
  completed: "Completed",
  modified: "Modified",
  skipped: "Skipped",
  missing: "No recorded outcome",
} as const;
type Filter = keyof typeof labels;
const filters = Object.keys(labels) as Filter[];

function outcome({ status }: PlannedSession) {
  return status === "planned" || status === "moved" ? "missing" : status;
}

export function WorkoutExecution({
  sessions,
  today,
  confirmed,
  openConfirmedActivity,
}: {
  sessions: PlannedSession[];
  today: string;
  confirmed: LogicalActivityCredit[];
  openConfirmedActivity?: (id: string) => void;
}) {
  const [selection, setSelection] = useState<Filter>();
  const due = sessions
    .filter(
      (session) => session.kind === "workout" && session.scheduledDate <= today,
    )
    .sort((a, b) => b.scheduledDate.localeCompare(a.scheduledDate));
  const groups: Record<Filter, PlannedSession[]> = {
    all: due,
    completed: [],
    modified: [],
    skipped: [],
    missing: [],
  };
  for (const session of due) groups[outcome(session)].push(session);

  return (
    <section
      className="panel chart-panel"
      aria-labelledby="analytics-workout-execution"
    >
      <h2 id="analytics-workout-execution">Workout execution</h2>
      {!due.length ? (
        <p>No workouts scheduled through today.</p>
      ) : (
        <>
          <p>Select a count to review its workouts.</p>
          <dl className="analytics-summary-metrics execution-counts">
            {filters.map((key) => {
              const count = groups[key].length;
              return (
                <div key={key}>
                  <dt>{labels[key]}</dt>
                  <dd>
                    {count ? (
                      <button
                        className="text-button"
                        type="button"
                        aria-label={labels[key] + " · " + count}
                        aria-expanded={selection === key}
                        onClick={() =>
                          setSelection(selection === key ? undefined : key)
                        }
                      >
                        {count}
                      </button>
                    ) : (
                      0
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
          {selection && groups[selection].length > 0 && (
            <ul className="analytics-sessions" aria-label={labels[selection]}>
              {groups[selection].map((session) => (
                <li key={session.id}>
                  <strong>{session.title}</strong> · W{session.week} ·{" "}
                  <time dateTime={session.scheduledDate}>
                    {formatDate(session.scheduledDate, { year: "numeric" })}
                  </time>
                  {session.originalDate !== session.scheduledDate && (
                    <>
                      {" "}
                      (originally{" "}
                      {formatDate(session.originalDate, { year: "numeric" })})
                    </>
                  )}{" "}
                  · {labels[outcome(session)]}
                  <SessionHistoryLinks
                    sessionId={session.id}
                    confirmed={confirmed}
                    openConfirmedActivity={openConfirmedActivity}
                  />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
