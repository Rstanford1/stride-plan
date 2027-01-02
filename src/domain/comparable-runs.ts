import { includesDate, type Range } from "./seasons";
import type { Activity, PlannedSession, JournalEntry } from "./types";
import {
  keptJournalIds,
  type LogicalActivityCredit,
} from "./logical-activity-accounting";

export function comparableRuns(
  sessions: PlannedSession[],
  activities: Activity[],
  journals: JournalEntry[],
  credits: LogicalActivityCredit[],
  range?: Range,
) {
  const easy = new Map(
    sessions
      .filter((s) => s.kind === "easy" && !s.retiredAt)
      .map((s) => [s.id, s]),
  );
  const ownedFiles = new Set(credits.flatMap((c) => c.fitActivityIds));
  const ownedEntries = new Set(credits.flatMap((c) => c.manualSourceIds));
  const kept = keptJournalIds(credits);
  const attached = new Set(
    activities
      .filter((a) => a.role !== "unrelated")
      .map((a) => a.plannedSessionId),
  );
  // Match session mileage: one fallback journal plus explicit keep-both decisions.
  const fallback = new Map<string, JournalEntry>();
  for (const entry of journals) {
    const id = entry.sessionId;
    if (
      id &&
      !attached.has(id) &&
      !ownedEntries.has(entry.id) &&
      !fallback.has(id)
    )
      fallback.set(id, entry);
  }
  const candidates = [
    ...credits.map((c) => ({
      id: c.logicalActivityId,
      sessionId: c.plannedSessionId,
      date: c.assignedDate,
      confirmed: true,
      source: "History",
      miles: c.recorded.distanceMiles,
      seconds: c.recorded.durationSeconds,
      hr: c.recorded.averageHr,
    })),
    ...activities
      .filter(
        (a) =>
          a.isPrimary && a.role === "primary-easy" && !ownedFiles.has(a.id),
      )
      .map((a) => ({
        id: a.id,
        sessionId: a.plannedSessionId,
        date: a.occurredAt.slice(0, 10),
        confirmed: false,
        source: a.fileName,
        miles: a.distanceMiles,
        seconds: a.durationSeconds,
        hr: a.averageHr,
      })),
    ...journals
      .filter((j) => !ownedEntries.has(j.id))
      .filter(
        (j) =>
          kept.has(j.id) || (j.sessionId && fallback.get(j.sessionId) === j),
      )
      .map((j) => ({
        id: j.id,
        sessionId: j.sessionId,
        date: j.date,
        confirmed: false,
        source: "Journal",
        miles: j.actualDistanceMiles,
        seconds: j.durationSeconds,
        hr: j.averageHr,
      })),
  ];
  let missing = 0;
  const runs = candidates
    .flatMap((c) => {
      const session = c.sessionId ? easy.get(c.sessionId) : undefined;
      if (!session || !includesDate(range, c.date)) return [];
      const { miles, seconds, hr } = c;
      if (!positive(miles) || !positive(seconds) || !positive(hr)) {
        missing++;
        return [];
      }
      return [
        {
          ...c,
          miles,
          seconds,
          hr,
          week: session.week,
          title: session.title,
          pace: seconds / miles,
        },
      ];
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  return { runs, missing };
}
function positive(n: number | null | undefined): n is number {
  return n != null && Number.isFinite(n) && n > 0;
}
