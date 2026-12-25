import type { FitSourceActivity } from "../domain/types";
import type { FitReviewRole } from "../domain/logical-activity";
import { formatDuration } from "../utils/format";

export function FitRecordingSummary({
  recording,
  distanceUnit,
  fileName,
  role,
  shoeName,
}: {
  recording: FitSourceActivity;
  distanceUnit: "mi" | "km";
  fileName?: string;
  role?: FitReviewRole;
  shoeName?: string;
}) {
  const distance =
    recording.distanceMeters / (distanceUnit === "mi" ? 1609.344 : 1000);
  const duration =
    recording.timerDurationSeconds ||
    recording.durationSeconds ||
    recording.elapsedDurationSeconds;
  const missing = "Not recorded";
  const facts = [
    [
      "Distance",
      distance > 0 ? distance.toFixed(2) + " " + distanceUnit : missing,
    ],
    [
      recording.timerDurationSeconds ? "Timer time" : "Duration",
      duration ? formatDuration(Math.round(duration)) : missing,
    ],
    ...(recording.elapsedDurationSeconds &&
    recording.elapsedDurationSeconds !== duration
      ? [
          [
            "Elapsed time",
            formatDuration(Math.round(recording.elapsedDurationSeconds)),
          ],
        ]
      : []),
    [
      "Average pace",
      duration && distance > 0
        ? formatDuration(Math.round(duration / distance)) + "/" + distanceUnit
        : missing,
    ],
    [
      "Average heart rate",
      recording.averageHr ? recording.averageHr + " bpm" : missing,
    ],
    ...(recording.totalAscentMeters != null
      ? [["Ascent", recording.totalAscentMeters + " m"]]
      : []),
    ["Role", role ?? "Not specified"],
    ["Shoe", shoeName ?? (role ? "Not assigned" : "Not recorded")],
  ];
  return (
    <section aria-label="Recording summary" className="recording-summary">
      <p>
        {fileName ?? "Source filename unavailable"} · Local start{" "}
        <time dateTime={recording.occurredAt}>
          {new Date(recording.occurredAt).toLocaleString(undefined, {
            dateStyle: "medium",
            timeStyle: "short",
          })}
        </time>
      </p>
      <dl className="history-facts">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
