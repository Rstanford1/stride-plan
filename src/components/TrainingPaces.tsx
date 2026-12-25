import { useMemo } from "react";
import type { TrainingPlan } from "../domain/training-plan-contract";
import type { PlannedSession } from "../domain/types";
import { sessionPaceReferences } from "../domain/pace-references";
import { formatDate, formatPlanQuantity } from "../utils/format";

type Reference = TrainingPlan["paceReferences"][number];
const zones = [
  "easy",
  "steady",
  "threshold",
  "interval",
  "repetition",
] as const;

function clock(seconds: number) {
  const rounded = Math.round(seconds);
  return Math.floor(rounded / 60) + ":" + String(rounded % 60).padStart(2, "0");
}

function PaceValue({ pace }: { pace: Reference["pace"] }) {
  if (!pace) return <>No pace range supplied</>;
  const { min, max, unit } = pace;
  const raw = (min === max ? min : min + "–" + max) + " " + unit;
  if (min < 1) return <>{raw}</>;
  return (
    <>
      <strong>
        {(!Number.isInteger(min) || !Number.isInteger(max)) && "≈ "}
        {clock(min)}
        {min !== max && "–" + clock(max)}
        {unit === "s/mi" ? "/mi" : "/km"}
      </strong>
      {" · "}
      {raw}
    </>
  );
}

export function TrainingPaces({
  plan,
  effectiveDate,
  sessions,
}: {
  plan?: TrainingPlan;
  effectiveDate?: string;
  sessions: PlannedSession[];
}) {
  const usage = useMemo(() => {
    const byReference = new Map<string, PlannedSession[]>();
    if (!plan) return byReference;
    const current = new Map(
      sessions
        .filter((session) => session.sourceSessionId && !session.retiredAt)
        .map((session) => [session.sourceSessionId, session]),
    );
    for (const week of plan.weeks)
      for (const day of week.days)
        for (const source of day.sessions) {
          const session = current.get(source.id);
          if (!session) continue;
          for (const id of sessionPaceReferences(source)) {
            const group = byReference.get(id) ?? [];
            group.push(session);
            byReference.set(id, group);
          }
        }
    for (const group of byReference.values())
      group.sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));
    return byReference;
  }, [plan, sessions]);
  function reference(item: Reference) {
    const linked = usage.get(item.id) ?? [];
    return (
      <div key={item.id} className="pace-reference">
        <strong>{item.label}</strong>
        {item.kind === "race" &&
          item.raceDistance &&
          " · " + formatPlanQuantity(item.raceDistance)}
        <div>
          <PaceValue pace={item.pace} />
        </div>
        {item.coachText.map((text, i) => (
          <p key={i}>{text}</p>
        ))}
        {linked.length > 0 ? (
          <details>
            <summary>
              {linked.length} scheduled{" "}
              {linked.length === 1 ? "session" : "sessions"} using {item.label}
            </summary>
            <ul className="analytics-sessions">
              {linked.map((session) => (
                <li key={session.id}>
                  <time dateTime={session.scheduledDate}>
                    {formatDate(session.scheduledDate, { year: "numeric" })}
                  </time>{" "}
                  · {session.title}
                </li>
              ))}
            </ul>
          </details>
        ) : (
          <small>No scheduled sessions reference this pace.</small>
        )}
      </div>
    );
  }
  const other =
    plan?.paceReferences.filter((item) => item.kind !== "zone") ?? [];
  return (
    <section
      className="panel chart-panel training-paces"
      aria-labelledby="analytics-training-paces"
    >
      <h2 id="analytics-training-paces">Training paces</h2>
      {!plan?.paceReferences.length ? (
        <p>No pace references supplied by the active plan.</p>
      ) : (
        <>
          <p>{plan.manifest.title}</p>
          {effectiveDate && (
            <p>
              Active plan references · Effective{" "}
              {formatDate(effectiveDate, { year: "numeric" })}
            </p>
          )}
          <dl>
            {zones.map((zone) => {
              const refs = plan.paceReferences.filter(
                (item) => item.kind === "zone" && item.zone === zone,
              );
              return (
                <div key={zone}>
                  <dt>{zone[0].toUpperCase() + zone.slice(1)}</dt>
                  <dd>{refs.length ? refs.map(reference) : "Not supplied"}</dd>
                </div>
              );
            })}
          </dl>
          {other.length > 0 && (
            <>
              <h3>Race and coach references</h3>
              {other.map(reference)}
            </>
          )}
        </>
      )}
    </section>
  );
}
