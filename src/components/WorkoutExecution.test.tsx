import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createSeedSessions } from "../domain/seed";
import type { LogicalActivityCredit } from "../domain/logical-activity-accounting";
import { WorkoutExecution } from "./WorkoutExecution";

afterEach(cleanup);

const today = "2026-11-18";
const workout = createSeedSessions().find(
  (session) => session.kind === "workout",
)!;
const moved = {
  ...workout,
  id: "moved",
  originalDate: "2026-11-21",
  scheduledDate: today,
  status: "moved" as const,
};
const skipped = {
  ...workout,
  id: "skipped",
  scheduledDate: "2026-11-16",
  originalDate: "2026-11-16",
  status: "skipped" as const,
};

it("uses the current schedule at date rollover and keeps moved sessions with missing outcomes", () => {
  const sessions = [
    skipped,
    moved,
    { ...moved, id: "easy", kind: "easy" as const },
  ];
  const view = render(
    <WorkoutExecution sessions={sessions} today="2026-11-15" confirmed={[]} />,
  );
  expect(
    screen.getByText("No workouts scheduled through today."),
  ).toBeVisible();
  view.rerender(
    <WorkoutExecution sessions={sessions} today="2026-11-17" confirmed={[]} />,
  );
  fireEvent.click(
    screen.getByRole("button", {
      name: "Workouts scheduled through today · 1",
    }),
  );
  expect(screen.getByRole("listitem")).toHaveTextContent("Skipped");
  view.rerender(
    <WorkoutExecution sessions={sessions} today={today} confirmed={[]} />,
  );
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  fireEvent.click(
    screen.getByRole("button", { name: "No recorded outcome · 1" }),
  );
  expect(screen.getByRole("listitem")).toHaveTextContent(
    "Nov 18, 2026 (originally Nov 21, 2026) · No recorded outcome",
  );
  expect(screen.queryByRole("button", { name: /View in History/ })).toBeNull();
});

function activity(
  logicalActivityId: string,
  plannedSessionId: string,
  distanceMiles: number | null,
): LogicalActivityCredit {
  return {
    logicalActivityId,
    plannedSessionId,
    assignedDate: today,
    manualSourceIds: [logicalActivityId],
    fitActivityIds: [],
    legacyDuplicateDecisions: [],
    recorded: {
      distanceMiles,
      durationSeconds: null,
      averageHr: null,
      note: null,
      outcome: "modified",
      shoeAllocations: [],
    },
  };
}

it("counts one scheduled workout and links only its confirmed activities", () => {
  const open = vi.fn();
  render(
    <WorkoutExecution
      today={today}
      sessions={[{ ...moved, status: "modified" }]}
      confirmed={[
        activity("unrelated", "another", 10),
        activity("first", moved.id, 3.75),
        activity("second", moved.id, null),
      ]}
      openConfirmedActivity={open}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Modified · 1" }));
  const row = within(screen.getByRole("listitem"));
  expect(row.getAllByRole("button")).toHaveLength(2);
  fireEvent.click(row.getByRole("button", { name: /3.75 mi/ }));
  fireEvent.click(row.getByRole("button", { name: /No distance recorded/ }));
  expect(open.mock.calls).toEqual([["first"], ["second"]]);
});
