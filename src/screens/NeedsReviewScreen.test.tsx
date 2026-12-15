import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createInitialData } from "../domain/seed";
import { NeedsReviewScreen } from "./NeedsReviewScreen";

const context = vi.hoisted(() => ({ data: {} }));
vi.mock("../data/app-context", () => ({ useAppData: () => context }));
vi.mock("../components/Modal", () => ({
  Modal: ({ children }: { children: React.ReactNode }) => (
    <div role="dialog">{children}</div>
  ),
}));
vi.mock("../components/RunEntryWorkflow", () => ({
  RunEntryWorkflow: ({ pendingId }: { pendingId: string }) => (
    <p>Draft {pendingId}</p>
  ),
}));
afterEach(cleanup);

it("previews each deferred entry and opens only the draft selected for review", () => {
  const data = createInitialData();
  const session = data.sessions.find((candidate) => candidate.kind !== "rest")!;
  const date = session.scheduledDate;
  data.logicalActivities = {
    activities: [],
    commands: [],
    pending: ["first", "second"].map((id, index) => ({
      id,
      createdAt: `${date}T12:00:00Z`,
      command: {
        commandId: id,
        activityId: `run-${id}`,
        eventId: `event-${id}`,
        expectedRevision: null,
        assignedDate: date,
        plannedSessionId: session.id,
        sources: [
          {
            kind: "manual",
            sourceId: `manual-${id}`,
            original: {
              id: `manual-${id}`,
              date,
              updatedAt: `${date}T12:00:00Z`,
            },
            occurredAt: null,
            localDate: date,
            timezone: null,
          },
        ],
        recorded: {
          distanceMiles: index + 3,
          durationSeconds: null,
          averageHr: null,
          outcome: "completed",
          note: null,
          shoeAllocations: [],
        },
        duplicateDecisions: [],
      },
    })),
  };
  context.data = data;
  render(<NeedsReviewScreen />);
  const rows = within(
    screen.getByRole("group", { name: "Activities needing review" }),
  ).getAllByRole("button");
  expect(screen.getByText("3.00 mi")).toBeVisible();
  fireEvent.click(rows[1]);
  expect(screen.getByText("4.00 mi")).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Review", exact: true }));
  expect(
    within(screen.getByRole("dialog")).getByText("Draft second"),
  ).toBeVisible();
});
