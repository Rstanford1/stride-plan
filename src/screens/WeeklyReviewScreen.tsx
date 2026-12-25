import { SessionInstructions } from "../components/SessionInstructions";
import { projectedSessionsById } from "../domain/active-plan-projection";
import { AlertCircle, CheckCircle2, Info, ListTree } from "lucide-react";
import type { ReactNode } from "react";
import { useAppData } from "../data/app-context";
import { calculateWeeklyReport, mileageAdherence } from "../domain/metrics";
import { buildObservations } from "../domain/observations";
import {
  formatAggregateMiles,
  formatMiles,
  formatMileageRange as mileage,
  formatSessionPrescription,
  formatRecordedMiles,
} from "../utils/format";
import { Metric } from "../components/Metric";
import { StatusBadge } from "../components/StatusBadge";
import type { ScheduleWeekSummary } from "../domain/schedule-week";
import type { PlannedSession } from "../domain/types";

export function WeeklyReviewScreen({
  week,
  planSessions,
  sessions,
  sourceWeek,
  weekSummary,
  weekSelector,
}: {
  week: number;
  planSessions: PlannedSession[];
  sessions: PlannedSession[];
  sourceWeek?: { startDate: string; endDate: string };
  weekSummary: ScheduleWeekSummary | null;
  weekSelector: ReactNode;
}) {
  const { data, activeProjection } = useAppData();
  const projectedSessions = projectedSessionsById(activeProjection);
  const state = weekSummary?.state;
  const atCompletion = state === "completed";
  const current = weekSummary?.state === "current" ? weekSummary : null;
  const throughToday = current?.throughToday;
  const training = sessions.filter((session) => session.kind !== "rest");
  const dueIds = new Set(throughToday?.sessions.map((session) => session.id));
  const hasOutcome = (session: PlannedSession) =>
    atCompletion || dueIds.has(session.id);
  const metrics = atCompletion
    ? calculateWeeklyReport(
        week,
        planSessions,
        data.activities,
        data.journals,
        data.logicalActivities,
        sourceWeek,
      )
    : null;
  const recordedDistances = metrics
    ? new Map(
        metrics.contributions.flatMap((entry) =>
          entry.session
            ? [
                [
                  entry.session.id,
                  formatRecordedMiles(entry.miles) +
                    (entry.incomplete && entry.miles !== null
                      ? " (partial)"
                      : ""),
                ] as const,
              ]
            : [],
        ),
      )
    : null;
  const longRuns =
    metrics?.contributions.filter((entry) => entry.session?.kind === "long") ??
    [];
  const hasRecordedLongRun = longRuns.some((entry) => entry.miles !== null);
  const incompleteLongRun = longRuns.some((entry) => entry.incomplete);
  const observations =
    state === "current" || atCompletion
      ? buildObservations(
          week,
          planSessions,
          data.activities,
          data.journals,
          data.logicalActivities,
          sourceWeek,
        )
      : null;
  const adherence = metrics && mileageAdherence(metrics);
  const planned = throughToday ?? weekSummary?.planned;
  return (
    <div className="screen">
      <header className="page-header">
        <div>
          <p className="eyebrow">Review without prescription</p>
          <h2>Weekly review</h2>
          <p>
            Completion and mileage are measured separately. Extra miles never
            erase a missed core session.
          </p>
        </div>
        {weekSelector}
      </header>
      {planned ? (
        <section aria-label="Week summary">
          <h3>
            {atCompletion
              ? "Completed week"
              : throughToday
                ? "Current week"
                : "Upcoming week"}
          </h3>
          <div className="metrics-panel">
            <Metric
              label={
                throughToday ? "Core planned through today" : "Core planned"
              }
              value={mileage(planned.core)}
            />
            <Metric
              label={
                throughToday
                  ? "Flexible planned through today"
                  : "Flexible planned"
              }
              value={mileage(planned.flexible)}
              detail="Excluded from core"
            />
            {current && throughToday && (
              <>
                <Metric
                  label="Core complete through today"
                  value={`${throughToday.coreCompleted} of ${throughToday.coreTotal}`}
                />
                <Metric
                  label="Sessions scheduled later"
                  value={current.remaining}
                />
              </>
            )}
            {metrics && (
              <>
                <Metric
                  label="Actual"
                  value={
                    metrics.hasMissingDistance && !metrics.hasRecordedDistance
                      ? "Distance unknown"
                      : metrics.hasMissingDistance
                        ? formatMiles(metrics.actualMiles) + " (partial)"
                        : formatAggregateMiles(metrics.actualMiles)
                  }
                  detail={
                    metrics.hasMissingDistance
                      ? "Missing run distance · Adherence unavailable"
                      : adherence === null
                        ? "Core mileage is ranged or unknown"
                        : `${Math.round(adherence * 100)}% mileage adherence`
                  }
                />
                <Metric
                  label="Core complete"
                  value={
                    metrics.coreCompletionRate === null
                      ? "—"
                      : `${Math.round(metrics.coreCompletionRate * 100)}%`
                  }
                  detail={`${metrics.coreCompleted} of ${metrics.coreTotal}`}
                />
                <Metric
                  label="Long run"
                  value={
                    hasRecordedLongRun
                      ? formatRecordedMiles(metrics.longRunMiles)
                      : "—"
                  }
                  detail={
                    incompleteLongRun
                      ? "Missing long-run distance"
                      : hasRecordedLongRun
                        ? "Longest recorded distance"
                        : "No distance recorded"
                  }
                />
                <Metric label="Run days" value={metrics.runDays} />
              </>
            )}
          </div>
        </section>
      ) : (
        <p>No scheduled sessions for this week.</p>
      )}
      {weekSummary && (
        <div className="review-summary-grid">
          <section className="panel outcome-panel">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Plan outcomes</p>
                <h2>Session status</h2>
              </div>
              <ListTree size={20} />
            </div>
            {(throughToday || atCompletion) && (
              <div className="outcome-bar" aria-label="Session outcomes">
                {training.filter(hasOutcome).map((session) => (
                  <span
                    key={session.id}
                    className={`outcome-${session.status}`}
                    title={`${session.title}: ${session.status}`}
                  />
                ))}
              </div>
            )}
            <table className="data-table compact-table">
              <thead>
                <tr>
                  <th>Session</th>
                  <th>Planned</th>
                  {recordedDistances && <th>Recorded distance</th>}
                  <th>Outcome</th>
                </tr>
              </thead>
              <tbody>
                {training.map((session) => (
                  <tr key={session.id}>
                    <td>
                      {session.title}
                      {session.kind === "long" && <small>Long run</small>}
                      {session.flexible && <small>Flexible</small>}
                      <SessionInstructions
                        session={session}
                        source={projectedSessions.get(session.id)?.source}
                        references={
                          activeProjection?.sourcePlan?.paceReferences
                        }
                      />
                    </td>
                    <td>
                      {formatSessionPrescription(
                        session.plannedDistanceMiles,
                        session.plannedDistance,
                        session.plannedDuration,
                      )}
                    </td>
                    {recordedDistances && (
                      <td>
                        {recordedDistances.get(session.id) ??
                          formatRecordedMiles(null)}
                      </td>
                    )}
                    <td>
                      {hasOutcome(session) ? (
                        <StatusBadge status={session.status} />
                      ) : throughToday ? (
                        "Scheduled later"
                      ) : (
                        "Planned"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          {observations && (
            <section className="panel observation-panel">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">Deterministic review</p>
                  <h2>Observations</h2>
                </div>
                <Info size={20} />
              </div>
              {observations.length === 0 ? (
                <div className="empty-observation">
                  <CheckCircle2 size={22} />
                  <div>
                    <strong>No observation rules triggered</strong>
                    <span>
                      Missing entries are not treated as healthy values.
                    </span>
                  </div>
                </div>
              ) : (
                <div className="observation-list">
                  {observations.map((observation) => (
                    <details key={observation.id}>
                      <summary>
                        <AlertCircle size={18} />
                        <span>
                          <strong>{observation.title}</strong>
                          <small>{observation.summary}</small>
                        </span>
                      </summary>
                      <div className="evidence">
                        <h4>Why this appeared</h4>
                        {observation.evidence.map((item) => (
                          <p key={item.label}>
                            <strong>{item.label}:</strong> {item.detail}
                          </p>
                        ))}
                        <h4>Missing data</h4>
                        <p>
                          {observation.missingData.length
                            ? observation.missingData.join(" ")
                            : "None for this rule."}
                        </p>
                      </div>
                    </details>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}
      {observations && (
        <p className="medical-note">
          These observations explain recorded patterns. They do not diagnose
          injury, prescribe treatment, or change the plan.
        </p>
      )}
    </div>
  );
}
