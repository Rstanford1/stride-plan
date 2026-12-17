import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { LogicalActivityCredit } from "../domain/logical-activity-accounting";
import { createSeedSessions } from "../domain/seed";
import { TodayWeekProgress } from "./TodayWeekProgress";

afterEach(cleanup);

function credit(
  id: string,
  date: string,
  miles: number | null,
): LogicalActivityCredit {
  return {
    logicalActivityId: id,
    assignedDate: date,
    plannedSessionId: null,
    recorded: {
      distanceMiles: miles,
      durationSeconds: null,
      averageHr: null,
      outcome: "unplanned",
      note: null,
      shoeAllocations: [],
    },
    manualSourceIds: [],
    fitActivityIds: ["work-" + id, "support-" + id],
    legacyDuplicateDecisions: [],
  };
}

function metric(label: string) {
  return screen.getByText(label).parentElement;
}

it("keeps planned and confirmed mileage separate from due core completion", () => {
  const easy = createSeedSessions().find((session) => session.kind === "easy")!;
  render(
    <TodayWeekProgress
      start="2026-11-03"
      end="2026-11-09"
      hasSourceWeek
      today={new Date(2026, 10, 5, 12)}
      sessions={[
        {
          ...easy,
          id: "core-skipped",
          scheduledDate: "2026-11-03",
          flexible: false,
          plannedDistanceMiles: 5,
          status: "skipped",
        },
        {
          ...easy,
          id: "core-completed",
          scheduledDate: "2026-11-04",
          flexible: false,
          plannedDistanceMiles: 4,
          status: "completed",
        },
        {
          ...easy,
          id: "flexible",
          scheduledDate: "2026-11-05",
          flexible: true,
          plannedDistanceMiles: 3,
        },
        {
          ...easy,
          id: "later",
          scheduledDate: "2026-11-07",
          flexible: false,
          plannedDistanceMiles: 6,
        },
        {
          ...easy,
          id: "outside-calendar",
          scheduledDate: "2026-11-02",
          flexible: false,
          plannedDistanceMiles: 30,
        },
      ]}
      confirmed={[
        credit("in-week", "2026-11-04", 4.25),
        credit("extra", "2026-11-03", 5.5),
        credit("unknown", "2026-11-05", null),
        credit("outside", "2026-11-02", 12),
      ]}
    />,
  );

  expect(metric("Confirmed mileage")).toHaveTextContent("9.8 mi");
  expect(metric("Confirmed mileage")).toHaveTextContent("1 without distance");
  expect(metric("Core planned")).toHaveTextContent("15.0 mi");
  expect(metric("Flexible planned")).toHaveTextContent("3.0 mi");
  expect(metric("Due core complete")).toHaveTextContent("1 of 2");
  expect(metric("Scheduled later")).toHaveTextContent("1");
});

it("retains unknown mileage and leaves upcoming sessions outside the due count", () => {
  const easy = createSeedSessions().find((session) => session.kind === "easy")!;
  render(
    <TodayWeekProgress
      start="2026-11-03"
      end="2026-11-09"
      hasSourceWeek
      today={new Date(2026, 10, 2, 12)}
      sessions={[{ ...easy, scheduledDate: "2026-11-04" }]}
      confirmed={[credit("unknown", "2026-11-04", null)]}
    />,
  );
  expect(metric("Confirmed mileage")).toHaveTextContent("Unavailable");
  expect(metric("Due core complete")).toHaveTextContent("Not due");
  expect(metric("Scheduled later")).toHaveTextContent("1");
});
