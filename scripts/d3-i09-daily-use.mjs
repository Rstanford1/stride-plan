import assert from "node:assert/strict";
import { expect } from "@playwright/test";

export const checkpointManualTitle = "Synthetic threshold session";
const fitTitle = "Synthetic optional double";
const sourceEffective = "2026-11-17";
const dayMilliseconds = 86_400_000;

export function dailyUseFixture(sourceBytes, today) {
  const effectiveDate = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");
  const offset = Date.parse(effectiveDate) - Date.parse(sourceEffective);
  assert.equal(offset % dayMilliseconds, 0);
  const shift = (date) =>
    new Date(Date.parse(date) + offset).toISOString().slice(0, 10);
  const plan = JSON.parse(sourceBytes.toString("utf8"));
  for (const bounds of [plan.calendar, ...plan.weeks]) {
    bounds.startDate = shift(bounds.startDate);
    bounds.endDate = shift(bounds.endDate);
  }
  plan.calendar.weekStartsOn =
    new Date(plan.calendar.startDate + "T12:00:00Z").getUTCDay() || 7;
  for (const week of plan.weeks) {
    for (const day of week.days) day.date = shift(day.date);
  }
  return {
    planBytes: Buffer.from(JSON.stringify(plan)),
    effectiveDate,
    fitStart: new Date(effectiveDate + "T12:00:00Z"),
    movedFrom: shift("2026-11-21"),
    movedTo: shift("2026-11-20"),
  };
}

const navigation = (page) =>
  page.getByRole("navigation", { name: "Main navigation" });

export async function importActivateAndRearrange(page, fixture) {
  await navigation(page)
    .getByRole("button", { name: /^Training,/ })
    .click();
  const plan = page.getByRole("region", { name: "Active training plan" });
  await expect(plan).toContainText("No validated JSON plan is active.");
  await plan.getByLabel("Choose training plan JSON").setInputFiles({
    name: "synthetic-first-windows-candidate.json",
    mimeType: "application/json",
    buffer: fixture.planBytes,
  });
  await expect(
    plan.getByRole("heading", { name: "Review activation impact" }),
  ).toBeVisible();
  await expect(plan).toContainText("synthetic-plan · JSON 1.2");
  await plan
    .getByRole("button", { name: "Confirm activation from today" })
    .press("Enter");
  await expect(plan.getByRole("status")).toContainText(
    "Plan activated and saved",
  );
  await expect(plan).toContainText(
    "synthetic-plan · effective " + fixture.effectiveDate,
  );

  await navigation(page)
    .getByRole("button", { name: /^Today,/ })
    .click();
  await expect(page.getByRole("region", { name: "Daily plan" })).toContainText(
    checkpointManualTitle,
  );
  await navigation(page)
    .getByRole("button", { name: /^Training,/ })
    .click();
  await page.getByRole("button", { name: "Weekly Review" }).press("Enter");
  await expect(
    page.getByRole("heading", { name: "Weekly review" }),
  ).toBeVisible();
  const trainingViews = page.getByRole("navigation", {
    name: "Training views",
  });
  await trainingViews
    .getByRole("button", { name: "Plan", exact: true })
    .press("Enter");
  await page.getByRole("button", { name: "Rearrange week" }).press("Enter");
  const rows = page.locator(".rearrange-days > li");
  await expect(rows).toHaveCount(7);
  const fixedWorkout = rows.filter({ hasText: "Synthetic intervals" });
  await expect(
    fixedWorkout.getByRole("button", { name: /^Move / }),
  ).toBeDisabled();
  const moved = rows.nth(5);
  const rest = rows.nth(4);
  await expect(moved).toContainText("Prescribed easy mileage");
  await expect(rest).toContainText("Rest");
  await moved.getByRole("button", { name: /^Move / }).press("Enter");
  await rest.getByRole("button", { name: /^Swap with / }).press("Enter");
  const preview = page.getByRole("dialog", { name: "Preview week swap" });
  await expect(preview).toContainText("Prescribed easy mileage");
  await preview.getByRole("button", { name: "Confirm swap" }).press("Enter");
  await expect(
    page.getByRole("status").filter({ hasText: "Schedule swap saved." }),
  ).toBeVisible();
  await expect(moved).toContainText("Rest");
  await expect(rest).toContainText("Prescribed easy mileage");
  await page.getByRole("button", { name: "Done", exact: true }).press("Enter");
  await expect(
    page.getByRole("table", { name: "Week 1 schedule" }),
  ).toBeVisible();
  console.log(
    "Installed synthetic JSON 1.2 activation, Today, Training, and keyboard rearrangement passed.",
  );
}

export async function reviewAndCorrectFit(page, fileName, fixture) {
  await navigation(page)
    .getByRole("button", { name: /^Activities,/ })
    .click();
  await page.getByRole("button", { name: "Needs Review" }).click();
  const queue = page.getByRole("group", { name: "Activities needing review" });
  await queue.getByRole("button").filter({ hasText: fileName }).press("Enter");
  await page
    .getByRole("button", { name: "Review", exact: true })
    .press("Enter");

  const dialog = page.getByRole("dialog", { name: "Review FIT recording" });
  await dialog.getByLabel("Training date").fill(fixture.effectiveDate);
  const fitOption = dialog.getByRole("option").filter({ hasText: fitTitle });
  await expect(fitOption).toHaveCount(1);
  const plannedSessionId = await fitOption.getAttribute("value");
  assert.ok(plannedSessionId, "The FIT session needs an assigned identity.");
  await dialog
    .getByRole("combobox", { name: "Planned session" })
    .selectOption(plannedSessionId);
  await dialog.getByRole("radio", { name: /^Keep Both/ }).check();
  await dialog
    .getByRole("button", { name: "Continue to Group" })
    .press("Enter");
  await dialog
    .getByRole("group", { name: "Recording roles" })
    .getByRole("combobox")
    .selectOption("Work");
  await dialog
    .getByRole("button", { name: "Continue to Feedback" })
    .press("Enter");
  await dialog
    .getByRole("combobox", { name: "Plan outcome" })
    .selectOption("completed");
  await dialog
    .getByRole("combobox", { name: /^Shoes for synthetic-native-recovery/ })
    .selectOption("shoe-workout");
  await dialog
    .getByRole("textbox", { name: /^Notes/ })
    .fill("Synthetic FIT confirmation");
  await dialog
    .getByRole("button", { name: "Preview confirmation" })
    .press("Enter");
  await dialog.getByRole("button", { name: "Confirm activity" }).press("Enter");
  await expect(dialog).toBeHidden();
  await expect(
    queue.getByRole("button").filter({ hasText: fileName }),
  ).toHaveCount(0);

  await page.getByRole("button", { name: "History", exact: true }).click();
  const history = page.getByRole("group", { name: "Confirmed activities" });
  await expect(history.getByRole("button")).toHaveCount(2);
  await history
    .getByRole("button")
    .filter({ hasText: fitTitle })
    .press("Enter");
  await page
    .getByRole("button", { name: "Correct FIT feedback" })
    .press("Enter");
  const correction = page.getByRole("dialog", { name: "Correct FIT feedback" });
  const notes = correction.getByRole("textbox", { name: /^Notes/ });
  await expect(notes).toHaveValue("Synthetic FIT confirmation");
  await notes.fill("Synthetic FIT correction");
  await correction
    .getByRole("combobox", { name: /synthetic-native-recovery/ })
    .selectOption("shoe-daily-trainer");
  await correction
    .getByRole("textbox", { name: "Correction reason" })
    .fill("Synthetic shoe attribution correction");
  await correction
    .getByRole("button", { name: "Save correction" })
    .press("Enter");
  await expect(correction).toBeHidden();
  await expect(page.getByText("Correction saved.")).toBeVisible();
  await expect(history.getByRole("button")).toHaveCount(2);

  await navigation(page)
    .getByRole("button", { name: /^Shoes,/ })
    .click();
  await expect(
    page.getByRole("button", { name: /Daily trainer/ }),
  ).toContainText("3.1 mi");
  await expect(
    page.getByRole("button", { name: /Workout shoe/ }),
  ).toContainText("4.5 mi");
  console.log(
    "Installed FIT review, confirmation, revision and single-credit shoe attribution passed.",
  );
}

export function assertIntegratedSnapshot(snapshot, fitHash, fixture) {
  const moved = snapshot.sessions.find(
    (session) => session.sourceSessionId === "session-6",
  );
  assert.equal(moved?.originalDate, fixture.movedFrom);
  assert.equal(moved?.scheduledDate, fixture.movedTo);
  const activities = snapshot.logicalActivities.activities;
  assert.equal(
    activities.length,
    2,
    "Each synthetic physical activity must be credited exactly once.",
  );
  const fit = activities.find((item) =>
    item.versions[0].sources.some((source) => source.kind === "fit"),
  );
  assert.ok(fit);
  assert.equal(fit.versions.length, 2);
  assert.deepEqual(fit.versions[1].sources, fit.versions[0].sources);
  assert.equal(fit.versions[0].sources[0].sourceHash, fitHash);
  assert.equal(fit.versions[1].assignedDate, fixture.effectiveDate);
  const fitSession = snapshot.sessions.find(
    (session) => session.id === fit.versions[1].plannedSessionId,
  );
  assert.equal(fitSession?.sourceSessionId, "optional-double");
  assert.equal(fitSession?.completionClass, "flexible");
  const manual = activities.find((item) =>
    item.versions[0].sources.some((source) => source.kind === "manual"),
  );
  const manualSession = snapshot.sessions.find(
    (session) => session.id === manual?.versions.at(-1)?.plannedSessionId,
  );
  assert.equal(manualSession?.sourceSessionId, "session-2");
  assert.equal(manualSession?.completionClass, "core");
  assert.equal(fit.versions[1].recorded.note, "Synthetic FIT correction");
  assert.equal(fit.versions[1].recorded.outcome, "completed");
  assert.equal(fit.versions[1].recorded.shoeAllocations.length, 1);
  assert.equal(
    fit.versions[1].recorded.shoeAllocations[0].shoeId,
    "shoe-daily-trainer",
  );
  assert.ok(
    Math.abs(fit.versions[1].recorded.distanceMiles - 5000 / 1609.344) < 1e-6,
  );
}
