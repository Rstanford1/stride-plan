import { includesDate, type Range } from "../domain/seasons";
import type { LogicalActivityCredit } from "../domain/logical-activity-accounting";
import type { Activity } from "../domain/types";
import { formatDuration, formatRecordedMiles, paceFrom } from "../utils/format";

export function WorkoutTrend({
  activities,
  credits,
  range,
  open,
}: {
  activities: Activity[];
  credits: Pick<
    LogicalActivityCredit,
    "assignedDate" | "fitActivityIds" | "logicalActivityId"
  >[];
  range?: Range;
  open?: (id: string) => void;
}) {
  const assigned = new Map(
    credits.flatMap((c) =>
      c.fitActivityIds.map((id) => [id, c] as const),
    ),
  );
  const workouts = activities
    .filter((a) => a.isPrimary && a.role === "primary-workout")
    .map((activity) => {
      const credit = assigned.get(activity.id);
      const date = credit?.assignedDate ?? activity.occurredAt.slice(0, 10);
      const work = activity.laps.flatMap((lap, i) =>
        lap.role === "work" ? [{ lap, number: i + 1 }] : [],
      );
      const usable = work.filter(
        ({ lap }) => lap.distanceMiles > 0 && lap.durationSeconds > 0,
      );
      const miles = usable.reduce((sum, { lap }) => sum + lap.distanceMiles, 0);
      const seconds = usable.reduce(
        (sum, { lap }) => sum + lap.durationSeconds,
        0,
      );
      return {
        activity,
        credit,
        date,
        work,
        pace: paceFrom(miles, seconds),
        count: usable.length,
      };
    })
    .filter((w) => w.work.length && includesDate(range, w.date))
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        b.activity.occurredAt.localeCompare(a.activity.occurredAt),
    );
  return (
    <section
      className="panel workout-trend"
      aria-labelledby="workout-trend-title"
    >
      <h2 id="workout-trend-title">Workout repetition trend</h2>
      {workouts.length === 0 ? (
        <p>No work laps labeled on primary workouts yet.</p>
      ) : (
        <>
          <p>
            Newest first. Pace uses total time and distance for labeled work
            laps with both values. A lap may cover part of a repetition or
            several repetitions.
          </p>
          {workouts.map(({ activity, credit, date, work, pace, count }) => (
            <details className="table-alternative" key={activity.id}>
              <summary>
                {date} · {pace} · {count} of {work.length} work laps timed with
                distance
              </summary>
              <p>{activity.fileName}</p>
              {credit && open && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => open(credit.logicalActivityId)}
                >
                  View in History
                </button>
              )}
              <div
                className="analytics-scroll-table"
                tabIndex={0}
                role="region"
                aria-label="Work lap details"
              >
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Source lap</th>
                      <th>Distance</th>
                      <th>Time</th>
                      <th>Pace</th>
                      <th>Avg HR</th>
                    </tr>
                  </thead>
                  <tbody>
                    {work.map(({ lap, number }) => (
                      <tr key={lap.id}>
                        <th scope="row">{number}</th>
                        <td>
                          {lap.distanceMiles > 0
                            ? formatRecordedMiles(lap.distanceMiles)
                            : "—"}
                        </td>
                        <td>
                          {lap.durationSeconds > 0
                            ? formatDuration(Math.round(lap.durationSeconds))
                            : "—"}
                        </td>
                        <td>
                          {lap.durationSeconds > 0
                            ? paceFrom(lap.distanceMiles, lap.durationSeconds)
                            : "—"}
                        </td>
                        <td>{lap.averageHr ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          ))}
        </>
      )}
    </section>
  );
}
