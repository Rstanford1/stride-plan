import { Metric } from "./Metric";
import {
  confirmedMileageWithin,
  type LogicalActivityCredit,
} from "../domain/logical-activity-accounting";
import { summarizeScheduleWeek } from "../domain/schedule-week";
import type { PlannedSession } from "../domain/types";
import {
  formatAggregateMiles,
  formatDate,
  formatMileageRange,
} from "../utils/format";

export function TodayWeekProgress({
  start,
  end,
  hasSourceWeek,
  sessions,
  confirmed,
  today,
}: {
  start: string;
  end: string;
  hasSourceWeek: boolean;
  sessions: PlannedSession[];
  confirmed: LogicalActivityCredit[];
  today: Date;
}) {
  const scheduled = sessions.filter(
    (session) =>
      !session.retiredAt &&
      session.scheduledDate >= start &&
      session.scheduledDate <= end,
  );
  const plan =
    hasSourceWeek || scheduled.length > 0
      ? summarizeScheduleWeek({ start, end }, scheduled, today)
      : null;
  const due = plan && "throughToday" in plan ? plan.throughToday : null;
  const remaining = plan && "remaining" in plan ? plan.remaining : null;
  const actual = confirmedMileageWithin(confirmed, start, end);
  return (
    <section
      className="primary-panel f2-card f2-week-progress"
      aria-label="Week progress"
    >
      <div className="section-heading">
        <h2>Week progress</h2>
        <span>
          {formatDate(start)} – {formatDate(end, { year: "numeric" })}
        </span>
      </div>
      <div className="metrics-row compact">
        <Metric
          label="Confirmed mileage"
          value={
            actual.miles === null
              ? "Unavailable"
              : formatAggregateMiles(actual.miles)
          }
          detail={
            actual.missingDistance > 0
              ? `${actual.missingDistance} without distance`
              : undefined
          }
        />
        <Metric
          label="Core planned"
          value={plan ? formatMileageRange(plan.planned.core) : "—"}
        />
        <Metric
          label="Flexible planned"
          value={plan ? formatMileageRange(plan.planned.flexible) : "—"}
        />
        <Metric
          label="Due core complete"
          value={
            due
              ? `${due.coreCompleted} of ${due.coreTotal}`
              : plan
                ? "Not due"
                : "—"
          }
        />
        <Metric
          label="Scheduled later"
          value={
            remaining ??
            (plan
              ? scheduled.filter((session) => session.kind !== "rest").length
              : "—")
          }
        />
      </div>
    </section>
  );
}
