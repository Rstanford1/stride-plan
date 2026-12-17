import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProvider, useAppData } from "../data/app-context";
import { createInitialData, createSeedSessions } from "../domain/seed";
import { RunEntryWorkflow } from "./RunEntryWorkflow";
import {
  applyConfirmation,
  type ConfirmationCommand,
} from "../domain/logical-activity";
import {
  BrowserRepository,
  STORAGE_KEY,
  type AppRepository,
} from "../data/repository";

const session = createSeedSessions().find((item) => item.kind === "easy")!;

function ReadyGate({ children }: { children: React.ReactNode }) {
  return useAppData().ready ? children : null;
}

function renderWorkflow(
  onSaved = vi.fn(),
  repository?: AppRepository,
  pendingId?: string,
  plannedSession: typeof session | null = session,
) {
  render(
    <AppProvider repository={repository}>
      <ReadyGate>
        <RunEntryWorkflow
          {...(plannedSession
            ? { session: plannedSession }
            : { unplannedDate: session.scheduledDate })}
          onSaved={onSaved}
          onCancel={vi.fn()}
          pendingId={pendingId}
        />
      </ReadyGate>
    </AppProvider>,
  );
  return onSaved;
}

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe("manual run entry workflow", () => {
  it("copies the current exact prescription only on request and leaves the result editable", async () => {
    renderWorkflow(vi.fn(), undefined, undefined, {
      ...session,
      originalDistanceMiles: 5,
      plannedDistanceMiles: 4.25,
    });
    fireEvent.click(await screen.findByRole("tab", { name: "Enter manually" }));
    const actual = screen.getByRole("spinbutton", { name: /Actual distance/ });
    expect(actual).toHaveValue(null);
    expect(screen.getByText("Planned: 4.25 mi")).toBeVisible();
    expect(screen.getByText(/^5 mi ·/)).toBeVisible();
    const copy = screen.getByRole("button", { name: "Use planned distance" });
    fireEvent.click(copy);
    expect(actual).toHaveValue(4.25);
    expect(screen.getByRole("combobox", { name: /^Shoes/ })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: /^Duration/ })).toHaveValue("");
    fireEvent.change(actual, { target: { value: "4.1" } });
    expect(actual).toHaveValue(4.1);
    fireEvent.click(screen.getByRole("button", { name: "Skipped" }));
    expect(copy).toBeDisabled();
  });

  it("does not choose a distance from a prescribed range", async () => {
    renderWorkflow(vi.fn(), undefined, undefined, {
      ...session,
      plannedDistanceMiles: null,
      plannedDistance: { kind: "range", min: 4, max: 6, unit: "mi" },
    });
    fireEvent.click(await screen.findByRole("tab", { name: "Enter manually" }));
    expect(screen.getByText("Planned: 4–6 mi")).toBeVisible();
    expect(
      screen.getByRole("spinbutton", { name: /Actual distance/ }),
    ).toHaveValue(null);
    expect(
      screen.queryByRole("button", { name: "Use planned distance" }),
    ).not.toBeInTheDocument();
  });

  it("opens on FIT import and supports the manual review-and-save flow", async () => {
    const onSaved = renderWorkflow();
    expect(
      await screen.findByRole("tab", { name: "Import FIT files" }),
    ).toHaveAttribute("aria-selected", "true");

    fireEvent.click(screen.getByRole("tab", { name: "Enter manually" }));
    fireEvent.change(
      screen.getByRole("spinbutton", { name: /Actual distance/ }),
      {
        target: { value: "4.5" },
      },
    );
    fireEvent.change(screen.getByRole("textbox", { name: /^Duration/ }), {
      target: { value: "42:21" },
    });
    const interpretation = screen.getByRole("combobox", {
      name: "Duration interpretation",
    });
    expect(interpretation).toBeEnabled();
    expect(interpretation).toHaveValue("minutes-seconds");

    fireEvent.click(screen.getByRole("button", { name: "Review entry" }));
    expect(
      screen.getByRole("heading", { name: "Confirm the run result" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirm and save" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());

    await waitFor(() => {
      const stored = JSON.parse(
        window.localStorage.getItem("stride-plan:data:v1") ?? "{}",
      ) as {
        logicalActivities?: {
          activities: Array<{
            versions: Array<{
              plannedSessionId: string;
              recorded: {
                distanceMiles: number;
                manualEntry: { sessionId: string };
              };
            }>;
          }>;
        };
      };
      expect(
        stored.logicalActivities?.activities[0].versions[0].recorded
          .distanceMiles,
      ).toBe(4.5);
      expect(
        stored.logicalActivities?.activities[0].versions[0].recorded.manualEntry
          .sessionId,
      ).toBe(session.id);
    });
  });

  it("acknowledges manual confirmation only after the repository saves", async () => {
    const repository = new BrowserRepository();
    const ordinarySave = vi.spyOn(repository, "save");
    const originalSave = repository.confirmLogicalActivity.bind(repository);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const save = vi
      .spyOn(repository, "confirmLogicalActivity")
      .mockImplementation(async (data) => {
        await gate;
        return originalSave(data);
      });
    const onSaved = renderWorkflow(vi.fn(), repository);
    fireEvent.click(await screen.findByRole("tab", { name: "Enter manually" }));
    fireEvent.change(
      screen.getByRole("spinbutton", { name: /Actual distance/ }),
      {
        target: { value: "4.5" },
      },
    );
    fireEvent.change(screen.getByRole("textbox", { name: /^Duration/ }), {
      target: { value: "42:21" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Review entry" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm and save" }));

    await waitFor(() => expect(save).toHaveBeenCalledOnce());
    try {
      expect(onSaved).not.toHaveBeenCalled();
      expect(ordinarySave).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "Saving…" })).toBeDisabled();
    } finally {
      await act(async () => release());
    }
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  });

  it("locks unambiguous duration interpretation and keeps location geometry", async () => {
    renderWorkflow();
    fireEvent.click(await screen.findByRole("tab", { name: "Enter manually" }));
    const duration = screen.getByRole("textbox", { name: /^Duration/ });
    fireEvent.change(duration, { target: { value: "1:35:20" } });
    const interpretation = screen.getByRole("combobox", {
      name: "Duration interpretation",
    });
    expect(interpretation).toBeDisabled();
    expect(document.querySelector(".interpretation-select svg")).toBeNull();

    const location = screen.getByPlaceholderText("Right hamstring");
    const locationField = location.closest(".form-field");
    expect(location).toBeDisabled();
    expect(locationField).toHaveClass("concealed-field");
    fireEvent.change(screen.getByRole("combobox", { name: /^Severity/ }), {
      target: { value: "mild" },
    });
    expect(location).toBeEnabled();
    expect(locationField).not.toHaveClass("concealed-field");
  });

  it("requires a description for modified entries", async () => {
    renderWorkflow();
    fireEvent.click(await screen.findByRole("tab", { name: "Enter manually" }));
    fireEvent.click(screen.getByRole("button", { name: "Modified" }));
    fireEvent.click(screen.getByRole("button", { name: "Review entry" }));
    expect(
      screen.getByText("Describe what changed from the original plan."),
    ).toBeInTheDocument();
  });
  it("requires an explicit decision before associating an older manual record", async () => {
    const data = createInitialData();
    data.shoes[0].mileageMiles = 100;
    data.journals.push({
      id: "legacy-manual",
      sessionId: session.id,
      date: session.scheduledDate,
      actualDistanceMiles: 4,
      durationSeconds: 2400,
      shoeId: data.shoes[0].id,
      updatedAt: "2026-11-24T12:00:00Z",
    });
    window.localStorage.setItem("stride-plan:data:v1", JSON.stringify(data));
    const onSaved = renderWorkflow();
    fireEvent.click(await screen.findByRole("tab", { name: "Enter manually" }));
    fireEvent.click(screen.getByRole("button", { name: "Review entry" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm and save" }));
    const select = await screen.findByRole("combobox", {
      name: /Manual journal/,
    });
    expect(onSaved).not.toHaveBeenCalled();
    fireEvent.change(select, { target: { value: "keep-both" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm and save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/same source/);
    fireEvent.change(select, { target: { value: "merge" } });
    const attribution = screen.getByRole("combobox", {
      name: /already included in its shoe mileage/i,
    });
    fireEvent.change(attribution, { target: { value: "included" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm and save" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    const stored = JSON.parse(
      window.localStorage.getItem("stride-plan:data:v1")!,
    );
    expect(stored.journals).toHaveLength(1);
    expect(
      stored.logicalActivities.activities[0].versions[0].sources[0].original.id,
    ).toBe("legacy-manual");
    expect(
      stored.logicalActivities.activities[0].versions[0].sources[0]
        .legacyShoeCredit,
    ).toEqual({ shoeId: data.shoes[0].id, distanceMiles: 4 });
  });
  it("reopens a confirmed manual run and retains its confirmation time through a note correction", async () => {
    const firstSaved = renderWorkflow();
    fireEvent.click(await screen.findByRole("tab", { name: "Enter manually" }));
    fireEvent.change(
      screen.getByRole("spinbutton", { name: /Actual distance/ }),
      { target: { value: "4" } },
    );
    fireEvent.change(screen.getByRole("textbox", { name: /^Duration/ }), {
      target: { value: "40:00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Review entry" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm and save" }));
    await waitFor(() => expect(firstSaved).toHaveBeenCalledOnce());
    const first = JSON.parse(
      window.localStorage.getItem("stride-plan:data:v1")!,
    ).logicalActivities.activities[0];
    cleanup();
    const correctionSaved = renderWorkflow();
    fireEvent.click(await screen.findByRole("tab", { name: "Enter manually" }));
    fireEvent.change(screen.getByRole("textbox", { name: /^Note/ }), {
      target: { value: "Synthetic correction" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Review entry" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm and save" }));
    await waitFor(() => expect(correctionSaved).toHaveBeenCalledOnce());
    const after = JSON.parse(
      window.localStorage.getItem("stride-plan:data:v1")!,
    ).logicalActivities.activities[0];
    expect(after.confirmed.confirmedAt).toBe(first.confirmed.confirmedAt);
    expect(after.versions).toHaveLength(2);
    expect(after.versions[0].recorded.manualEntry.note).toBeUndefined();
    expect(after.versions[1].recorded.manualEntry.note).toBe(
      "Synthetic correction",
    );
  });
  it("does not acknowledge a failed write and retries the same confirmation", async () => {
    const values = new Map([
      [STORAGE_KEY, JSON.stringify(createInitialData())],
    ]);
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
      removeItem: (key: string) => {
        values.delete(key);
      },
    };
    const repository = new BrowserRepository(storage);
    const confirmation = vi.spyOn(repository, "confirmLogicalActivity");
    const target = repository as unknown as {
      commitLogical: () => Promise<null>;
    };
    vi.spyOn(target, "commitLogical").mockRejectedValueOnce(
      new Error("Synthetic write failure"),
    );
    const saved = renderWorkflow(vi.fn(), repository);
    fireEvent.click(await screen.findByRole("tab", { name: "Enter manually" }));
    fireEvent.change(
      screen.getByRole("spinbutton", { name: /Actual distance/ }),
      { target: { value: "4" } },
    );
    fireEvent.change(screen.getByRole("textbox", { name: /^Duration/ }), {
      target: { value: "40:00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Review entry" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm and save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Synthetic write failure",
    );
    expect(saved).not.toHaveBeenCalled();
    expect(JSON.parse(values.get(STORAGE_KEY)!).schemaVersion).toBe(4);
    const attempted = confirmation.mock.calls[0][0];
    fireEvent.click(screen.getByRole("button", { name: "Retry confirmation" }));
    await waitFor(() => expect(saved).toHaveBeenCalledOnce());
    expect(
      JSON.parse(values.get(STORAGE_KEY)!).logicalActivities.activities,
    ).toHaveLength(1);
    expect(confirmation.mock.calls).toEqual([[attempted], [attempted]]);
  });
  it("requires an explicit value choice when merging a manual entry into an existing activity", async () => {
    const data = createInitialData();
    const initial: ConfirmationCommand = {
      commandId: "first",
      activityId: "existing-run",
      eventId: "first-event",
      expectedRevision: null,
      assignedDate: session.scheduledDate,
      plannedSessionId: session.id,
      sources: [
        {
          kind: "garmin",
          providerId: "123",
          sourceHash: "a".repeat(64),
          occurredAt: null,
          localDate: null,
          timezone: null,
        },
      ],
      recorded: {
        distanceMiles: 4,
        durationSeconds: 2400,
        averageHr: null,
        outcome: "completed",
        note: "Earlier note",
        shoeAllocations: [],
      },
      duplicateDecisions: [],
    };
    const result = applyConfirmation(
      { activities: [], commands: [] },
      initial,
      "2026-11-24T12:00:00Z",
    );
    if (result.status !== "confirmed") throw new Error("Expected confirmation");
    data.schemaVersion = 7;
    data.logicalActivities = result.state;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    const saved = renderWorkflow();
    fireEvent.click(await screen.findByRole("tab", { name: "Enter manually" }));
    fireEvent.change(
      screen.getByRole("spinbutton", { name: /Actual distance/ }),
      { target: { value: "4" } },
    );
    fireEvent.change(screen.getByRole("textbox", { name: /^Duration/ }), {
      target: { value: "40:00" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: /^Note/ }), {
      target: { value: "New note" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Review entry" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm and save" }));
    const decision = await screen.findByRole("combobox", {
      name: /Activity on/,
    });
    fireEvent.change(decision, { target: { value: "merge" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm and save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /which recorded values/,
    );
    fireEvent.change(
      screen.getByRole("combobox", { name: /which recorded values/i }),
      { target: { value: "use-incoming" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Confirm and save" }));
    await waitFor(() => expect(saved).toHaveBeenCalledOnce());
    const activity = JSON.parse(window.localStorage.getItem(STORAGE_KEY)!)
      .logicalActivities.activities[0];
    expect(activity.versions[0].recorded.note).toBe("Earlier note");
    expect(activity.versions[1].recorded.note).toBe("New note");
    expect(activity.confirmed.confirmedAt).toBe("2026-11-24T12:00:00Z");
  });
  it.each([
    ["planned", session],
    ["unplanned", null],
  ] as const)(
    "reopens a review-later %s entry without crediting it until confirmed",
    async (_label, plannedSession) => {
      const data = createInitialData();
      data.journals.push({
        id: "older-unplanned",
        date: session.scheduledDate,
        actualDistanceMiles: 3,
        updatedAt: "2026-11-24T12:00:00Z",
      });
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      const saved = renderWorkflow(
        vi.fn(),
        undefined,
        undefined,
        plannedSession,
      );
      if (plannedSession)
        fireEvent.click(
          await screen.findByRole("tab", { name: "Enter manually" }),
        );
      fireEvent.change(
        await screen.findByRole("spinbutton", { name: /Actual distance/ }),
        { target: { value: "4" } },
      );
      fireEvent.change(screen.getByRole("textbox", { name: /^Duration/ }), {
        target: { value: "40:00" },
      });
      fireEvent.change(screen.getByRole("textbox", { name: /^Note/ }), {
        target: { value: "Keep this draft" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Review entry" }));
      fireEvent.click(screen.getByRole("button", { name: "Confirm and save" }));
      const decision = await screen.findByRole("combobox", {
        name: /Manual journal/,
      });
      fireEvent.change(decision, { target: { value: "review-later" } });
      fireEvent.click(screen.getByRole("button", { name: "Confirm and save" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(
        /Saved for review later/,
      );
      expect(saved).not.toHaveBeenCalled();
      let stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY)!);
      expect(stored.logicalActivities.activities).toHaveLength(0);
      expect(stored.logicalActivities.pending).toHaveLength(1);
      cleanup();
      const confirmed = renderWorkflow(
        vi.fn(),
        undefined,
        stored.logicalActivities.pending[0].id,
        plannedSession,
      );
      if (plannedSession)
        fireEvent.click(
          await screen.findByRole("tab", { name: "Enter manually" }),
        );
      expect(await screen.findByRole("textbox", { name: /^Note/ })).toHaveValue(
        "Keep this draft",
      );
      fireEvent.click(screen.getByRole("button", { name: "Review entry" }));
      fireEvent.click(screen.getByRole("button", { name: "Confirm and save" }));
      fireEvent.change(
        await screen.findByRole("combobox", { name: /Manual journal/ }),
        { target: { value: "keep-both" } },
      );
      fireEvent.click(screen.getByRole("button", { name: "Confirm and save" }));
      await waitFor(() => expect(confirmed).toHaveBeenCalledOnce());
      stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY)!);
      expect(stored.logicalActivities.pending).toHaveLength(0);
      expect(stored.logicalActivities.activities).toHaveLength(1);
      expect(stored.logicalActivities.activities[0].versions[0]).toMatchObject({
        plannedSessionId: plannedSession?.id ?? null,
        recorded: { outcome: plannedSession ? "completed" : "unplanned" },
      });
    },
  );
});
