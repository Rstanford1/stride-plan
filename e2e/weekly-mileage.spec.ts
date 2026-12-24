import { expect, test } from "@playwright/test";
import { applyConfirmation } from "../src/domain/logical-activity";
import { createInitialData } from "../src/domain/seed";

test("weekly mileage opens each confirmed run and leaves legacy mileage unlinked", async ({
  page,
}) => {
  const data = createInitialData();
  data.schemaVersion = 7;
  const runs = data.sessions.filter((s) => s.week === 1 && s.kind !== "rest");
  const date = runs[0].scheduledDate;
  data.journals = [
    {
      id: "legacy",
      sessionId: runs[1].id,
      date: runs[1].scheduledDate,
      actualDistanceMiles: 4.75,
      updatedAt: runs[1].scheduledDate + "T12:00:00Z",
    },
  ];
  for (const [index, sessionId] of [runs[0].id, null].entries()) {
    const date = runs[index === 0 ? 0 : runs.length - 1].scheduledDate;
    const time = date + "T12:00:00Z";
    const original = {
      id: "entry-" + index,
      date,
      sessionId: sessionId ?? undefined,
      actualDistanceMiles: index + 2.25,
      updatedAt: time,
    };
    const result = applyConfirmation(
      data.logicalActivities ?? { activities: [], commands: [] },
      {
        commandId: "command-" + index,
        activityId: "activity-" + index,
        eventId: "event-" + index,
        expectedRevision: null,
        assignedDate: date,
        plannedSessionId: sessionId,
        duplicateDecisions: [],
        sources: [
          {
            kind: "manual",
            sourceId: original.id,
            original,
            occurredAt: time,
            localDate: date,
            timezone: null,
          },
        ],
        recorded: {
          distanceMiles: original.actualDistanceMiles,
          durationSeconds: null,
          averageHr: null,
          outcome: sessionId ? "completed" : "unplanned",
          note: null,
          manualEntry: original,
          shoeAllocations: [],
        },
      },
      time,
    );
    if (result.status !== "confirmed")
      throw new Error("Synthetic run confirmation failed: " + result.status);
    data.logicalActivities = result.state;
  }
  await page.addInitScript(
    (snapshot) => localStorage.setItem("stride-plan:data:v1", snapshot),
    JSON.stringify(data),
  );

  await page.clock.setFixedTime(new Date(date + "T12:00:00"));
  await page.setViewportSize({ width: 640, height: 800 });
  for (const miles of ["2.25 mi", "3.25 mi"]) {
    await page.goto("/");
    await page.getByRole("button", { name: /^Analytics,/ }).click();
    await page.getByText("W1 mileage breakdown").press("Enter");
    const table = page.getByRole("table", { name: "W1 mileage details" });
    await expect(table.getByRole("button")).toHaveCount(2);
    await expect(
      table.getByRole("row").filter({ hasText: "4.75 mi" }).getByRole("button"),
    ).toHaveCount(0);
    await expect(table.getByText("4.75 mi")).toBeVisible();
    await expect(
      table.getByRole("row").filter({ hasText: "Unplanned run" }),
    ).toContainText("3.25 mi");
    await table
      .getByRole("button", { name: "View in History", exact: false })
      .filter({ hasText: miles })
      .press("Enter");
    await expect(page.getByRole("main")).toBeFocused();
    await expect(
      page.getByRole("button", { pressed: true }).filter({ hasText: miles }),
    ).toBeVisible();
  }
});
