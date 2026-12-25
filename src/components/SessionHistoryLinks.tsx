import type { LogicalActivityCredit } from "../domain/logical-activity-accounting";
import { formatDate, formatRecordedMiles } from "../utils/format";

export function SessionHistoryLinks({
  sessionId,
  confirmed,
  openConfirmedActivity,
}: {
  sessionId: string;
  confirmed: LogicalActivityCredit[];
  openConfirmedActivity?: (id: string) => void;
}) {
  if (!openConfirmedActivity) return null;
  return confirmed
    .filter((credit) => credit.plannedSessionId === sessionId)
    .map((credit) => (
      <button
        key={credit.logicalActivityId}
        type="button"
        className="text-button"
        onClick={() => openConfirmedActivity(credit.logicalActivityId)}
      >
        View in History · {formatDate(credit.assignedDate, { year: "numeric" })}{" "}
        · {formatRecordedMiles(credit.recorded.distanceMiles)}
      </button>
    ));
}
