import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { LogicalActivityCredit } from "../domain/logical-activity-accounting";
import { RecordedEffort } from "./RecordedEffort";

vi.mock("recharts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("recharts")>()),
  ResponsiveContainer: () => null,
}));

afterEach(cleanup);
const date = "2026-11-20";
const manual = {
  id: "owned",
  date,
  rpe: 4,
  updatedAt: date + "T12:00:00Z",
};

function credit(id: string): LogicalActivityCredit {
  return {
    logicalActivityId: id,
    assignedDate: date,
    plannedSessionId: null,
    manualSourceIds: [],
    fitActivityIds: [id + "-recording"],
    legacyDuplicateDecisions: [],
    recorded: {
      distanceMiles: 5,
      durationSeconds: 2400,
      averageHr: 145,
      outcome: "unplanned",
      note: null,
      shoeAllocations: [],
      fitReview: {
        rpe: 7,
        recordings: [{ activityId: id + "-recording", role: "work" }],
      },
    },
  };
}

it("distinguishes coincident scores, uses confirmed FIT feedback and keeps unrelated journal IDs separate", () => {
  const open = vi.fn();
  const merged = credit("shared");
  merged.manualSourceIds = [manual.id];
  merged.recorded.manualEntry = manual;
  render(
    <RecordedEffort
      confirmed={[merged, credit("second")]}
      journals={[manual, { ...manual, id: "shared", rpe: 7 }]}
      openConfirmedActivity={open}
    />,
  );
  const picker = screen.getByRole("combobox");
  expect(within(picker).getAllByRole("option")).toHaveLength(3);
  expect(screen.getByText(/Some ratings share/)).toBeVisible();
  expect(screen.getByLabelText("Selected effort")).toHaveTextContent(
    "No distance recorded",
  );
  const details = within(screen.getByRole("group", { name: "Effort details" }));
  expect(details.queryByRole("button", { name: /View in History/ })).toBeNull();
  for (const [index, id] of ["shared", "second"].entries()) {
    fireEvent.change(picker, { target: { value: "activity:" + id } });
    expect(screen.getByLabelText("Selected effort")).toHaveTextContent(
      "RPE 7/10 · 5.00 mi · Average HR 145 bpm",
    );
    fireEvent.click(
      details.getByRole("button", {
        name: new RegExp("View in History · Effort " + (index + 1)),
      }),
    );
    expect(open).toHaveBeenLastCalledWith(id);
  }
  fireEvent.click(screen.getByRole("button", { name: "Reset effort" }));
  expect(picker).toHaveValue("journal:shared");
});

it("removes the inspector if no current rating remains", () => {
  const entry = credit("empty");
  const view = render(<RecordedEffort confirmed={[entry]} journals={[]} />);
  expect(screen.getByRole("combobox")).toBeVisible();
  view.rerender(
    <RecordedEffort
      confirmed={[]}
      journals={[{ ...manual, rpe: undefined }]}
    />,
  );
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(screen.getByText("No effort ratings recorded.")).toBeVisible();
});
