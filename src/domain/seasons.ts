import type { AppData } from "./types";
import { logicalActivityCredits } from "./logical-activity-accounting";

export interface Season {
  id: string;
  name: string;
  start: string;
  end: string;
}
export type Range = Pick<Season, "start" | "end">;
export function includesDate(range: Range | undefined, date: string) {
  return !range || (date >= range.start && date <= range.end);
}

function validDay(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    value.startsWith("0000")
  )
    return false;
  const stamp = Date.parse(value);
  return (
    Number.isFinite(stamp) &&
    new Date(stamp).toISOString().slice(0, 10) === value
  );
}

export function validSeason(value: unknown): value is Season {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<Season>;
  return (
    typeof s.id === "string" &&
    s.id.startsWith("custom:") &&
    typeof s.name === "string" &&
    !!s.name.trim() &&
    validDay(s.start) &&
    validDay(s.end) &&
    s.start <= s.end
  );
}

export function seasonPresets(
  data: AppData,
  today: string,
  active?: {
    activationId: string;
    source: { manifest: { title: string } };
  } | null,
) {
  const years = new Set<string>();
  function year(date: string) {
    years.add(date.slice(0, 4));
  }
  year(today);
  for (const race of data.races ?? []) year(race.date);
  const plans = new Map<string, Season>();
  function add(id: string, source: string | undefined, date: string) {
    year(date);
    const activation = /^active:([^:]+):(?:session|day):/.exec(id)?.[1];
    if (!activation || !source) return;
    const previous = plans.get(activation);
    if (previous) {
      if (date < previous.start) previous.start = date;
      if (date > previous.end) previous.end = date;
    } else
      plans.set(activation, {
        id: "plan:" + activation,
        name:
          active?.activationId === activation
            ? active.source.manifest.title
            : source,
        start: date,
        end: date,
      });
  }
  for (const d of data.days ?? []) add(d.id, d.sourcePlanId, d.originalDate);
  for (const s of data.sessions) {
    add(s.id, s.sourcePlanId, s.originalDate);
    year(s.scheduledDate);
  }
  for (const a of data.activities) year(a.occurredAt);
  for (const j of data.journals) year(j.date);
  for (const c of logicalActivityCredits(data.logicalActivities))
    year(c.assignedDate);
  return {
    plans: [...plans.values()].sort((a, b) => b.start.localeCompare(a.start)),
    years: [...years]
      .sort()
      .reverse()
      .map((y) => ({
        id: "year:" + y,
        name: y,
        start: y + "-01-01",
        end: y + "-12-31",
      })),
  };
}
