import { SessionHistoryLinks } from "./SessionHistoryLinks";
import type { LogicalActivityCredit } from "../domain/logical-activity-accounting";
import { formatDate, formatRecordedMiles } from "../utils/format";

export interface LongRunSession {
  id: string;
  title: string;
  scheduledDate: string;
  miles: number | null;
}

export function LongRunSessions({
  longRuns,
  recordedLongRun,
  confirmed,
  openConfirmedActivity,
}: {
  longRuns: LongRunSession[];
  recordedLongRun: number | null;
  confirmed: LogicalActivityCredit[];
  openConfirmedActivity?: (id: string) => void;
}) {
  const tied =
    recordedLongRun !== null &&
    longRuns.filter((run) => run.miles === recordedLongRun).length > 1;
  return (
    <ul className="analytics-sessions">
      {longRuns.map((run) => (
        <li key={run.id}>
          <strong>{run.title}</strong> · Scheduled{" "}
          <time dateTime={run.scheduledDate}>
            {formatDate(run.scheduledDate, { year: "numeric" })}
          </time>{" "}
          · {formatRecordedMiles(run.miles)}{" "}
          {run.miles !== null && run.miles === recordedLongRun && (
            <strong> · {tied ? "Tied for longest" : "Longest"}</strong>
          )}
          <SessionHistoryLinks
            sessionId={run.id}
            confirmed={confirmed}
            openConfirmedActivity={openConfirmedActivity}
          />
        </li>
      ))}
    </ul>
  );
}
