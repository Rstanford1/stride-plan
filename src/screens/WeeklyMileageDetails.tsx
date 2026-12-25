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
  openConfirmedActivity,
}: {
  week: string;
  openConfirmedActivity?: (id: string) => void;
  contributions: ReturnType<typeof calculateWeeklyReport>["contributions"];
}) {
  const rows = contributions
    .filter(
      ({ session, miles, sources }) =>
        session?.kind !== "rest" || miles !== null || sources.length > 0,
    )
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
              {rows.map(({ session, date, miles, sources }, index) => {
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
                    <td>
                      {(!openConfirmedActivity ||
                        sources.length !== 1 ||
                        sources[0].miles !== miles) &&
                        formatRecordedMiles(miles)}
                      {openConfirmedActivity &&
                        sources.map((source, i) => (
                          <div key={source.id}>
                            <button
                              type="button"
                              className="button secondary"
                              onClick={() => openConfirmedActivity(source.id)}
                              aria-label={[
                                "View in History",
                                session?.title ?? "Unplanned run",
                                source.date,
                                formatRecordedMiles(source.miles),
                                sources.length > 1 ? "Run " + (i + 1) : "",
                              ].join(" ")}
                            >
                              {formatRecordedMiles(source.miles)} · View in
                              History
                            </button>
                          </div>
                        ))}
                    </td>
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
