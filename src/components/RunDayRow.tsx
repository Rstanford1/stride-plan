import { useState } from "react";
import type { calculateWeeklyReport } from "../domain/metrics";
import { formatDate, formatRecordedMiles } from "../utils/format";

export function RunDayRow({
  report,
  openConfirmedActivity,
}: {
  report: Pick<
    ReturnType<typeof calculateWeeklyReport>,
    "week" | "runDaySources"
  > & { recordedLongRun: number | null; future: boolean };
  openConfirmedActivity?: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const { week, runDaySources, recordedLongRun, future } = report;
  const count = runDaySources.size;
  const name =
    "Week " +
    week +
    " · " +
    count +
    (count === 1 ? " recorded run day" : " recorded run days");
  return (
    <>
      <tr>
        <th scope="row">{week}</th>
        <td>
          {count ? (
            <button
              className="text-button run-day-count"
              type="button"
              aria-label={name}
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {count}
            </button>
          ) : future ? (
            "Not yet started"
          ) : (
            0
          )}
        </td>
        <td>{formatRecordedMiles(recordedLongRun)}</td>
      </tr>
      {expanded && count > 0 && (
        <tr>
          <td colSpan={3}>
            <section className="run-day-details" aria-label={name}>
              <p>
                Each date counts once. Journal-only entries can add mileage
                without adding a run day.
              </p>
              {[...runDaySources]
                .sort(([left], [right]) => left.localeCompare(right))
                .map(([date, records]) => (
                  <div key={date}>
                    <h3>
                      <time dateTime={date}>
                        {formatDate(date, { year: "numeric" })}
                      </time>
                    </h3>
                    <ul>
                      {records.map((source, index) => (
                        <li
                          key={(source.confirmed ? "run:" : "fit:") + source.id}
                        >
                          {source.title} · {formatRecordedMiles(source.miles)}{" "}
                          {source.confirmed ? (
                            openConfirmedActivity ? (
                              <button
                                type="button"
                                className="text-button"
                                aria-label={[
                                  "View in History",
                                  source.title,
                                  date,
                                  formatRecordedMiles(source.miles),
                                  "Record " + (index + 1),
                                ].join(" · ")}
                                onClick={() => openConfirmedActivity(source.id)}
                              >
                                View in History
                              </button>
                            ) : (
                              "· Confirmed"
                            )
                          ) : (
                            "· FIT recording"
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
            </section>
          </td>
        </tr>
      )}
    </>
  );
}
