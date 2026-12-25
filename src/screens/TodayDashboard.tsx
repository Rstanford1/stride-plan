import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useAppData } from "../data/app-context";
import type { PlannedSession, JournalEntry } from "../domain/types";
import {
  formatDate,
  formatPrescription,
  formatRecordedMiles,
} from "../utils/format";
import { formatDuration } from "../domain/run-entry";
import { useLocalDate } from "../utils/use-local-date";
import { Modal } from "../components/Modal";
import {
  RunEntryWorkflow,
  type RunEntryAssignment,
} from "../components/RunEntryWorkflow";
import { StatusBadge } from "../components/StatusBadge";
import { TodayWeekProgress } from "../components/TodayWeekProgress";
import {
  journalForSession,
  logicalActivityCredits,
  logicalSessionStatus,
  type LogicalActivityCredit,
} from "../domain/logical-activity-accounting";
import type {
  LogicalActivityState,
  RecordedValues,
} from "../domain/logical-activity";
import type { TrainingPlan } from "../domain/training-plan-contract";
import type { ProjectedSession } from "../domain/active-plan-projection";
import {
  StructuredWorkout,
  SessionTargets,
  StructuredWorkoutSummary,
} from "../components/StructuredWorkout";

export function isoDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function addDays(value: string, amount: number): string {
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + amount);
  return isoDate(date);
}
export function weekDates(value: string): string[] {
  const date = new Date(`${value}T12:00:00`);
  const start = addDays(value, date.getDay() === 0 ? -6 : 1 - date.getDay());
  return Array.from({ length: 7 }, (_, index) => addDays(start, index));
}

function recordedSummary(
  distance: number | null | undefined,
  duration: number | null | undefined,
): string {
  const miles =
    distance == null ? "Distance unavailable" : formatRecordedMiles(distance);
  const time =
    duration == null ? "Duration unavailable" : formatDuration(duration);
  return `Recorded: ${miles} · ${time}`;
}

const confirmationFocusDelay = 60 * 60 * 1000;

function nextWorkoutAttention(
  sessions: PlannedSession[],
  date: string,
  state: LogicalActivityState | undefined,
) {
  const indexBySession = new Map(
    sessions.map((item, index) => [item.id, index]),
  );
  let confirmed: { index: number; at: number; eventId: string } | undefined;
  for (const activity of state?.activities ?? []) {
    const version = activity.versions.at(-1);
    if (
      version?.assignedDate !== date ||
      !version.plannedSessionId ||
      version.recorded.outcome === "unplanned"
    )
      continue;
    const index = indexBySession.get(version.plannedSessionId);
    const at = Date.parse(activity.confirmed.confirmedAt);
    if (index === undefined || !Number.isFinite(at)) continue;
    if (!confirmed || at > confirmed.at) {
      confirmed = {
        index,
        at,
        eventId: activity.confirmed.confirmationEventId,
      };
    }
  }
  if (!confirmed) return;
  const eligible = (session: PlannedSession) =>
    (session.status === "planned" || session.status === "moved") &&
    session.kind !== "rest";
  const next =
    sessions.slice(confirmed.index + 1).find(eligible) ??
    sessions.find(eligible);
  if (!next) return;
  return {
    key: `${confirmed.eventId}:${next.id}`,
    deadline: confirmed.at + confirmationFocusDelay,
    before: sessions[confirmed.index].id,
    after: next.id,
  };
}

function RecordedFeedback({
  recorded,
  shoeNames,
}: {
  recorded: RecordedValues;
  shoeNames: ReadonlyMap<string, string>;
}) {
  const effort = recorded.fitReview
    ? recorded.fitReview.rpe
    : recorded.manualEntry?.rpe;
  return (
    <div className="f2-recorded-feedback">
      <dl>
        <div>
          <dt>Average heart rate</dt>
          <dd>
            {recorded.averageHr === null
              ? "Not recorded"
              : `${recorded.averageHr} bpm`}
          </dd>
        </div>
        <div>
          <dt>Effort (RPE)</dt>
          <dd>{effort == null ? "Not recorded" : `${effort}/10`}</dd>
        </div>
        <div>
          <dt>Shoes</dt>
          <dd>
            {recorded.shoeAllocations.length > 0
              ? recorded.shoeAllocations
                  .map(
                    (allocation) =>
                      `${shoeNames.get(allocation.shoeId) ?? "Historical shoe"} · ${formatRecordedMiles(allocation.distanceMiles)}`,
                  )
                  .join(", ")
              : "Not recorded"}
          </dd>
        </div>
      </dl>
      {recorded.replacementDescription && (
        <p>
          <strong>Workout change</strong> · {recorded.replacementDescription}
        </p>
      )}
      {recorded.note && (
        <p>
          <strong>Note</strong> · {recorded.note}
        </p>
      )}
    </div>
  );
}

function WorkoutCard({
  session,
  journal,
  confirmedActivities = [],
  shoeNames,
  past,
  onLog,
  onOpenActivity,
  analysisRecordingIds,
  projected,
  historical = false,
  moveSession,
  sourcePlan,
  autoExpanded,
  onManualDetail,
}: {
  session: PlannedSession;
  journal?: JournalEntry;
  confirmedActivities?: LogicalActivityCredit[];
  shoeNames: ReadonlyMap<string, string>;
  past: boolean;
  onLog: () => void;
  onOpenActivity?: (id: string, openAnalysis?: boolean) => void;
  analysisRecordingIds: ReadonlySet<string>;
  projected?: ProjectedSession;
  historical?: boolean;
  sourcePlan?: TrainingPlan | null;
  moveSession?: (id: string, date: string) => string | null;
  autoExpanded?: boolean;
  onManualDetail?: () => void;
}) {
  const [expansionChoice, setExpansionChoice] = useState<{
    expanded: boolean;
    confirmed: boolean;
  }>();
  const [moveDate, setMoveDate] = useState(session.scheduledDate);
  const [moveMessage, setMoveMessage] = useState("");
  const hasConfirmedResults = confirmedActivities.length > 0;
  function viewActivity(activity: LogicalActivityCredit, index?: number) {
    if (!onOpenActivity) return null;
    const label =
      index === undefined ? "View activity" : `View activity ${index + 1}`;
    return (
      <>
        <button
          type="button"
          className="button secondary"
          aria-label={`${label} for ${session.title}`}
          onClick={() => onOpenActivity(activity.logicalActivityId)}
        >
          {label}
        </button>
        {activity.fitActivityIds.some((id) => analysisRecordingIds.has(id)) && (
          <button
            type="button"
            className="button secondary"
            aria-label={`Full Analysis for ${session.title}${index === undefined ? "" : " activity " + (index + 1)}`}
            onClick={() => onOpenActivity(activity.logicalActivityId, true)}
          >
            Full Analysis
          </button>
        )}
      </>
    );
  }

  const expanded =
    expansionChoice?.confirmed === hasConfirmedResults
      ? expansionChoice.expanded
      : (autoExpanded ?? (!historical && hasConfirmedResults));
  const canEditJournal = !historical && (!hasConfirmedResults || !!journal);
  const instructionRevision = session.revisions.find(
    (revision) => revision.field === "instructions",
  );
  const originalInstructions = projected?.source
    ? projected.source.coachText.join("\n")
    : instructionRevision
      ? typeof instructionRevision.from === "string"
        ? instructionRevision.from
        : undefined
      : session.instructions;
  if (session.kind === "rest")
    return (
      <section className="primary-panel f2-card">
        <h2>{historical ? "Historical rest day" : "Rest day"}</h2>
        {historical && <p>Historical</p>}
        <p>{originalInstructions || "Rest is planned for this day."}</p>
        {instructionRevision && session.instructions && (
          <p>Revised instructions: {session.instructions}</p>
        )}
      </section>
    );
  const planDetails = expanded ? (
    <>
      <SessionTargets
        items={projected?.source?.targets}
        references={sourcePlan?.paceReferences}
      />
      {projected?.source?.workout && (
        <StructuredWorkout
          workout={projected.source.workout}
          references={sourcePlan?.paceReferences}
        />
      )}
      {projected?.sourcePlanId && (
        <p>
          Source plan: {projected.sourcePlanId} · version{" "}
          {projected.sourceVersionId}
        </p>
      )}
      {projected?.source &&
        sourcePlan?.progressions
          .filter((item) => item.workoutSessionId === projected.sourceSessionId)
          .map((item) => (
            <div key={item.id}>
              <strong>Progression ({item.scope})</strong>
              {item.coachText.map((text, i) => (
                <p key={i}>{text}</p>
              ))}
              {item.parameters?.paceIncrement && (
                <p>
                  Pace increment: {item.parameters.paceIncrement.value}{" "}
                  {item.parameters.paceIncrement.unit}
                </p>
              )}
              {item.parameters?.quantityIncrement && (
                <p>
                  Quantity increment: {item.parameters.quantityIncrement.value}{" "}
                  {item.parameters.quantityIncrement.unit}
                </p>
              )}
            </div>
          ))}
      {projected?.source && sourcePlan && (
        <p>
          Plan sources:{" "}
          {sourcePlan.sources
            .map((source) =>
              source.kind === "authored" ? "Authored source" : source.fileName,
            )
            .join(", ")}
        </p>
      )}
      {projected?.role === "double" && (
        <p>
          Linked to primary session:{" "}
          {sourcePlan?.weeks
            .flatMap((week) => week.days)
            .flatMap((day) => day.sessions)
            .find((item) => item.id === projected.primarySessionId)?.title ??
            "Unavailable"}
        </p>
      )}
      <p>Original instructions: {originalInstructions || "Not available."}</p>
      {instructionRevision && (
        <p>Revised instructions: {session.instructions || "Not available."}</p>
      )}
    </>
  ) : null;
  return (
    <section
      className={
        projected?.role === "double" && !expanded && !hasConfirmedResults
          ? "primary-panel f2-card f2-linked-collapsed"
          : "primary-panel f2-card"
      }
    >
      <div className="session-heading">
        <div>
          <span className="session-kind">
            {session.kind} · {session.flexible ? "Flexible" : "Core"}
            {projected?.source?.priorityClass === "supporting"
              ? " · Supporting"
              : projected?.source?.priorityClass === "priority"
                ? " · Priority"
                : ""}
            {projected?.source?.participation === "optional"
              ? " · Optional"
              : ""}
            {projected?.role === "double"
              ? " · Linked double"
              : projected?.role === "independent"
                ? " · Independent"
                : ""}
            {historical
              ? " · Historical"
              : projected && !projected.source
                ? " · Legacy"
                : ""}
          </span>
          <h2>{session.title}</h2>
        </div>
        {historical ? (
          <div>
            <span className="status">Historical</span>
            {session.status !== "planned" && (
              <StatusBadge status={session.status} />
            )}
          </div>
        ) : (
          <StatusBadge status={session.status} />
        )}
      </div>
      <p className="f2-workout-prescription">
        <strong>
          {session.plannedDistanceMiles === null && !session.plannedDistance
            ? "Distance not prescribed"
            : `${formatPrescription(session.plannedDistanceMiles, session.plannedDistance)} planned`}
          {session.plannedDuration && (
            <> · {formatPrescription(null, session.plannedDuration)} duration</>
          )}
        </strong>
        {session.guidance && <> · {session.guidance}</>}
      </p>
      {!hasConfirmedResults && projected?.source?.workout && (
        <StructuredWorkoutSummary
          workout={projected.source.workout}
          references={sourcePlan?.paceReferences}
        />
      )}
      {session.revisions.length > 0 && <p>Plan or outcome revised</p>}
      {confirmedActivities.map((activity, index) => (
        <div key={activity.logicalActivityId}>
          <p>
            {recordedSummary(
              activity.recorded.distanceMiles,
              activity.recorded.durationSeconds,
            )}
          </p>
          {expanded && (
            <RecordedFeedback
              recorded={activity.recorded}
              shoeNames={shoeNames}
            />
          )}
          {confirmedActivities.length > 1 && viewActivity(activity, index)}
        </div>
      ))}
      {!hasConfirmedResults && journal && (
        <p>
          {recordedSummary(
            journal.actualDistanceMiles,
            journal.durationSeconds,
          )}
        </p>
      )}
      {!hasConfirmedResults &&
        !journal &&
        !historical &&
        past &&
        session.status !== "completed" &&
        session.status !== "modified" && (
          <p>No result recorded for this day.</p>
        )}
      <div className="button-row">
        <button
          type="button"
          className="button secondary"
          aria-expanded={expanded}
          onClick={() => {
            onManualDetail?.();
            setExpansionChoice({
              expanded: !expanded,
              confirmed: hasConfirmedResults,
            });
          }}
        >
          {expanded ? "Collapse" : "Expand"} {session.title}
        </button>
        {confirmedActivities.length === 1 &&
          viewActivity(confirmedActivities[0])}
        {canEditJournal && (
          <button
            type="button"
            className={journal ? "button secondary" : "button primary"}
            onClick={onLog}
          >
            {journal ? "Update entry" : "Log this run"}
          </button>
        )}
      </div>
      {expanded && (
        <div
          className="instruction"
          onFocusCapture={onManualDetail}
          onPointerDownCapture={onManualDetail}
        >
          {session.originalDate !== session.scheduledDate && (
            <p>
              Scheduled: {formatDate(session.scheduledDate)} · Original date:{" "}
              {formatDate(session.originalDate)}
            </p>
          )}
          {projected?.originalDuration && (
            <p>
              Original duration:{" "}
              {formatPrescription(null, projected.originalDuration)}
            </p>
          )}
          {hasConfirmedResults && projected?.source?.workout ? (
            <details>
              <summary>Original workout details</summary>
              {planDetails}
            </details>
          ) : (
            planDetails
          )}
          <p>
            Original prescription:{" "}
            {formatPrescription(
              session.originalDistanceMiles,
              session.originalDistance,
            )}{" "}
            on {formatDate(session.originalDate)}
          </p>
          {projected?.source &&
            moveSession &&
            !historical &&
            !hasConfirmedResults && (
              <div>
                <label>
                  Move {session.title}{" "}
                  <input
                    type="date"
                    value={moveDate}
                    onChange={(event) => setMoveDate(event.target.value)}
                  />
                </label>{" "}
                <button
                  type="button"
                  className="button secondary"
                  disabled={!moveDate || moveDate === session.scheduledDate}
                  onClick={() => {
                    const error = moveSession(session.id, moveDate);
                    setMoveMessage(error ?? "Move requested.");
                  }}
                >
                  Move session
                </button>
                {moveMessage && <p role="status">{moveMessage}</p>}
              </div>
            )}
        </div>
      )}
    </section>
  );
}

export function TodayDashboard({
  openPlan,
  openActivityReview,
  openConfirmedActivity,
}: {
  openActivityReview: (activityId: string) => void;
  openPlan: () => void;
  openConfirmedActivity?: (id: string, openAnalysis?: boolean) => void;
}) {
  const { data, activePlan, activeProjection, moveSession } = useAppData();
  const confirmed = logicalActivityCredits(data.logicalActivities);
  const analysisRecordingIds = new Set(
    data.fitSourceActivities.map(({ id }) => id),
  );
  const shoeNames = new Map(data.shoes.map((shoe) => [shoe.id, shoe.name]));
  const confirmedBySession = new Map<string, LogicalActivityCredit[]>();
  for (const credit of confirmed) {
    if (credit.plannedSessionId === null) continue;
    const linked = confirmedBySession.get(credit.plannedSessionId);
    if (linked) linked.push(credit);
    else confirmedBySession.set(credit.plannedSessionId, [credit]);
  }
  const sourceDays = activeProjection?.days ?? [];
  const localDate = useLocalDate();
  const today = isoDate(localDate);
  const [selectedDate, setSelectedDate] = useState(today);
  const [displayedWeek, setDisplayedWeek] = useState(today);
  const [editing, setEditing] = useState<RunEntryAssignment | null>(null);
  const [manualAttention, setManualAttention] = useState<string>();
  const [activeAttention, setActiveAttention] = useState<string>();
  const otherActivities = confirmed.filter(
    (activity) =>
      activity.assignedDate === selectedDate &&
      activity.plannedSessionId === null,
  );
  const dates = weekDates(displayedWeek);
  const projectedSessions = activeProjection
    ? [
        ...sourceDays.flatMap((day) => day.sessions),
        ...activeProjection.legacySessions,
      ]
    : [];
  const projectedById = new Map(
    projectedSessions.map((item) => [item.id, item]),
  );
  const visibleSessions = activeProjection
    ? projectedSessions.flatMap((item) => {
        const session = data.sessions.find(
          (candidate) => candidate.id === item.id,
        );
        return session
          ? [
              {
                ...session,
                status: logicalSessionStatus(
                  session.id,
                  session.status,
                  data.logicalActivities,
                ),
              },
            ]
          : [];
      })
    : data.sessions
        .filter((item) => !item.retiredAt)
        .map((session) => ({
          ...session,
          status: logicalSessionStatus(
            session.id,
            session.status,
            data.logicalActivities,
          ),
        }));
  const selectedSessions = visibleSessions.filter(
    (item) => item.scheduledDate === selectedDate,
  );
  const sessions: PlannedSession[] = [];
  const placed = new Set<string>();
  for (const item of selectedSessions) {
    const projected = projectedById.get(item.id);
    if (
      projected?.role === "double" &&
      selectedSessions.some((candidate) => {
        const parent = projectedById.get(candidate.id);
        return (
          parent?.sourceSessionId === projected.primarySessionId &&
          parent.sourceDayId === projected.sourceDayId &&
          parent.sourcePlanId === projected.sourcePlanId &&
          parent.sourceVersionId === projected.sourceVersionId
        );
      })
    )
      continue;
    if (!placed.has(item.id)) {
      sessions.push(item);
      placed.add(item.id);
    }
    if (projected?.role === "main")
      for (const candidate of selectedSessions) {
        const linked = projectedById.get(candidate.id);
        if (
          linked?.role === "double" &&
          linked.primarySessionId === projected.sourceSessionId &&
          linked.sourceDayId === projected.sourceDayId &&
          !placed.has(candidate.id)
        ) {
          sessions.push(candidate);
          placed.add(candidate.id);
        }
      }
  }
  const attention =
    selectedDate === today
      ? nextWorkoutAttention(sessions, today, data.logicalActivities)
      : undefined;
  const attentionKey = attention?.key;
  const deadline = attention?.deadline;
  useEffect(() => {
    if (
      !attentionKey ||
      deadline === undefined ||
      editing ||
      manualAttention === attentionKey
    )
      return;
    let timer: number | undefined;
    function advance() {
      if (deadline === undefined) return;
      const remaining = deadline - Date.now();
      if (remaining <= 0) setActiveAttention(attentionKey);
      else
        timer = window.setTimeout(
          advance,
          Math.min(remaining, confirmationFocusDelay),
        );
    }
    advance();
    return () => window.clearTimeout(timer);
  }, [attentionKey, deadline, editing, manualAttention]);
  const automaticDetail =
    attention?.key === activeAttention ? attention : undefined;

  const historical = (activeProjection?.historicalSessions ?? [])
    .filter((item) => item.scheduledDate === selectedDate)
    .flatMap((item) => {
      const session = data.sessions.find(
        (candidate) => candidate.id === item.id,
      );
      return session
        ? [
            {
              session: {
                ...session,
                status: logicalSessionStatus(
                  session.id,
                  session.status,
                  data.logicalActivities,
                ),
              },
              projected: item,
            },
          ]
        : [];
    });
  const sourceDay = sourceDays.find((day) => day.originalDate === selectedDate);
  const sourceWeek =
    !activePlan || selectedDate >= activePlan.effectiveDate
      ? activeProjection?.sourcePlan?.weeks.find(
          (week) =>
            selectedDate >= week.startDate && selectedDate <= week.endDate,
        )
      : undefined;
  const selectedWeek = weekDates(selectedDate);

  const next = visibleSessions
    .filter(
      (item) =>
        !item.retiredAt &&
        item.scheduledDate > selectedDate &&
        item.kind !== "rest",
    )
    .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))[0];
  function selectDate(date: string) {
    setSelectedDate(date);
    setDisplayedWeek(date);
  }
  function resetToday() {
    const current = isoDate(new Date());
    selectDate(current);
  }
  return (
    <div className="screen today-screen">
      <header className="page-header">
        <div>
          <p className="eyebrow">
            {formatDate(selectedDate, {
              weekday: "long",
              month: "long",
              day: "numeric",
              year: "numeric",
            })}
          </p>
          <h1>
            {selectedDate === today
              ? "Today"
              : formatDate(selectedDate, {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                })}
          </h1>
        </div>
        <div className="f2-day-actions">
          <button
            type="button"
            className="button secondary"
            onClick={() => setEditing({ unplannedDate: selectedDate })}
          >
            Log unplanned run
          </button>
          <button
            type="button"
            className="button secondary"
            onClick={resetToday}
          >
            Today
          </button>
        </div>
      </header>
      <div className="f2-week-controls">
        <button
          type="button"
          className="icon-button"
          aria-label="Previous week"
          onClick={() => setDisplayedWeek(addDays(displayedWeek, -7))}
        >
          <ChevronLeft size={19} />
        </button>
        <span>
          {formatDate(dates[0])} – {formatDate(dates[6], { year: "numeric" })}
        </span>
        <button
          type="button"
          className="icon-button"
          aria-label="Next week"
          onClick={() => setDisplayedWeek(addDays(displayedWeek, 7))}
        >
          <ChevronRight size={19} />
        </button>
      </div>
      <nav className="week-date-picker f2-date-picker" aria-label="Week dates">
        {dates.map((date) => {
          const daySessions = visibleSessions.filter(
            (item) => !item.retiredAt && item.scheduledDate === date,
          );
          const recorded = daySessions.some(
            (session) =>
              !!journalForSession(data, session.id) ||
              confirmedBySession.has(session.id),
          );
          return (
            <button
              key={date}
              type="button"
              aria-label={`${formatDate(date, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}${date === today ? ", today" : ""}`}
              aria-current={date === selectedDate ? "date" : undefined}
              className={`${date === selectedDate ? "selected" : ""} ${date === today ? "literal-today" : ""}`}
              onClick={() => selectDate(date)}
            >
              <span>
                {new Date(`${date}T12:00:00`).toLocaleDateString("en-US", {
                  weekday: "short",
                })}
              </span>
              <strong>{new Date(`${date}T12:00:00`).getDate()}</strong>
              <small>
                {daySessions.length === 0
                  ? sourceDays.find((day) => day.originalDate === date)
                      ?.kind === "rest"
                    ? "Rest"
                    : sourceDays.find((day) => day.originalDate === date)
                          ?.kind === "unspecified"
                      ? "Unspecified"
                      : "—"
                  : daySessions.every((s) => s.kind === "rest")
                    ? "Rest"
                    : recorded
                      ? "Recorded"
                      : daySessions.length > 1
                        ? `${daySessions.length} sessions`
                        : formatPrescription(
                            daySessions[0].plannedDistanceMiles,
                            daySessions[0].plannedDistance,
                          )}
              </small>
            </button>
          );
        })}
      </nav>
      <section className="f2-cards" aria-label="Daily plan">
        {sessions.length > 0 && sourceDay && sourceDay.kind !== "training" && (
          <p className="f2-source-day-note">
            The source classifies this date as{" "}
            {sourceDay.kind === "rest" ? "Rest" : "unspecified"}; the session
            shown here was scheduled onto it.
          </p>
        )}
        {sessions.length ? (
          sessions.map((session) => (
            <WorkoutCard
              key={session.id}
              session={session}
              journal={journalForSession(data, session.id)}
              confirmedActivities={confirmedBySession.get(session.id)}
              shoeNames={shoeNames}
              autoExpanded={
                automaticDetail?.before === session.id
                  ? false
                  : automaticDetail?.after === session.id
                    ? true
                    : undefined
              }
              onManualDetail={
                attentionKey
                  ? () => setManualAttention(attentionKey)
                  : undefined
              }
              onOpenActivity={openConfirmedActivity}
              analysisRecordingIds={analysisRecordingIds}
              past={selectedDate < today}
              onLog={() => setEditing({ session })}
              projected={projectedById.get(session.id)}
              moveSession={moveSession}
              sourcePlan={activeProjection?.sourcePlan}
            />
          ))
        ) : sourceDay?.kind === "rest" ? (
          <section className="primary-panel f2-card">
            <h2>Rest day</h2>
            {sourceDay.coachText.length ? (
              sourceDay.coachText.map((line, index) => (
                <p key={index}>{line}</p>
              ))
            ) : (
              <p>The active plan prescribes Rest for this date.</p>
            )}
          </section>
        ) : sourceDay?.kind === "unspecified" ? (
          <section className="primary-panel f2-card">
            <h2>Unspecified day</h2>
            {sourceDay.coachText.length ? (
              sourceDay.coachText.map((line, index) => (
                <p key={index}>{line}</p>
              ))
            ) : (
              <p>The source does not classify this date as training or Rest.</p>
            )}
          </section>
        ) : (
          <section className="primary-panel f2-card">
            <h2>No planned session</h2>
            <p>No prescription is available for this date.</p>
            <button
              type="button"
              className="button secondary"
              onClick={openPlan}
            >
              View plan
            </button>
          </section>
        )}
      </section>
      {historical.length > 0 && (
        <section aria-label="Historical sessions">
          <h2>Historical sessions</h2>
          {historical.map(({ session, projected }) => (
            <WorkoutCard
              key={session.id}
              session={session}
              projected={projected}
              historical
              past={selectedDate < today}
              journal={journalForSession(data, session.id)}
              confirmedActivities={confirmedBySession.get(session.id)}
              shoeNames={shoeNames}
              onOpenActivity={openConfirmedActivity}
              analysisRecordingIds={analysisRecordingIds}
              onLog={() => {}}
            />
          ))}
        </section>
      )}
      {otherActivities.length > 0 && (
        <section
          className="primary-panel f2-card"
          aria-label="Other activities"
        >
          <h2>Other activities</h2>
          <ul className="f2-other-activity-list">
            {otherActivities.map((activity, index) => (
              <li key={activity.logicalActivityId}>
                <div className="button-row">
                  <span>
                    {recordedSummary(
                      activity.recorded.distanceMiles,
                      activity.recorded.durationSeconds,
                    )}
                  </span>
                  {openConfirmedActivity && (
                    <button
                      type="button"
                      className="button secondary"
                      aria-label={
                        otherActivities.length === 1
                          ? "View other activity"
                          : `View other activity ${index + 1}`
                      }
                      onClick={() =>
                        openConfirmedActivity(activity.logicalActivityId)
                      }
                    >
                      View activity
                    </button>
                  )}
                  {openConfirmedActivity &&
                    activity.fitActivityIds.some((id) =>
                      analysisRecordingIds.has(id),
                    ) && (
                      <button
                        type="button"
                        className="button secondary"
                        aria-label={
                          otherActivities.length === 1
                            ? "Full Analysis for other activity"
                            : `Full Analysis for other activity ${index + 1}`
                        }
                        onClick={() =>
                          openConfirmedActivity(
                            activity.logicalActivityId,
                            true,
                          )
                        }
                      >
                        Full Analysis
                      </button>
                    )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <TodayWeekProgress
        start={sourceWeek?.startDate ?? selectedWeek[0]}
        end={sourceWeek?.endDate ?? selectedWeek[6]}
        hasSourceWeek={sourceWeek !== undefined}
        sessions={visibleSessions}
        confirmed={confirmed}
        today={localDate}
      />
      {next && (
        <p className="f2-next">
          Next scheduled · {formatDate(next.scheduledDate)} · {next.title}{" "}
          <button
            type="button"
            className="text-button"
            onClick={() => selectDate(next.scheduledDate)}
          >
            View session
          </button>
        </p>
      )}
      {editing && (
        <Modal
          title={
            editing.session
              ? `${formatDate(editing.session.scheduledDate)} · ${editing.session.title}`
              : `Unplanned run · ${formatDate(editing.unplannedDate)}`
          }
          onClose={() => setEditing(null)}
        >
          <RunEntryWorkflow
            {...editing}
            initialMethod="manual"
            onReviewImported={openActivityReview}
            onSaved={() => setEditing(null)}
            onCancel={() => setEditing(null)}
          />
        </Modal>
      )}
    </div>
  );
}
