import {
  plannedMileageRange,
  type calculateWeeklyReport,
} from "../domain/metrics";
import {
  formatDate,
  formatMileageRange,
  formatRecordedMiles,
} from "../utils/format";

export function WeeklyMileageDetails({
  week,
  contributions,
}: {
  week: string;
  contributions: ReturnType<typeof calculateWeeklyReport>["contributions"];
}) {
  const rows = contributions
    .filter(({ session, miles }) => session?.kind !== "rest" || miles !== null)
    .sort((a, b) => a.date.localeCompare(b.date));
  return (
    <details className="table-alternative">
      <summary>{week} mileage breakdown</summary>
      {rows.length === 0 ? (
        <p>No runs scheduled or recorded.</p>
      ) : (
        <div
          className="analytics-scroll-table"
          role="region"
          aria-label="Mileage breakdown"
          tabIndex={0}
        >
          <table className="data-table" aria-label={week + " mileage details"}>
            <thead>
              <tr>
                <th>Scheduled or unplanned date</th>
                <th>Run</th>
                <th>Plan</th>
                <th>Original</th>
                <th>Current</th>
                <th>Recorded</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ session, date, miles }, index) => {
                const planned =
                  session && session.kind !== "rest" ? session : null;
                return (
                  <tr key={session?.id ?? "extra-" + index}>
                    <th scope="row">{formatDate(date)}</th>
                    <td>{session?.title ?? "Unplanned run"}</td>
                    <td>
                      {!session
                        ? "Unplanned"
                        : !planned
                          ? "Rest"
                          : planned.flexible
                            ? "Flexible"
                            : "Core"}
                    </td>
                    <td>
                      {planned
                        ? formatMileageRange(
                            plannedMileageRange([
                              {
                                ...planned,
                                plannedDistance: planned.originalDistance,
                                plannedDistanceMiles:
                                  planned.originalDistanceMiles,
                              },
                            ]),
                          )
                        : "—"}
                    </td>
                    <td>
                      {planned
                        ? formatMileageRange(plannedMileageRange([planned]))
                        : "—"}
                    </td>
                    <td>{formatRecordedMiles(miles)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}
