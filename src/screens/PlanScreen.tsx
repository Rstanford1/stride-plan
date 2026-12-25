import {
  SessionTargets,
  StructuredWorkout,
} from "../components/StructuredWorkout";
import { ClipboardCheck, History, MoveRight, Pencil, Plus } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { useAppData } from "../data/app-context";
import type { PlannedSession } from "../domain/types";
import {
  formatDate,
  formatMileageRange as summaryMiles,
  formatPrescription,
  formatRecordedMiles,
} from "../utils/format";
import { Modal } from "../components/Modal";
import { PlanEditForm } from "../components/PlanEditForm";
import { RunEntryWorkflow } from "../components/RunEntryWorkflow";
import { StatusBadge } from "../components/StatusBadge";
import { PlanActivationPanel } from "../components/PlanActivationPanel";
import { recordedMilesForSession } from "../domain/metrics";
import { isRearrangedRest } from "../domain/schedule-move";
import { RearrangeWeek } from "./RearrangeWeek";
import type {
  scheduleWeekCalendar,
  ScheduleWeekSummary,
} from "../domain/schedule-week";

import "./PlanScreen.css";

function prescription(
  miles: number | null,
  distance?: PlannedSession["plannedDistance"],
  duration?: PlannedSession["plannedDuration"],
) {
  const parts = [];
  if (distance || miles !== null)
    parts.push(formatPrescription(miles, distance));
  if (duration) parts.push(formatPrescription(null, duration));
  return parts.join(" · ") || "—";
}

export function PlanScreen({
  week,
  maxWeek,
  sessions,
  calendar,
  weekSummary,
  weekSelector,
  onReviewImported,
}: {
  week: number;
  maxWeek: number;
  sessions: PlannedSession[];
  calendar: ReturnType<typeof scheduleWeekCalendar>;
  weekSummary: ScheduleWeekSummary | null;
  weekSelector: ReactNode;
  onReviewImported?: (activityId: string) => void;
}) {
  const { data, activePlan, activeProjection, moveSession } = useAppData();
  const [editing, setEditing] = useState<PlannedSession | null>(null);
  const [creating, setCreating] = useState(false);
  const [moving, setMoving] = useState<PlannedSession | null>(null);
  const [reviewing, setReviewing] = useState<PlannedSession | null>(null);
  const [moveDate, setMoveDate] = useState("");
  const [moveError, setMoveError] = useState("");
  const [rearranging, setRearranging] = useState(false);
  const rearrangeButton = useRef<HTMLButtonElement>(null);
  const sourceWeek = activePlan?.source.weeks.find(
    (item) => item.number === week,
  );
  const { dates: weekDates, bounds } = calendar;
  const sourceDays = new Map(
    (activeProjection?.days ?? []).map((day) => [day.originalDate, day]),
  );
  const projectedSessions = new Map(
    (activeProjection?.days ?? []).flatMap((day) =>
      day.sessions.map((session) => [session.id, session] as const),
    ),
  );
  const orderedDates = [
    ...new Set([
      ...weekDates,
      ...sessions.map((session) => session.scheduledDate),
    ]),
  ].sort();

  if (rearranging) {
    return (
      <div className="screen">
        <RearrangeWeek
          week={week}
          dates={weekDates}
          onClose={() => {
            setRearranging(false);
            requestAnimationFrame(() => rearrangeButton.current?.focus());
          }}
        />
      </div>
    );
  }

  return (
    <div className="screen">
      <header className="page-header">
        <div>
          <p className="eyebrow">{maxWeek}-week plan</p>
          <h2>Weekly plan</h2>
          <p>Changes keep the original prescription and session identity.</p>
        </div>
        <div className="row-actions">
          {bounds && (
            <button
              ref={rearrangeButton}
              className="button secondary"
              onClick={() => setRearranging(true)}
            >
              Rearrange week
            </button>
          )}
          <button
            className="button secondary"
            onClick={() => setCreating(true)}
          >
            <Plus size={17} /> Add session
          </button>
        </div>
      </header>
      <PlanActivationPanel />
      <div className="toolbar">
        {weekSelector}
        <span className="phase-label">{sessions[0]?.phase}</span>
        {weekSummary && (
          <div
            className="toolbar-summary"
            role="group"
            aria-label="Week summary"
          >
            <strong>
              {weekSummary.state === "upcoming"
                ? "Upcoming week"
                : weekSummary.state === "current"
                  ? "Current week"
                  : "Completed week"}
            </strong>
            <div>
              Core planned {summaryMiles(weekSummary.planned.core)} · Flexible
              planned {summaryMiles(weekSummary.planned.flexible)}
            </div>
            {weekSummary.state === "current" && weekSummary.throughToday && (
              <div>
                Planned through today · Core{" "}
                {summaryMiles(weekSummary.throughToday.core)} · Flexible{" "}
                {summaryMiles(weekSummary.throughToday.flexible)}
              </div>
            )}
            {weekSummary.throughToday && (
              <div>
                {weekSummary.throughToday.coreCompleted} of{" "}
                {weekSummary.throughToday.coreTotal} core complete
                {weekSummary.state === "current" ? " through today" : ""}
                {weekSummary.remaining > 0 &&
                  ` · ${weekSummary.remaining} scheduled later`}
              </div>
            )}
          </div>
        )}
      </div>
      <div
        className="plan-table-wrap"
        role="region"
        aria-label="Schedule table"
        tabIndex={0}
      >
        <table className="data-table plan-table training-schedule">
          <caption className="sr-only">Week {week} schedule</caption>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Session</th>
              <th scope="col">Prescription</th>
              <th scope="col">Actual</th>
              <th scope="col">Status</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          {orderedDates.map((date) => {
            const daySessions = sessions.filter(
              (session) => session.scheduledDate === date,
            );
            const inWeek =
              bounds !== null && date >= bounds.start && date <= bounds.end;
            const sourceDay =
              inWeek && sourceWeek ? sourceDays.get(date) : undefined;
            const dayState =
              sourceDay?.kind === "rest"
                ? "Rest"
                : sourceDay?.kind === "unspecified"
                  ? "Unspecified"
                  : undefined;
            return (
              <tbody key={date}>
                {daySessions.length === 0 ? (
                  <tr>
                    <td>
                      <strong>{formatDate(date, { weekday: "short" })}</strong>
                    </td>
                    <td colSpan={5}>
                      <strong>
                        {dayState ??
                          (!inWeek
                            ? "Outside plan dates"
                            : sourceWeek &&
                                activePlan &&
                                date < activePlan.effectiveDate
                              ? "Before plan activation"
                              : "No scheduled session")}
                      </strong>
                      {sourceDay?.coachText.map((line, index) => (
                        <span key={index}>{line}</span>
                      ))}
                    </td>
                  </tr>
                ) : (
                  daySessions.map((session, index) => {
                    const projected = projectedSessions.get(session.id);
                    const source = projected?.source;
                    const references =
                      activeProjection?.sourcePlan?.paceReferences;
                    const original = prescription(
                      session.originalDistanceMiles,
                      session.originalDistance,
                      session.originalDuration,
                    );
                    const scheduled = prescription(
                      session.plannedDistanceMiles,
                      session.plannedDistance,
                      session.plannedDuration,
                    );
                    const originalInstructions =
                      source?.coachText.join("\n") ??
                      session.revisions.find(
                        (revision) => revision.field === "instructions",
                      )?.from;
                    const recordedMiles = recordedMilesForSession(
                      session.id,
                      data.activities,
                      data.journals,
                      data.logicalActivities,
                    );
                    const actual =
                      recordedMiles === null
                        ? "—"
                        : formatRecordedMiles(recordedMiles);
                    return (
                      <tr key={session.id}>
                        <td>
                          <strong>
                            {formatDate(date, { weekday: "short" })}
                          </strong>
                          {session.scheduledDate !== session.originalDate && (
                            <small>
                              Originally {formatDate(session.originalDate)}
                            </small>
                          )}
                          {!inWeek && <small>Outside this week</small>}
                          {index === 0 && dayState && (
                            <small>Source day: {dayState}</small>
                          )}
                          {index === 0 &&
                            sourceDay?.coachText.map((line, lineIndex) => (
                              <small key={lineIndex}>{line}</small>
                            ))}
                        </td>
                        <td>
                          <strong>{session.title}</strong>
                          {session.kind !== "rest" && (
                            <span>
                              {session.kind} ·{" "}
                              {session.flexible ? "Flexible" : "Core"}
                            </span>
                          )}
                          {projected?.role === "double" && (
                            <small>Linked double</small>
                          )}
                          {(session.guidance ||
                            session.instructions ||
                            originalInstructions ||
                            source?.workout ||
                            !!source?.targets?.length) && (
                            <details>
                              <summary>Instructions</summary>
                              <SessionTargets
                                items={source?.targets}
                                references={references}
                              />
                              {session.guidance && <p>{session.guidance}</p>}
                              {typeof originalInstructions === "string" &&
                                originalInstructions !== session.instructions &&
                                originalInstructions && (
                                  <p>
                                    Original instructions:{" "}
                                    {originalInstructions}
                                  </p>
                                )}
                              {session.instructions && (
                                <p>{session.instructions}</p>
                              )}
                              {source?.workout && (
                                <StructuredWorkout
                                  workout={source.workout}
                                  references={references}
                                />
                              )}
                            </details>
                          )}
                        </td>
                        <td>
                          {session.kind !== "rest" && <span>{scheduled}</span>}
                          {original !== scheduled && (
                            <small>Original {original}</small>
                          )}
                        </td>
                        <td>{actual}</td>
                        <td>
                          <StatusBadge status={session.status} />
                          {session.revisions.length > 0 && (
                            <small>Revised</small>
                          )}
                        </td>
                        <td>
                          <div className="row-actions">
                            {session.kind !== "rest" && (
                              <button
                                className="icon-button"
                                aria-label={`Log result for ${session.title} on ${formatDate(session.scheduledDate)}`}
                                title="Log result"
                                onClick={() => setReviewing(session)}
                              >
                                <ClipboardCheck size={17} />
                              </button>
                            )}
                            {!isRearrangedRest(session) && (
                              <>
                                <button
                                  className="icon-button"
                                  aria-label={`Edit ${session.title}`}
                                  onClick={() => setEditing(session)}
                                >
                                  <Pencil size={17} />
                                </button>
                                <button
                                  className="icon-button"
                                  aria-label={`Move ${session.title}`}
                                  onClick={() => {
                                    setMoving(session);
                                    setMoveDate(session.scheduledDate);
                                    setMoveError("");
                                  }}
                                >
                                  <MoveRight size={17} />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            );
          })}
          {orderedDates.length === 0 && (
            <tbody>
              <tr>
                <td colSpan={6}>No scheduled sessions for this week.</td>
              </tr>
            </tbody>
          )}
        </table>
      </div>
      <section className="revision-panel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Traceable changes</p>
            <h2>Revision history</h2>
          </div>
          <History size={20} />
        </div>
        {sessions.flatMap((session) =>
          session.revisions.map((revision) => ({ session, revision })),
        ).length === 0 ? (
          <div className="empty-state">
            <p>No changes in this week.</p>
            <span>
              Moves and edits will appear here with the original value.
            </span>
          </div>
        ) : (
          <ul className="revision-list">
            {sessions.flatMap((session) =>
              session.revisions.map((revision) => (
                <li key={revision.id}>
                  <strong>{session.title}</strong>
                  <span>
                    {revision.field}: {String(revision.from)} →{" "}
                    {String(revision.to)}
                  </span>
                  <small>{revision.reason}</small>
                </li>
              )),
            )}
          </ul>
        )}
      </section>
      {editing && (
        <Modal
          title={`Edit plan · ${editing.title}`}
          onClose={() => setEditing(null)}
        >
          <PlanEditForm
            week={week}
            session={editing}
            onSaved={() => setEditing(null)}
          />
        </Modal>
      )}
      {reviewing && (
        <Modal
          title={`Log result · ${reviewing.title} · ${formatDate(reviewing.scheduledDate)}`}
          onClose={() => setReviewing(null)}
        >
          <RunEntryWorkflow
            session={reviewing}
            onSaved={() => setReviewing(null)}
            onCancel={() => setReviewing(null)}
            initialMethod="manual"
            onReviewImported={onReviewImported}
          />
        </Modal>
      )}
      {creating && (
        <Modal title="Add planned session" onClose={() => setCreating(false)}>
          <PlanEditForm week={week} onSaved={() => setCreating(false)} />
        </Modal>
      )}
      {moving && (
        <Modal title={`Move · ${moving.title}`} onClose={() => setMoving(null)}>
          <form
            className="form-grid"
            onSubmit={(event) => {
              event.preventDefault();
              const error = moveSession(moving.id, moveDate);
              if (error) setMoveError(error);
              else setMoving(null);
            }}
          >
            <p className="full form-explainer">
              Moving this session preserves its identity and does not create a
              skip.
            </p>
            {moveError && (
              <p className="full" role="alert">
                {moveError}
              </p>
            )}
            <label className="full">
              New date
              <input
                type="date"
                value={moveDate}
                onChange={(event) => setMoveDate(event.target.value)}
                required
              />
            </label>
            <div className="form-actions full">
              <button className="button primary">Move session</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
