import { logicalActivityCredits } from "./logical-activity-accounting";
import { plannedMileageRange } from "./metrics";
import type { AppData, FitSourceActivity } from "./types";

const dayMs = 86_400_000;

function dateTime(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

export function fitReviewMatches(
  data: AppData,
  recording: FitSourceActivity,
  trainingDate: string,
) {
  const claimed = new Set(
    logicalActivityCredits(data.logicalActivities).map(
      (credit) => credit.plannedSessionId,
    ),
  );
  const observedMiles =
    recording.distanceMeters > 0 ? recording.distanceMeters / 1609.344 : null;
  const candidates = data.sessions
    .filter(
      (session) =>
        !session.retiredAt &&
        session.kind !== "rest" &&
        Math.abs(dateTime(session.scheduledDate) - dateTime(trainingDate)) <=
          dayMs,
    )
    .map((session) => {
      const planned = plannedMileageRange([session]);
      const distanceDifference =
        planned && observedMiles !== null
          ? Math.max(
              planned.min - observedMiles,
              observedMiles - planned.max,
              0,
            )
          : null;
      return {
        session,
        distanceDifference,
        claimed:
          claimed.has(session.id) ||
          session.status === "completed" ||
          session.status === "modified",
      };
    })
    .sort((a, b) =>
      a.session.scheduledDate.localeCompare(b.session.scheduledDate),
    );

  const eligible = candidates.filter(
    (candidate) =>
      !candidate.claimed && candidate.session.scheduledDate === trainingDate,
  );
  if (recording.sport !== "running" || !eligible.length)
    return { candidates, suggestion: undefined };

  if (eligible.length === 1) return { candidates, suggestion: eligible[0] };

  if (eligible.some((candidate) => candidate.distanceDifference === null))
    return { candidates, suggestion: undefined };

  const [first, second] = eligible.sort(
    (a, b) => a.distanceDifference! - b.distanceDifference!,
  );
  const separated =
    second.distanceDifference! - first.distanceDifference! > 0.000001;
  return { candidates, suggestion: separated ? first : undefined };
}
