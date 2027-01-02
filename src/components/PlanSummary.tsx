import { useState } from "react";
import type { PlannedSession } from "../domain/types";
import type { LogicalActivityCredit } from "../domain/logical-activity-accounting";
import { countsAsFullyCompleted } from "../domain/metrics";
import { dueCoreProgress } from "../domain/schedule-week";
import { formatDate } from "../utils/format";
import { SessionHistoryLinks } from "./SessionHistoryLinks";

type Scope = "due" | "plan";

function outcome(session: PlannedSession, today: string) {
  switch (session.status) {
    case "completed":
      return "Completed";
    case "modified":
      return "Modified";
    case "skipped":
      return "Skipped";
    default:
      return session.scheduledDate > today ? "Upcoming" : "No recorded outcome";
  }
}
export function CoreCompletion({
  sessions,
  filtered,
  today,
  confirmed,
  openConfirmedActivity,
}: {
  sessions: PlannedSession[];
  filtered: boolean;
  today: string;
  confirmed: LogicalActivityCredit[];
  openConfirmedActivity?: (id: string) => void;
}) {
  const labels = {
    due: filtered
      ? "Due core sessions completed in this period through today"
      : "Due core sessions completed through today",
    plan: filtered
      ? "Core sessions completed in this period"
      : "Core sessions completed across the plan",
  };
  const [scope, setScope] = useState<Scope>();
  const [filter, setFilter] = useState("All");
  const due = dueCoreProgress(sessions, today);
  const plan = sessions.filter(
    (s) => !s.retiredAt && s.kind !== "rest" && !s.flexible,
  );
  const groups = { due: due.coreThroughToday, plan };
  const selected = scope ? groups[scope] : [];
  const rows = selected
    .filter((s) => filter === "All" || outcome(s, today) === filter)
    .sort((a, b) => b.scheduledDate.localeCompare(a.scheduledDate));
  function count(key: Scope) {
    const group = groups[key];
    const completed =
      key === "due"
        ? due.coreCompleted
        : group.filter((s) => countsAsFullyCompleted(s.status)).length;
    const value = completed + " of " + group.length;
    return (
      <div>
        <dt>{labels[key]}</dt>
        <dd>
          {group.length ? (
            <button
              className="text-button"
              type="button"
              aria-label={labels[key] + " · " + value}
              aria-expanded={scope === key}
              onClick={() => {
                setScope(scope === key ? undefined : key);
                setFilter("All");
              }}
            >
              {value}
            </button>
          ) : key === "due" ? (
            "None due"
          ) : (
            "Not applicable"
          )}
        </dd>
      </div>
    );
  }
  return (
    <>
      <dl className="analytics-summary-metrics execution-counts">
        {count("due")}
        {count("plan")}
      </dl>
      {scope && selected.length > 0 && (
        <section aria-label="Core completion" className="core-details">
          <h3>
            {scope === "due"
              ? "Core sessions through today"
              : filtered
                ? "Core sessions in this period"
                : "All core sessions"}
          </h3>
          <p>
            Only completed sessions count toward core completion. Flexible runs
            and rest days are excluded.
          </p>
          <div className="mileage-inspection">
            <label>
              Outcome{" "}
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                {[
                  "All",
                  "Completed",
                  "Modified",
                  "Skipped",
                  "No recorded outcome",
                  ...(scope === "plan" ? ["Upcoming"] : []),
                ].map((label) => (
                  <option key={label}>{label}</option>
                ))}
              </select>
            </label>
            <output>
              {rows.length} of {selected.length}{" "}
              {selected.length === 1 ? "session" : "sessions"} shown
            </output>
          </div>
          {rows.length ? (
            <ul
              tabIndex={0}
              aria-label="Matching core sessions"
              key={scope + filter}
            >
              {rows.map((session) => (
                <li key={session.id}>
                  <div>
                    <strong>{session.title}</strong> · {outcome(session, today)}
                  </div>
                  <div>
                    Week {session.week} ·{" "}
                    <time dateTime={session.scheduledDate}>
                      {formatDate(session.scheduledDate, { year: "numeric" })}
                    </time>
                    {session.originalDate !== session.scheduledDate &&
                      " · originally " +
                        formatDate(session.originalDate, { year: "numeric" })}
                  </div>
                  <SessionHistoryLinks
                    sessionId={session.id}
                    confirmed={confirmed}
                    openConfirmedActivity={openConfirmedActivity}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p>No core sessions match this outcome.</p>
          )}
        </section>
      )}
    </>
  );
}

export function PlanSummary({
  mileage,
  weeks,
}: {
  mileage: string;
  weeks: number;
}) {
  return (
    <dl className="analytics-summary-metrics">
      <div>
        <dt>Known recorded mileage</dt>
        <dd>{mileage}</dd>
      </div>
      <div>
        <dt>Plan weeks</dt>
        <dd>{weeks}</dd>
      </div>
    </dl>
  );
}
