import { manualEvidence } from "../data/logical-activity-evidence";
import type { ConfirmationCommand } from "../domain/logical-activity";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createInitialData } from "../domain/seed";
import { applyConfirmation } from "../domain/logical-activity";
import { NeedsReviewScreen } from "./NeedsReviewScreen";

const context = vi.hoisted(() => ({
  data: {},
  confirmLogicalActivity:
    vi.fn<(request: ConfirmationCommand) => Promise<unknown>>(),
}));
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

it("keeps unclaimed FIT recordings in the queue and excludes confirmed evidence", () => {
  const data = createInitialData();
  const occurredAt = "2026-11-04T12:00:00Z";
  data.fitSourceActivities = ["claimed", "unclaimed"].map((id, index) => ({
    id,
    sourceId: "synthetic-fit",
    sourceIndex: index,
    occurredAt,
    sport: "running",
    distanceMeters: 1609.344 * (index + 1),
    recordCount: 0,
    laps: [],
    samples: [],
  }));
  const result = applyConfirmation(
    { activities: [], commands: [] },
    {
      commandId: "claim-fit",
      activityId: "confirmed-fit",
      eventId: "confirmed-fit-event",
      expectedRevision: null,
      assignedDate: "2026-11-04",
      plannedSessionId: null,
      sources: [
        {
          kind: "fit",
          activityId: "claimed",
          sourceId: "synthetic-fit",
          sourceHash: "a".repeat(64),
          occurredAt,
          localDate: null,
          timezone: null,
        },
      ],
      recorded: {
        distanceMiles: 1,
        durationSeconds: null,
        averageHr: null,
        outcome: "unplanned",
        note: null,
        shoeAllocations: [],
      },
      duplicateDecisions: [],
    },
    occurredAt,
  );
  if (result.status !== "confirmed") throw new Error("Expected confirmation");
  data.logicalActivities = result.state;
  context.data = data;
  render(<NeedsReviewScreen />);
  const rows = within(
    screen.getByRole("group", { name: "Activities needing review" }),
  ).getAllByRole("button");
  expect(rows).toHaveLength(1);
  expect(screen.getByText("2.00 mi")).toBeVisible();
});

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
        plannedSessionId: index === 0 ? session.id : null,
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
          outcome: index === 0 ? "completed" : "unplanned",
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
  fireEvent.click(screen.getByRole("button", { name: /^Review$/ }));
  expect(
    within(screen.getByRole("dialog")).getByText("Draft second"),
  ).toBeVisible();
});

it("returns to the next preview only after confirming and retries the original command", async () => {
  const data = createInitialData();
  const date = "2026-11-04";
  const time = `${date}T12:00:00Z`;
  data.fitSources = ["first", "second", "third"].map((id, index) => ({
    id,
    sourceHash: String(index + 1).repeat(64),
    originalFileName: `${id}.fit`,
    byteLength: 100,
    importedAt: time,
    decoderId: "test",
    decoderVersion: "1",
    preservationStatus: "verified",
  }));
  data.fitSourceActivities = data.fitSources.map(({ id }, index) => ({
    id: `${id}-run`,
    sourceId: id,
    sourceIndex: 0,
    occurredAt: `${date}T${12 + index}:00:00Z`,
    localDate: date,
    sport: "running",
    distanceMeters: 8046.72,
    durationSeconds: 2400,
    elapsedDurationSeconds: 2400,
    recordCount: 0,
    laps: [],
    samples: [],
  }));
  context.data = data;
  context.confirmLogicalActivity.mockReset();
  context.confirmLogicalActivity.mockRejectedValueOnce(
    new Error("Receipt unavailable"),
  );
  context.confirmLogicalActivity.mockImplementationOnce(async (request) => {
    const saved = applyConfirmation(
      { activities: [], commands: [] },
      request,
      time,
    );
    if (saved.status !== "confirmed") throw new Error("Expected confirmation");
    data.logicalActivities = saved.state;
    return { status: "confirmed", receipt: saved.receipt };
  });
  render(<NeedsReviewScreen />);
  fireEvent.click(screen.getByRole("button", { name: /^Review$/ }));
  fireEvent.change(screen.getByRole("combobox", { name: "Planned session" }), {
    target: { value: "unplanned" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Continue to Group" }));
  fireEvent.change(screen.getByRole("combobox", { name: /first\.fit/ }), {
    target: { value: "Work" },
  });
  fireEvent.change(screen.getByRole("combobox", { name: /second\.fit/ }), {
    target: { value: "Warm-up" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Continue to Feedback" }));
  fireEvent.change(screen.getByRole("combobox", { name: /^Effort/ }), {
    target: { value: "6" },
  });
  fireEvent.change(screen.getByRole("combobox", { name: /^Shoes for first/ }), {
    target: { value: "shoe-daily-trainer" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Preview confirmation" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm activity" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Receipt unavailable",
  );
  expect(screen.getByRole("button", { name: /first\.fit/ })).toBeVisible();
  expect(
    screen.getByRole("button", { name: "Back to Feedback" }),
  ).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Retry confirmation" }));

  expect(await screen.findByText("Activity confirmed.")).toHaveAttribute(
    "role",
    "status",
  );
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByRole("button", { name: /first\.fit/ })).toBeNull();
  expect(screen.queryByRole("button", { name: /second\.fit/ })).toBeNull();
  const next = screen.getByRole("button", { name: /third\.fit/ });
  expect(next).toHaveAttribute("aria-pressed", "true");
  await waitFor(() => expect(next).toHaveFocus());
  const [first, retry] = context.confirmLogicalActivity.mock.calls;
  expect(retry[0]).toBe(first[0]);
  expect(first[0].recorded).toMatchObject({
    fitReview: {
      recordings: [
        { activityId: "first-run", role: "work", shoeId: "shoe-daily-trainer" },
        { activityId: "second-run", role: "warm-up" },
      ],
      rpe: 6,
    },
    shoeAllocations: [{ shoeId: "shoe-daily-trainer", distanceMiles: 5 }],
  });
});

it("offers an already recorded session only after choosing its confirmed manual merge", () => {
  const data = createInitialData();
  const date = "2026-11-24";
  const time = `${date}T12:00:00Z`;
  const session = data.sessions.find(
    ({ scheduledDate, kind }) => scheduledDate === date && kind !== "rest",
  )!;
  data.fitSources = [
    {
      id: "source",
      sourceHash: "c".repeat(64),
      originalFileName: "merge.fit",
      byteLength: 5,
      importedAt: time,
      decoderId: "test",
      decoderVersion: "1",
      preservationStatus: "verified",
    },
  ];
  data.fitSourceActivities = [
    {
      id: "fit-duplicate",
      sourceId: "source",
      sourceIndex: 0,
      occurredAt: time,
      localDate: date,
      sport: "running",
      distanceMeters: 8046.72,
      durationSeconds: 2400,
      recordCount: 0,
      laps: [],
      samples: [],
    },
  ];
  const manual = { id: "manual", sessionId: session.id, date, updatedAt: time };
  const before = applyConfirmation(
    { activities: [], commands: [] },
    {
      commandId: "manual-confirmation",
      activityId: "confirmed-manual",
      eventId: "manual-event",
      expectedRevision: null,
      assignedDate: date,
      plannedSessionId: session.id,
      sources: [manualEvidence(manual)],
      duplicateDecisions: [],
      recorded: {
        distanceMiles: 4,
        durationSeconds: 2400,
        averageHr: null,
        outcome: "completed",
        note: null,
        shoeAllocations: [],
        manualEntry: manual,
      },
    },
    time,
  );
  if (before.status !== "confirmed")
    throw new Error("Expected manual confirmation");
  data.logicalActivities = before.state;
  context.data = data;
  render(<NeedsReviewScreen />);
  fireEvent.click(screen.getByRole("button", { name: /^Review$/ }));
  const association = screen.getByRole("combobox", { name: "Planned session" });
  const claimed = within(association).getByRole("option", {
    name: /Already recorded/,
  });
  expect(claimed).toBeDisabled();
  const merge = screen.getByRole("radio", { name: /^Merge/ });
  fireEvent.click(merge);
  expect(claimed).toBeEnabled();
  fireEvent.change(association, { target: { value: session.id } });
  expect(merge).toBeChecked();
  expect(
    screen.getByRole("button", { name: "Continue to Group" }),
  ).toBeEnabled();
});
