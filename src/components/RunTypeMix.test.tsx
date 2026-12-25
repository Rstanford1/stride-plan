import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { LogicalActivityCredit } from "../domain/logical-activity-accounting";
import type { JournalEntry } from "../domain/types";
import { RunTypeMix } from "./RunTypeMix";

afterEach(cleanup);

function run(
  id: string,
  date: string,
  runType?: JournalEntry["runType"],
): LogicalActivityCredit {
  return {
    logicalActivityId: id,
    assignedDate: date,
    plannedSessionId: "session-" + id,
    manualSourceIds: [id],
    fitActivityIds: [],
    legacyDuplicateDecisions: [],
    recorded: {
      distanceMiles: null,
      durationSeconds: null,
      averageHr: null,
      outcome: "completed",
      note: null,
      shoeAllocations: [],
      manualEntry: { id, date, runType, updatedAt: date + "T12:00:00Z" },
    },
  };
}

it("groups only explicit types, preserves unknowns and opens the chosen credit", () => {
  const open = vi.fn();
  const runs = [
    run("old", "2026-11-01", "easy"),
    run("unknown", "2026-11-04"),
    run("new", "2026-11-05", "easy"),
    run("other", "2026-11-07", "other"),
  ];
  const view = render(
    <RunTypeMix confirmed={runs} openConfirmedActivity={open} />,
  );
  expect(screen.getByLabelText("Run-type counts")).toHaveTextContent(
    "3 of 4 classified",
  );
  expect(screen.getByRole("row", { name: "Other 1" })).toBeVisible();
  expect(screen.getByRole("row", { name: "Unclassified 1" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Easy" }));
  expect(screen.getByLabelText("Run-type counts")).toHaveTextContent(
    "Easy · 2 of 4 confirmed",
  );
  const list = within(screen.getByRole("list"));
  const links = list.getAllByRole("button");
  expect(links).toHaveLength(2);
  expect(links[0]).toHaveTextContent("Nov 5, 2026 · No distance recorded");
  fireEvent.click(links[0]);
  expect(open).toHaveBeenCalledWith("new");
  view.rerender(<RunTypeMix confirmed={[]} />);
  expect(screen.getByText("No confirmed activities yet.")).toBeVisible();
  expect(screen.queryByRole("list")).toBeNull();
});
