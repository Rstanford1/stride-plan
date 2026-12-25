import { useId, useLayoutEffect, useRef, useState } from "react";
import type {
  PlanDiagnostic,
  TrainingPlan,
} from "../domain/training-plan-contract";
import { formatDate, formatPlanQuantity } from "../utils/format";
import { PlanValidationIssues } from "./PlanValidationIssues";
import { StructuredWorkout, SessionTargets } from "./StructuredWorkout";
import "./AdvancedPlanReview.css";

type Selection = { week: number; day: number; session?: number };

function firstSelection(plan: TrainingPlan, week: number): Selection {
  const day =
    plan.weeks[week]?.days.findIndex((item) => item.sessions.length > 0) ?? -1;
  return day < 0 ? { week, day: 0 } : { week, day, session: 0 };
}

function warningSelection(
  plan: TrainingPlan,
  path: string,
): Selection | undefined {
  const match =
    /^\/weeks\/(\d+)(?:\/days\/(\d+)(?:\/sessions\/(\d+))?)?(?:\/|$)/.exec(
      path,
    );
  if (!match) return;
  const [, weekIndex, dayIndex, sessionIndex] = match;
  const week = Number(weekIndex);
  const sourceWeek = plan.weeks[week];
  if (!sourceWeek) return;
  if (dayIndex === undefined) return firstSelection(plan, week);
  const day = Number(dayIndex);
  const sourceDay = sourceWeek.days[day];
  if (!sourceDay) return;
  if (sessionIndex === undefined) return { week, day };
  const session = Number(sessionIndex);
  if (sourceDay.sessions[session]) return { week, day, session };
}

function CoachText({ lines }: { lines: string[] }) {
  return lines.length > 0 ? (
    lines.map((line, index) => (
      <p className="plan-review-coach" key={index}>
        {line}
      </p>
    ))
  ) : (
    <p>No coach wording supplied.</p>
  );
}

export function AdvancedPlanReview({
  plan,
  diagnostics,
}: {
  plan: TrainingPlan;
  diagnostics: PlanDiagnostic[];
}) {
  const [selection, setSelection] = useState(() => firstSelection(plan, 0));
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const focusOnSelection = useRef(false);
  const headingId = useId();
  const week = plan.weeks[selection.week];
  const day = week?.days[selection.day];
  const session =
    selection.session === undefined
      ? undefined
      : day?.sessions[selection.session];
  const target =
    plan.schemaVersion === "1.2"
      ? plan.weeks[selection.week]?.totalMileageTarget
      : undefined;

  useLayoutEffect(() => {
    if (!focusOnSelection.current) return;
    focusOnSelection.current = false;
    detailHeading.current?.focus();
  }, [selection]);

  function inspectWarning(target: Selection) {
    focusOnSelection.current = true;
    setSelection(target);
  }

  return (
    <>
      {diagnostics.length > 0 && (
        <>
          <p>
            Warnings are nonblocking. Review them against the coach’s original
            before saving a draft.
          </p>
          <PlanValidationIssues
            diagnostics={diagnostics}
            inspectAction={(item) => {
              const warning = warningSelection(plan, item.path);
              return warning ? (
                <button
                  type="button"
                  className="text-button plan-review-warning-action"
                  onClick={() => inspectWarning(warning)}
                >
                  Inspect affected schedule entry
                </button>
              ) : null;
            }}
          />
        </>
      )}
      <div className="plan-review-workspace">
        <section aria-label="Draft schedule">
          <label className="header-select">
            Week
            <select
              value={selection.week}
              disabled={!week}
              onChange={(event) =>
                setSelection(
                  firstSelection(plan, Number(event.currentTarget.value)),
                )
              }
            >
              {plan.weeks.map((item, index) => (
                <option key={item.id} value={index}>
                  Week {item.number}
                </option>
              ))}
            </select>
          </label>
          {week ? (
            <>
              <p>
                {formatDate(week.startDate)} –{" "}
                {formatDate(week.endDate, { year: "numeric" })}
              </p>
              {target && <p>Weekly target: {formatPlanQuantity(target)}</p>}
              <table className="plan-review-schedule">
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Prescription</th>
                  </tr>
                </thead>
                <tbody>
                  {week.days.map((item, dayIndex) => (
                    <tr key={item.id}>
                      <th scope="row">
                        {formatDate(item.date, { weekday: "short" })}
                      </th>
                      <td>
                        <button
                          type="button"
                          aria-label={`${item.kind === "rest" ? "Rest" : item.kind === "unspecified" ? "Unspecified" : "Day overview"} for ${formatDate(item.date)}`}
                          aria-pressed={
                            selection.day === dayIndex &&
                            selection.session === undefined
                          }
                          onClick={() =>
                            setSelection({
                              week: selection.week,
                              day: dayIndex,
                            })
                          }
                        >
                          {item.kind === "rest"
                            ? "Rest"
                            : item.kind === "unspecified"
                              ? "Unspecified"
                              : "Day overview"}
                        </button>
                        {item.sessions.map((workout, index) => (
                          <button
                            key={workout.id}
                            type="button"
                            aria-pressed={
                              selection.day === dayIndex &&
                              selection.session === index
                            }
                            onClick={() =>
                              setSelection({
                                week: selection.week,
                                day: dayIndex,
                                session: index,
                              })
                            }
                          >
                            {workout.title}
                          </button>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <p>No schedule to review.</p>
          )}
        </section>
        <section aria-labelledby={headingId}>
          <h4 id={headingId} tabIndex={-1} ref={detailHeading}>
            {session?.title ??
              (day
                ? formatDate(day.date, { weekday: "long", year: "numeric" })
                : "Workout details")}
          </h4>
          {session && day && (
            <>
              <p>
                {formatDate(day.date)} · {session.runType} · {session.role} ·{" "}
                {session.participation} · {session.completionClass}
              </p>
              <dl className="plan-review-facts">
                <div>
                  <dt>Distance</dt>
                  <dd>{formatPlanQuantity(session.distance)}</dd>
                </div>
                <div>
                  <dt>Duration</dt>
                  <dd>{formatPlanQuantity(session.duration)}</dd>
                </div>
              </dl>
              <SessionTargets
                items={session.targets}
                references={plan.paceReferences}
              />
              {session.workout ? (
                <StructuredWorkout
                  workout={session.workout}
                  references={plan.paceReferences}
                />
              ) : (
                <p>No structured workout supplied.</p>
              )}
              <h5>Original workout instructions</h5>
              <CoachText lines={session.coachText} />
            </>
          )}
          {day && (
            <>
              <h5>Original day instructions</h5>
              <CoachText lines={day.coachText} />
            </>
          )}
        </section>
      </div>
    </>
  );
}
