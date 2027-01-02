import type { LogicalActivityCredit } from "../domain/logical-activity-accounting";
import {
  formatDate,
  formatDuration,
  formatRecordedMiles,
  paceFrom,
} from "../utils/format";
export function RaceResults({
  credits,
  open,
}: {
  credits: LogicalActivityCredit[];
  open?: (id: string) => void;
}) {
  const races = credits
    .filter(({ recorded }) => recorded.manualEntry?.runType === "race")
    .sort((a, b) => b.assignedDate.localeCompare(a.assignedDate));
  return (
    <section aria-labelledby="race-activities-heading">
      <h3 id="race-activities-heading">Confirmed race activities</h3>
      <p>
        Confirmed runs marked as races. Distances and times come from your
        activity records.
      </p>
      {races.length === 0 ? (
        <p>No confirmed runs marked as races in this period.</p>
      ) : (
        <div
          className="analytics-scroll-table"
          role="region"
          tabIndex={0}
          aria-label="Recorded races"
        >
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Training date</th>
                <th scope="col">Distance</th>
                <th scope="col">Duration</th>
                <th scope="col">Pace</th>
                {open && <th scope="col">Source</th>}
              </tr>
            </thead>
            <tbody>
              {races.map(({ logicalActivityId, assignedDate, recorded }) => (
                <tr key={logicalActivityId}>
                  <th scope="row">
                    <time dateTime={assignedDate}>
                      {formatDate(assignedDate, { year: "numeric" })}
                    </time>
                  </th>
                  <td>{formatRecordedMiles(recorded.distanceMiles)}</td>
                  <td>
                    {recorded.durationSeconds === null
                      ? "Not recorded"
                      : formatDuration(recorded.durationSeconds)}
                  </td>
                  <td>
                    {recorded.distanceMiles != null &&
                    recorded.durationSeconds != null
                      ? paceFrom(
                          recorded.distanceMiles,
                          recorded.durationSeconds,
                        )
                      : "Not recorded"}
                  </td>
                  {open && (
                    <td>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => open(logicalActivityId)}
                      >
                        View in History
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
