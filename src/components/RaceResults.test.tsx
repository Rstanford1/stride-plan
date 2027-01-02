import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import type { LogicalActivityCredit } from "../domain/logical-activity-accounting";
import { RaceResults } from "./RaceResults";

it("shows only explicit races by assigned date and never infers missing results", () => {
  function credit(
    id: string,
    date: string,
    runType: "easy" | "race",
    miles: number | null,
  ): LogicalActivityCredit {
    return {
      logicalActivityId: id,
      assignedDate: date,
      plannedSessionId: null,
      manualSourceIds: [id],
      fitActivityIds: [],
      legacyDuplicateDecisions: [],
      recorded: {
        distanceMiles: miles,
        durationSeconds: miles === null ? 1500 : null,
        averageHr: null,
        outcome: "unplanned",
        note: null,
        shoeAllocations: [],
        manualEntry: { id, date, runType, updatedAt: date + "T12:00:00Z" },
      },
    };
  }
  const { unmount } = render(
    <RaceResults
      credits={[
        credit("first", "2026-04-01", "race", 3.1),
        credit("easy", "2026-04-04", "easy", 3.1),
        credit("later", "2026-04-02", "race", null),
      ]}
    />,
  );
  const rows = screen.getAllByRole("row");
  expect(rows).toHaveLength(3);
  expect(
    within(rows[1])
      .getAllByRole("cell")
      .map((c) => c.textContent),
  ).toEqual(["No distance recorded", "25:00", "Not recorded"]);
  expect(
    within(rows[2])
      .getAllByRole("cell")
      .map((c) => c.textContent),
  ).toEqual(["3.10 mi", "Not recorded", "Not recorded"]);
  unmount();
});
