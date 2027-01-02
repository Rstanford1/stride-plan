import { checkAccessibility } from "./accessibility";
import { workoutWithPaces } from "./workout-with-paces";
import { test, expect } from "@playwright/test";
import { applyConfirmation } from "../src/domain/logical-activity";
import { createInitialData } from "../src/domain/seed";
import { createFitFixture } from "../src/test/fit-fixture";

const origin = "http://127.0.0.1:41739";

test.beforeEach(async ({ page, context }) => {
  // A fresh Playwright context owns its storage. Never attach to an existing profile.
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    await route.continue();
  });
  await context.routeWebSocket("**/*", (socket) => {
    const url = new URL(socket.url());
    if (url.protocol === "ws:" && url.host === "127.0.0.1:41739") {
      socket.connectToServer();
    } else {
      socket.close({ code: 1008, reason: "External network blocked" });
    }
  });
  await page.addInitScript(() => {
    if (
      location.origin !== "http://127.0.0.1:41739" ||
      "__TAURI_INTERNALS__" in window ||
      (!sessionStorage.getItem("i13-isolated") && localStorage.length !== 0)
    ) {
      throw new Error("Isolated browser environment unavailable");
    }
    sessionStorage.setItem("i13-isolated", "yes");
  });
  await page.goto("/");
  expect(
    await page.evaluate(() => sessionStorage.getItem("i13-isolated")),
  ).toBe("yes");
  await expect(
    page.getByRole("navigation", { name: "Main navigation" }),
  ).toBeVisible();
});

test("blocks external HTTP and WebSocket traffic and service workers", async ({
  page,
  context,
}) => {
  const failedRequest = page.waitForEvent("requestfailed", {
    predicate: (request) =>
      request.url() === "https://example.invalid/i13-network-probe",
  });
  const result = await page.evaluate(async () => {
    const http = await fetch("https://example.invalid/i13-network-probe").then(
      () => "allowed",
      () => "blocked",
    );
    const websocket = await new Promise<{ code: number; reason: string }>(
      (resolve) => {
        const socket = new WebSocket("wss://example.invalid/i13-network-probe");
        socket.addEventListener("close", (event) =>
          resolve({ code: event.code, reason: event.reason }),
        );
      },
    );
    await navigator.serviceWorker.register("/i13-nonexistent-worker.js");
    const serviceWorker = (await navigator.serviceWorker.getRegistrations())
      .length;
    return { http, websocket, serviceWorker };
  });
  expect(result).toEqual({
    http: "blocked",
    websocket: { code: 1008, reason: "External network blocked" },
    serviceWorker: 0,
  });
  expect((await failedRequest).failure()?.errorText).toBe("net::ERR_FAILED");
  expect(context.serviceWorkers()).toHaveLength(0);
});

test("launches without runtime errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", () => errors.push("runtime error (details omitted)"));
  await page.reload();
  await expect(
    page.getByRole("navigation", { name: "Main navigation" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("navigates all six destinations", async ({ page }) => {
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  for (const name of [
    "Today",
    "Training",
    "Activities",
    "Analytics",
    "Shoes",
    "Settings",
  ]) {
    const button = nav.getByRole("button", { name: new RegExp(`^${name},`) });
    await button.click();
    await expect(button).toHaveAttribute("aria-current", "page");
    await expect(page.locator("main")).toBeVisible();
  }
});

for (const scheme of ["light", "dark"] as const) {
  test(`renders system ${scheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await expect(page.locator("html")).toHaveCSS("color-scheme", scheme);
    const loadedFonts = await page.evaluate(async () => {
      const faces = await document.fonts.load(
        '500 13px "Inter"',
        "Stride Plan",
      );
      return faces.map((face) => face.status);
    });
    expect(loadedFonts).toEqual(["loaded"]);
    await expect(page.locator("html")).toHaveCSS(
      "background-color",
      scheme === "light" ? "rgb(250, 250, 250)" : "rgb(20, 20, 20)",
    );
  });
}

test("follows changes to system theme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveCSS("color-scheme", "light");
});

test("keyboard shortcut moves focus to content", async ({ page }) => {
  await page.keyboard.press("Alt+6");
  await expect(page.locator("#main-content")).toBeFocused();
  await expect(
    page.getByRole("button", { name: "Settings, Alt+6" }),
  ).toHaveAttribute("aria-current", "page");
  const start = page.getByRole("tab", { name: "Start" });
  await start.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Get files" })).toBeFocused();
  await expect(page.getByRole("tab", { name: "Get files" })).toHaveCSS(
    "outline-style",
    "solid",
  );
});

for (const fixture of ["valid-1.2-40.json", "valid-workout.json"]) {
  test(`validates and previews synthetic ${fixture}`, async ({ page }) => {
    await page.getByRole("button", { name: "Settings, Alt+6" }).click();
    await page.getByRole("tab", { name: "Import", exact: true }).click();
    await page
      .getByLabel("JSON training-plan file")
      .setInputFiles(`src/domain/__fixtures__/training-plan/${fixture}`);
    await expect(page.getByText("Validation preview")).toBeVisible();
    await expect(
      page.getByText("Plan validated. Review the preview before saving."),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Save as draft" }),
    ).toBeDisabled();
    if (fixture === "valid-workout.json") {
      const schedule = page.getByRole("region", { name: "Draft schedule" });
      await expect(schedule).toBeVisible();
      const next = schedule.getByRole("button", {
        name: "Synthetic optional second run",
      });
      for (const width of [1366, 680]) {
        await page.setViewportSize({ width, height: 768 });
        const current = schedule.getByRole("button", {
          name: "Synthetic workout",
          exact: true,
        });
        await current.press("Enter");
        await expect(
          page.getByText("Workout structure: complete"),
        ).toBeVisible();
        await current.press("Tab");
        await expect(next).toBeFocused();
        expect(
          await next.evaluate((element) => element.matches(":focus-visible")),
        ).toBe(true);
        await next.press("Enter");
        const detail = page.getByRole("region", {
          name: "Synthetic optional second run",
        });
        await expect(
          detail.getByText("Optional 2 mile second run."),
        ).toBeVisible();
        const scheduleBox = await schedule.boundingBox();
        const detailBox = await detail.boundingBox();
        expect(scheduleBox).not.toBeNull();
        expect(detailBox).not.toBeNull();
        if (width > 900) {
          expect(detailBox!.x).toBeGreaterThan(scheduleBox!.x);
          expect(
            scheduleBox!.width / (scheduleBox!.width + detailBox!.width),
          ).toBeCloseTo(0.4, 1);
        } else {
          expect(detailBox!.y).toBeGreaterThan(scheduleBox!.y);
          expect(detailBox!.width).toBeCloseTo(scheduleBox!.width, 0);
        }
      }
    }
  });
}

test("@a11y Settings keeps portable export unavailable without native storage", async ({
  page,
}) => {
  await page.setViewportSize({ width: 480, height: 800 });
  await page.getByRole("button", { name: "Settings, Alt+6" }).press("Enter");
  const panel = page.getByRole("region", {
    name: "Portable backup",
    exact: true,
  });
  await expect(
    panel.getByRole("button", { name: "Export portable backup" }),
  ).toBeDisabled();
  await expect(
    panel.getByRole("button", { name: "Inspect portable backup" }),
  ).toBeDisabled();
  await expect(panel.getByText("Last verified export")).toHaveCount(0);
  await expect(
    panel.getByText("Portable export uses the Windows app."),
  ).toBeVisible();
  await checkAccessibility(panel);
});

test("rejects invalid plan with feedback", async ({ page }) => {
  await page.getByRole("button", { name: "Settings, Alt+6" }).click();
  await page.getByRole("tab", { name: "Import", exact: true }).click();
  await page
    .getByLabel("JSON training-plan file")
    .setInputFiles(
      "src/domain/__fixtures__/training-plan/invalid-missing-unit.json",
    );
  await expect(page.getByRole("alert")).toContainText("No draft was saved");
});

test("reports invalid FIT and browser preservation limitation", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Settings, Alt+6" }).click();
  await expect(
    page.getByText(
      /browser development cannot provide durable source-file preservation/,
    ),
  ).toBeVisible();
  await page.locator('input[type="file"][accept=".fit"]').setInputFiles({
    name: "synthetic.fit",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("invalid synthetic FIT"),
  });
  await expect(
    page.getByRole("status").filter({ hasText: "1 failed" }),
  ).toBeVisible();
});

test("imports FIT from run entry through the shared Settings workflow", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-11-18T12:00:00"));
  await page.setViewportSize({ width: 680, height: 768 });
  await page.reload();
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  const file = (name: string, start: string) => ({
    name,
    mimeType: "application/octet-stream",
    buffer: Buffer.from(createFitFixture({ start: new Date(start) })),
  });
  const existing = file("settings-existing.fit", "2026-11-20T12:00:00Z");
  const newRun = file("from-run-entry.fit", "2026-11-18T12:00:00Z");
  await nav.getByRole("button", { name: /^Settings,/ }).click();
  await page.locator('input[accept=".fit"]').setInputFiles(existing);
  await expect(
    page.getByRole("status").filter({ hasText: "1 ready to review" }),
  ).toBeVisible();

  await nav.getByRole("button", { name: /^Today,/ }).click();
  await page.getByRole("button", { name: "Log this run" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Import FIT files" }).press("Enter");
  const choose = dialog.getByRole("button", { name: "Choose FIT files" });
  await choose.focus();
  await expect(choose).toBeFocused();
  expect(
    await choose.evaluate((button) => button.matches(":focus-visible")),
  ).toBe(true);
  const chooserPending = page.waitForEvent("filechooser");
  await choose.press("Enter");
  const chooser = await chooserPending;
  await chooser.setFiles([
    existing,
    newRun,
    {
      ...newRun,
      name: "invalid.fit",
      buffer: Buffer.from("invalid synthetic FIT"),
    },
  ]);
  await expect(dialog.getByRole("status")).toHaveText(
    "1 ready to review · 1 exact duplicate(s) skipped · 1 failed",
  );
  await expect(dialog.getByText(/^invalid.fit:/)).toBeVisible();
  await dialog
    .getByRole("button", { name: "Review imported activities" })
    .press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("main")).toBeFocused();
  await expect(
    page.getByRole("button", { name: "Needs Review" }),
  ).toHaveAttribute("aria-current", "page");
  const queue = page.getByRole("group", { name: "Activities needing review" });
  await expect(queue.getByRole("button")).toHaveCount(2);
  await expect(
    queue.getByRole("button", { name: /^from-run-entry.fit/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await nav.getByRole("button", { name: /^Today,/ }).click();
  await expect(
    page.getByRole("button", { name: "Log this run" }).first(),
  ).toBeVisible();
});

test("navigation remains usable at a constrained width", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 700 });
  const button = page.getByRole("button", { name: "Settings, Alt+6" });
  await button.click();
  await expect(button).toHaveAttribute("aria-current", "page");
  await expect(
    page.getByRole("heading", { name: "Settings", exact: true }),
  ).toBeInViewport();
});

test("Today browses weeks independently and expands a planned workout", async ({
  page,
}) => {
  const heading = await page
    .getByRole("heading", { level: 1 })
    .first()
    .textContent();
  await page.getByRole("button", { name: "Next week" }).click();
  await expect(page.getByRole("heading", { level: 1 }).first()).toHaveText(
    heading!,
  );
  await page.getByRole("button", { name: "Today", exact: true }).click();
  const expand = page.getByRole("button", { name: /^Expand / }).first();
  if (await expand.count()) {
    await expand.click();
    await expect(
      page.getByRole("button", { name: /^Collapse / }).first(),
    ).toHaveAttribute("aria-expanded", "true");
  }
  await page
    .getByRole("navigation", { name: "Week dates" })
    .getByRole("button")
    .first()
    .click();
  await expect(
    page
      .getByRole("navigation", { name: "Week dates" })
      .getByRole("button")
      .first(),
  ).toHaveAttribute("aria-current", "date");
});

test("Today moves its current-day marker across midnight without changing selection", async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2026, 10, 8, 23, 58) });
  await page.clock.pauseAt(new Date(2026, 10, 8, 23, 59, 50));
  await page.reload();
  const dates = page.getByRole("navigation", { name: "Week dates" });
  await expect(
    dates.getByRole("button", { name: "Sunday, November 8, 2026, today" }),
  ).toBeVisible();
  const saturday = dates.getByRole("button", {
    name: "Saturday, November 7, 2026",
  });
  await saturday.click();
  await page.clock.fastForward(10_000);
  await expect(saturday).toHaveAttribute("aria-current", "date");
  await expect(
    dates.getByRole("button", {
      name: "Sunday, November 8, 2026",
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Next week" }).click();
  const monday = dates.getByRole("button", {
    name: "Monday, November 9, 2026, today",
  });
  await expect(monday).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Saturday, November 7", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(monday).toHaveAttribute("aria-current", "date");
});

test("Today date strip fits narrow viewport in both themes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 520, height: 700 });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const nav = page.getByRole("navigation", { name: "Week dates" });
    await expect(nav.getByRole("button")).toHaveCount(7);
    expect(
      await nav.evaluate(
        (element) => element.scrollWidth <= element.clientWidth,
      ),
    ).toBe(true);
  }
});

test("Today controls work by keyboard with visible focus", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-18T12:00:00"));
  await page.reload();
  const previous = page.getByRole("button", { name: "Previous week" });
  await previous.focus();
  await expect(previous).toBeFocused();
  await expect(previous).toHaveCSS("outline-style", "solid");
  const selected = await page
    .getByRole("heading", { level: 1 })
    .first()
    .textContent();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 }).first()).toHaveText(
    selected!,
  );
  await page.getByRole("button", { name: "Today", exact: true }).click();
  const expand = page.getByRole("button", { name: /^Expand / }).first();
  await expect(expand).toBeVisible();
  await expand.focus();
  await page.keyboard.press("Space");
  await expect(
    page.getByRole("button", { name: /^Collapse / }).first(),
  ).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Space");
  await expect(
    page.getByRole("button", { name: /^Expand / }).first(),
  ).toHaveAttribute("aria-expanded", "false");
});

test("@a11y logs an unplanned run on a Rest day without changing the plan", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(2026, 10, 20, 12));
  await page.setViewportSize({ width: 680, height: 768 });
  await page.reload();
  const daily = page.getByRole("region", { name: "Daily plan" });
  await expect(daily.getByRole("heading", { name: "Rest day" })).toBeVisible();
  const progress = page.getByRole("region", { name: "Week progress" });
  const due = progress
    .getByText("Due core complete")
    .locator("..")
    .locator("strong");
  const dueBefore = await due.textContent();

  const log = page.getByRole("button", { name: "Log unplanned run" });
  await log.press("Enter");
  const dialog = page.getByRole("dialog", { name: /Unplanned run/ });
  const distance = dialog.getByRole("spinbutton", { name: /Actual distance/ });
  await expect(distance).toHaveValue("");
  await distance.fill("3.25");
  await dialog.getByLabel(/^Local start time/).fill("06:45");
  await dialog
    .getByRole("combobox", { name: /^Run type/ })
    .selectOption("easy");
  await dialog
    .getByRole("combobox", { name: /^Environment/ })
    .selectOption("treadmill");
  await dialog.getByRole("textbox", { name: /^Duration/ }).fill("30:10");
  await dialog
    .getByRole("combobox", { name: /^Shoes/ })
    .selectOption("shoe-daily-trainer");
  await dialog
    .getByRole("textbox", { name: /^Note/ })
    .fill("Synthetic unplanned entry.");
  await dialog.getByRole("button", { name: "Easy 4", exact: true }).click();
  await dialog.getByRole("button", { name: "Review entry" }).press("Enter");
  await expect(dialog.getByText("Unplanned", { exact: true })).toBeVisible();
  await expect(dialog.getByText("06:45", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Easy", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Treadmill", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Confirm and save" }).press("Enter");
  await expect(dialog).toBeHidden();
  await expect(daily.getByRole("heading", { name: "Rest day" })).toBeVisible();
  await expect(due).toHaveText(dueBefore ?? "");
  const other = page.getByRole("region", { name: "Other activities" });
  await expect(other.getByText("Recorded: 3.25 mi · 30:10")).toBeVisible();
  await page.reload();
  await other
    .getByRole("button", { name: "View other activity" })
    .press("Enter");
  await expect(page.getByText("Synthetic unplanned entry.")).toBeVisible();
  await expect(page.getByText("06:45", { exact: true })).toBeVisible();
  await expect(page.getByText("Treadmill", { exact: true })).toBeVisible();

  const history = page.getByRole("group", { name: "Confirmed activities" });
  const record = history.getByRole("button");
  const correct = page.getByRole("button", { name: "Correct manual run" });
  const correction = page.getByRole("dialog", { name: "Correct manual run" });
  const revisedDistance = correction.getByRole("spinbutton", {
    name: /Actual distance/,
  });
  await expect(record).toHaveCount(1);
  await correct.press("Enter");
  await expect(revisedDistance).toHaveValue("3.25");
  await revisedDistance.fill("3.75");
  await expect(correction.getByLabel(/^Local start time/)).toHaveValue("06:45");
  await correction.getByLabel(/^Local start time/).fill("07:00");
  await revisedDistance.press("Escape");
  await expect(correction).toBeHidden();
  await expect(correct).toBeFocused();
  await expect(record).toContainText("3.25 mi");

  await correct.press("Enter");
  await expect(revisedDistance).toHaveValue("3.25");
  await revisedDistance.fill("3.75");
  await expect(correction.getByLabel(/^Local start time/)).toHaveValue("06:45");
  await expect(
    correction.getByRole("combobox", { name: /^Run type/ }),
  ).toHaveValue("easy");
  await correction.getByLabel(/^Local start time/).fill("06:55");
  await correction
    .getByRole("combobox", { name: /^Run type/ })
    .selectOption("recovery");
  await correction
    .getByRole("combobox", { name: /^Environment/ })
    .selectOption("outdoor");
  await correction
    .getByRole("combobox", { name: /^Shoes/ })
    .selectOption("shoe-workout");
  await correction
    .getByRole("button", { name: "Moderate 6", exact: true })
    .click();
  await correction.getByRole("button", { name: "Review entry" }).press("Enter");
  await correction
    .getByRole("button", { name: "Confirm and save" })
    .press("Enter");
  await expect(correction).toBeHidden();
  await expect(correct).toBeFocused();
  await expect(record).toHaveCount(1);
  await expect(record).toHaveAttribute("aria-pressed", "true");
  await expect(record).toContainText("3.75 mi");
  await expect(record).toContainText("Corrected");
  await expect(page.getByText("Correction history")).toBeVisible();

  await page.reload();
  await expect(daily.getByRole("heading", { name: "Rest day" })).toBeVisible();
  await expect(due).toHaveText(dueBefore ?? "");
  await expect(other.getByText("Recorded: 3.75 mi · 30:10")).toBeVisible();
  await page.getByRole("button", { name: /^Analytics,/ }).click();
  const recent = page.getByRole("region", { name: "Recent activity results" });
  await expect(recent.getByRole("row")).toHaveCount(2);
  await expect(recent.getByRole("cell", { name: "3.75 mi" })).toBeVisible();
  await expect(recent.getByRole("cell", { name: "30:10" })).toBeVisible();
  await recent.getByRole("button", { name: /View in History/ }).press("Enter");
  await expect(
    page.getByRole("button", { name: /3.75 mi.*Corrected/, pressed: true }),
  ).toBeVisible();
  await expect(page.locator(".activity-detail")).toContainText("06:55");
  await page.getByRole("button", { name: /^Analytics,/ }).click();
  await page
    .getByRole("navigation", { name: "Analytics views" })
    .getByRole("button", { name: "Training", exact: true })
    .press("Enter");
  const effort = page.locator("section").filter({
    has: page.getByRole("heading", { name: "Recorded RPE" }),
  });
  await effort.scrollIntoViewIfNeeded();
  await expect(effort.locator(".recharts-scatter-symbol")).toBeInViewport({
    ratio: 1,
  });
  await expect(
    effort.locator(".recharts-xAxis .recharts-cartesian-axis-tick-value"),
  ).toHaveText(["Nov 20"]);
  await effort.getByText("View as table").press("Enter");
  expect(
    await effort.evaluate(
      (node) => node.getBoundingClientRect().right <= window.innerWidth,
    ),
  ).toBe(true);
  await expect(effort.getByRole("row")).toHaveCount(2);
  await expect(
    effort.getByRole("cell", { name: "6/10", exact: true }),
  ).toBeVisible();
  await expect(
    effort.getByRole("cell", { name: "4/10", exact: true }),
  ).toHaveCount(0);
  const mix = page.getByRole("region", { name: "Run-type mix" });
  await expect(mix.getByRole("row")).toHaveCount(2);
  await expect(mix.getByRole("row", { name: "Recovery 1" })).toBeVisible();
  const mixCounts = mix.getByLabel("Run-type counts");
  await expect(mixCounts).toHaveText("1 of 1 classified");
  await mix.locator(".mix-bar span").hover();
  await expect(mixCounts).toHaveText("Recovery · 1 of 1 confirmed");
  await mix.getByRole("button", { name: "Reset mix" }).press("Enter");
  await expect(mixCounts).toHaveText("1 of 1 classified");
  const recovery = mix.getByRole("button", { name: "Recovery", exact: true });
  await recovery.press("Enter");
  await expect(recovery).toHaveAttribute("aria-pressed", "true");
  await expect(mix.getByRole("listitem")).toHaveCount(1);
  await mix
    .getByRole("button", { name: /06:55.*3.75 mi.*View in History/ })
    .press("Enter");
  await expect(
    page.getByRole("button", { name: /3.75 mi.*Corrected/, pressed: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /^Analytics,/ }).click();
  await page
    .getByRole("navigation", { name: "Analytics views" })
    .getByRole("button", { name: "Training", exact: true })
    .press("Enter");
  await effort.getByText("View as table").press("Enter");
  await expect(effort.getByLabel("Selected effort")).toContainText(
    "RPE 6/10 · 3.75 mi",
  );
  await effort
    .getByRole("table")
    .getByRole("button", { name: /View in History/ })
    .press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await expect(
    page.getByRole("button", { name: /3.75 mi.*Corrected/, pressed: true }),
  ).toBeVisible();
  await expect(page.locator(".activity-detail")).toContainText("06:55");
  await page.getByRole("button", { name: /^Today,/ }).click();
  const reopened = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("stride-plan:data:v1")!),
  );
  const versions = reopened.logicalActivities.activities[0].versions;
  expect(versions).toHaveLength(2);
  expect(versions[1].sources).toEqual(versions[0].sources);
  expect(versions[1].sources[0]).toMatchObject({
    occurredAt: null,
    timezone: null,
    original: {
      localStartTime: "06:45",
      runType: "easy",
      environment: "treadmill",
    },
  });
  expect(versions[1].recorded.manualEntry).toMatchObject({
    localStartTime: "06:55",
    runType: "recovery",
    environment: "outdoor",
  });
  await other
    .getByRole("button", { name: "View other activity" })
    .press("Enter");
  await expect(page.getByText("06:55", { exact: true })).toBeVisible();
  await expect(page.getByText("Outdoor", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^Shoes,/ }).click();
  await expect(
    page.getByRole("button", { name: /Daily trainer/ }),
  ).toContainText("0 mi");
  await expect(
    page.getByRole("button", { name: /Workout shoe/ }),
  ).toContainText("3.8 mi");
  await expect(
    page.getByText("No confirmed activity allocations for this shoe."),
  ).toBeVisible();
  await page.getByRole("button", { name: /Workout shoe/ }).press("Enter");
  const ledger = page.getByRole("region", {
    name: "Confirmed mileage allocations",
  });
  await expect(ledger.getByRole("row")).toHaveCount(2);
  await expect(ledger.getByRole("cell", { name: "3.75 mi" })).toBeVisible();
  await page.getByRole("button", { name: "Edit shoe" }).click();
  await page.getByLabel("Nickname").fill("Blue pair");
  await page.getByLabel("Category").selectOption("Trail Shoe");
  await page.getByLabel("Mileage goal").fill("400");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("button", { name: "Retire shoe" }).click();
  await expect(
    page.getByRole("button", { name: "Reactivate shoe" }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: /^Shoes,/ }).click();
  const retired = page.getByText("Retired shoes (1)", { exact: true });
  const bluePair = page.getByRole("button", { name: /Blue pair.*Retired/ });
  await expect(bluePair).toBeHidden();
  await retired.press("Enter");
  await bluePair.press("Enter");
  await expect(bluePair).toHaveAttribute("aria-pressed", "true");
  await page.setViewportSize({ width: 480, height: 800 });
  await expect(ledger.getByRole("row")).toHaveCount(2);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.setViewportSize({ width: 1280, height: 800 });
  const list = page.getByRole("region", { name: "Your shoes" });
  const detail = page.getByRole("region", { name: "Blue pair" });
  const ratio =
    (await list.boundingBox())!.width / (await detail.boundingBox())!.width;
  expect(ratio).toBeGreaterThan(0.5);
  expect(ratio).toBeLessThan(0.58);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await checkAccessibility(list);
    await checkAccessibility(detail);
  }
  await expect(page.getByText("Trail Shoe", { exact: true })).toBeVisible();
  await expect(page.getByText(/Mileage goal.*400/)).toBeVisible();
  await expect(detail.getByText(/396\.25 mi remaining/)).toBeVisible();
  await detail.getByRole("button", { name: "Edit shoe" }).click();
  await detail.getByLabel("Mileage goal").fill("3");
  await detail.getByRole("button", { name: "Save changes" }).click();
  await expect(detail.getByText(/0\.75 mi over goal/)).toBeVisible();
  await expect(ledger.getByRole("cell", { name: "3.75 mi" })).toBeVisible();
  await page.getByRole("button", { name: "Reactivate shoe" }).click();
  await expect(
    page.getByRole("button", { name: /Blue pair.*Active/ }),
  ).toBeVisible();
  await expect(ledger.getByRole("row")).toHaveCount(2);
  await expect(ledger.getByRole("cell", { name: "3.75 mi" })).toBeVisible();
  await expect(retired).toHaveCount(0);
  await ledger.getByRole("button", { name: "View in History" }).press("Enter");
  await expect(
    page.getByRole("button", { pressed: true }).filter({ hasText: "3.75 mi" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /^Today,/ }).click();
  await page.getByRole("button", { name: "Log unplanned run" }).click();
  const shoes = dialog.getByRole("combobox", { name: /^Shoes/ });
  await expect(shoes).toHaveValue("");
  await expect(shoes.locator('option[value="shoe-workout"]')).toHaveText(
    "Blue pair — 3.8 mi",
  );
});

test("confirms, retries and corrects one manual run without double-crediting shoes", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-11-18T12:00:00"));
  await page.reload();
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  const daily = page.getByRole("button", { name: /Daily trainer/ });
  const workout = page.getByRole("button", { name: /Workout shoe/ });
  const dialog = page.getByRole("dialog");
  const shoe = dialog.getByRole("combobox", { name: /^Shoes/ });

  async function confirm() {
    await dialog.getByRole("button", { name: "Review entry" }).click();
    await dialog.getByRole("button", { name: "Confirm and save" }).click();
    await expect(dialog).toBeHidden();
  }

  async function reopen() {
    await navigation.getByRole("button", { name: /^Today,/ }).click();
    await expect(
      page.getByRole("button", { name: /^Collapse / }).first(),
    ).toHaveAttribute("aria-expanded", "true");
    await page.getByRole("button", { name: "Update entry" }).click();
  }

  await page
    .getByRole("button", { name: /^Expand / })
    .first()
    .click();
  await page.getByRole("button", { name: "Log this run" }).click();
  await expect(shoe).toHaveValue("");
  const distance = dialog.getByRole("spinbutton", { name: /Actual distance/ });
  await expect(distance).toHaveValue("");
  const copy = dialog.getByRole("button", { name: "Use planned distance" });
  await distance.press("Tab");
  await expect(copy).toBeFocused();
  expect(
    await copy.evaluate((button) => button.matches(":focus-visible")),
  ).toBe(true);
  await copy.press("Enter");
  await expect(distance).not.toHaveValue("");
  await distance.fill("4.5");
  await dialog.getByRole("textbox", { name: /^Duration/ }).fill("42:21");
  await dialog
    .getByRole("spinbutton", { name: /^Average heart rate/ })
    .fill("155");
  await dialog.getByRole("button", { name: /^Easy 4$/ }).click();
  await shoe.selectOption("shoe-daily-trainer");
  await confirm();
  await expect(page.getByText("155 bpm", { exact: true })).toBeVisible();
  await expect(page.getByText("4/10", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Daily trainer · 4.50 mi", { exact: true }),
  ).toBeVisible();
  const weeklyProgress = page.getByRole("region", { name: "Week progress" });
  await expect(weeklyProgress.getByText("Confirmed mileage")).toBeVisible();
  await expect(
    weeklyProgress.getByText("4.5 mi", { exact: true }),
  ).toBeVisible();

  await navigation.getByRole("button", { name: /^Shoes,/ }).click();
  await expect(daily).toContainText("4.5 mi");
  await expect(workout).toContainText("0 mi");

  await reopen();
  await expect(shoe).toHaveValue("shoe-daily-trainer");
  await confirm();
  await navigation.getByRole("button", { name: /^Shoes,/ }).click();
  await expect(daily).toContainText("4.5 mi");

  await reopen();
  await shoe.selectOption("shoe-workout");
  await confirm();
  await page.reload();
  await navigation.getByRole("button", { name: /^Shoes,/ }).click();
  await expect(daily).toContainText("0 mi");
  await expect(workout).toContainText("4.5 mi");

  for (const [width, height] of [
    [680, 768],
    [1366, 768],
    [1440, 900],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    await navigation.getByRole("button", { name: /^Today,/ }).press("Enter");
    if (width >= 1366) {
      const scrollRoom = await page.evaluate(
        () => document.scrollingElement!.scrollHeight - window.innerHeight,
      );
      expect(scrollRoom).toBeLessThanOrEqual(0);
    }
    const viewActivity = page.getByRole("button", {
      name: /^View activity for /,
    });
    await viewActivity.focus();
    await expect(viewActivity).toBeFocused();
    expect(
      await viewActivity.evaluate((button) => button.matches(":focus-visible")),
    ).toBe(true);
    await viewActivity.press("Enter");
    await expect(page.getByRole("main")).toBeFocused();
    await expect(
      page.getByRole("button", { name: "History", exact: true }),
    ).toHaveAttribute("aria-current", "page");
  }
  const history = page.getByRole("group", { name: "Confirmed activities" });
  const record = history.getByRole("button");
  await expect(record).toHaveCount(1);
  await expect(record).toContainText("4.50 mi");
  await expect(record).toContainText("Corrected");
  await expect(record).toHaveAttribute("aria-pressed", "true");
  const activityViews = page.getByRole("navigation", {
    name: "Activity views",
  });
  await activityViews.getByRole("button", { name: "Needs Review" }).click();
  await expect(
    page.getByRole("heading", { name: "Activity review" }),
  ).toBeVisible();
  await activityViews.getByRole("button", { name: "History" }).click();
  await expect(record).toHaveAttribute("aria-pressed", "true");

  await navigation.getByRole("button", { name: /^Training,/ }).click();
  await page.getByRole("combobox", { name: "Week" }).selectOption("3");
  const creditedRow = page
    .getByRole("table", { name: "Week 3 schedule" })
    .getByRole("row", { name: /Nov 18/ });
  await expect(
    creditedRow.getByRole("cell", { name: "4.50 mi", exact: true }),
  ).toHaveCount(1);
  await expect(
    creditedRow.getByRole("cell", { name: "Completed", exact: true }),
  ).toBeVisible();
});

test("carries FIT review through Feedback and safely previews confirmation", async ({
  page,
}) => {
  const data = createInitialData();
  const session = data.sessions.find(({ kind }) => kind === "easy")!;
  const sourceId = "synthetic-match-source";
  const sourceHash = "a".repeat(64);
  const occurredAt = `${session.scheduledDate}T07:30:00Z`;
  data.fitSources = [
    {
      id: sourceId,
      sourceHash,
      originalFileName: "synthetic-match.fit",
      byteLength: 100,
      importedAt: occurredAt,
      decoderId: "test",
      decoderVersion: "1",
      preservationStatus: "unavailable",
    },
  ];
  data.fitSourceActivities = [
    {
      id: "synthetic-match-activity",
      sourceId,
      sourceIndex: 0,
      occurredAt,
      sport: "running",
      distanceMeters: 8_000,
      durationSeconds: 2_400,
      elapsedDurationSeconds: 2_400,
      recordCount: 5,
      laps: [
        {
          id: "lap-1",
          sourceIndex: 0,
          startTime: occurredAt,
          distanceMeters: 3900,
          durationSeconds: 1200,
        },
        {
          id: "lap-2",
          sourceIndex: 1,
          startTime: new Date(Date.parse(occurredAt) + 1_200_000).toISOString(),
          distanceMeters: 4100,
          durationSeconds: 1200,
          averageHr: 150,
        },
      ],
      samples: [0, 600, 1200, 1800, 2400].map(
        (elapsedSeconds, sourceIndex) => ({
          id: "pace-sample-" + sourceIndex,
          sourceIndex,
          elapsedSeconds,
          speedMetersPerSecond:
            sourceIndex === 1 ? undefined : 3 + sourceIndex / 5,
        }),
      ),
    },
  ];
  data.fitSources.push({
    ...data.fitSources[0],
    id: "synthetic-warmup-source",
    sourceHash: "b".repeat(64),
    originalFileName: "synthetic-warmup.fit",
  });
  data.fitSourceActivities.push({
    ...data.fitSourceActivities[0],
    id: "synthetic-warmup-activity",
    sourceId: "synthetic-warmup-source",
    distanceMeters: 1500,
    recordCount: 0,
    laps: [],
    samples: [],
  });
  data.journals = [
    {
      id: "synthetic-nearby-journal",
      date: session.scheduledDate,
      updatedAt: occurredAt,
      actualDistanceMiles: 5,
      shoeId: "shoe-daily-trainer",
      rpe: 4,
      note: "Original manual feedback",
    },
  ];
  const snapshot = JSON.stringify(data);
  await page.evaluate(
    (value) => localStorage.setItem("stride-plan:data:v1", value),
    snapshot,
  );
  await page.reload();
  await page.getByRole("button", { name: /^Activities,/ }).click();
  await page.getByRole("button", { name: "Needs Review" }).click();
  const review = page.getByRole("button", { name: "Review", exact: true });

  for (const width of [680, 1366]) {
    await page.setViewportSize({ width, height: 768 });
    await page
      .getByRole("group", { name: "Activities needing review" })
      .getByRole("button")
      .last()
      .focus();
    await page.keyboard.press("Tab");
    await expect(review).toBeFocused();
    expect(
      await review.evaluate((element) => element.matches(":focus-visible")),
    ).toBe(true);
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Review FIT recording" });
    await expect(
      dialog.getByRole("definition").filter({ hasText: "synthetic-match.fit" }),
    ).toBeVisible();
    const details = dialog
      .locator("summary")
      .filter({ hasText: "Review activity details" });
    const laps = dialog.getByRole("table", { name: "Recorded FIT laps" });
    await expect(laps).toBeHidden();
    await details.press("Enter");
    await expect(laps).toBeVisible();
    await expect(
      dialog.locator(".fit-pace-chart .recharts-line"),
    ).toBeVisible();
    const secondLap = laps.getByRole("button", { name: "Lap 2" });
    await secondLap.press("Enter");
    await expect(secondLap).toBeFocused();
    await expect(secondLap).toHaveAttribute("aria-pressed", "true");
    await expect(
      dialog
        .getByRole("status")
        .filter({ hasText: "Recorded lap 2 selected." }),
    ).toBeVisible();
    await expect(
      dialog.locator(".fit-pace-chart .recharts-reference-area"),
    ).toHaveCount(1);
    await details.press("Enter");
    const match = dialog.getByRole("combobox", { name: "Planned session" });
    await expect(match).toBeDisabled();
    await expect(
      dialog.getByRole("group", { name: /^Manual journal/ }),
    ).toBeVisible();
    await dialog.getByLabel("Training date").fill("2020-01-01");
    await expect(dialog.getByText("No nearby planned sessions.")).toBeVisible();
    await expect(match).toBeEnabled();
    await expect(
      dialog.getByRole("button", { name: "Continue to Group" }),
    ).toBeDisabled();
    await dialog.getByLabel("Training date").fill(session.scheduledDate);
    await expect(
      dialog.getByText(`Suggested session: ${session.title}`, { exact: false }),
    ).toBeVisible();
    await expect(match).toHaveValue("");
    await match.selectOption(session.id);
    await expect(match).toHaveValue(session.id);
    const next = dialog.getByRole("button", { name: "Continue to Group" });
    const keep = dialog.getByRole("radio", { name: /^Keep Both/ });
    const merge = dialog.getByRole("radio", { name: /^Merge/ });
    await expect(keep).not.toBeChecked();
    await expect(merge).not.toBeChecked();
    await expect(next).toBeDisabled();
    const choice = width === 680 ? keep : merge;
    await choice.check();
    if (width === 1366) {
      const oldCredit = dialog.getByRole("group", {
        name: "Previous shoe mileage",
      });
      await expect(next).toBeDisabled();
      await expect(oldCredit.getByRole("radio", { checked: true })).toHaveCount(
        0,
      );
      await oldCredit.getByRole("radio", { name: /Never added/ }).check();
    }

    await next.press("Enter");
    await expect(
      dialog.getByRole("heading", { name: "Group", exact: true }),
    ).toBeFocused();
    const roles = dialog.getByRole("group", { name: "Recording roles" });
    const warmup = roles.getByRole("combobox", { name: /synthetic-warmup/ });
    const work = roles.getByRole("combobox", { name: /synthetic-match/ });
    await expect(warmup).toHaveValue("");
    await expect(work).toHaveValue("");
    const feedback = dialog.getByRole("button", {
      name: "Continue to Feedback",
    });
    await expect(feedback).toBeDisabled();
    await warmup.selectOption("Warm-up");
    await work.selectOption("Work");
    await dialog.getByRole("button", { name: "Back to Match" }).click();
    await expect(match).toHaveValue(session.id);
    await expect(choice).toBeChecked();
    await next.press("Enter");
    await expect(
      roles.getByRole("combobox", { name: /synthetic-warmup/ }),
    ).toHaveValue("Warm-up");
    await feedback.press("Enter");
    await expect(
      dialog.getByRole("heading", { name: "Feedback", exact: true }),
    ).toBeFocused();
    if (width === 1366) {
      await expect(dialog.getByText("Original manual feedback")).toBeVisible();
    }
    const preview = dialog.getByRole("button", {
      name: "Preview confirmation",
    });
    await expect(preview).toBeDisabled();
    await dialog
      .getByRole("combobox", { name: "Plan outcome" })
      .selectOption("modified");
    await expect(preview).toBeDisabled();
    await dialog
      .getByRole("textbox", { name: "What changed?" })
      .fill("Shortened the final interval");
    const effort = dialog.getByRole("combobox", { name: /^Effort/ });
    await expect(effort).toHaveValue("");
    await effort.selectOption("6");
    await dialog
      .getByRole("textbox", { name: /^Notes/ })
      .fill("Felt steady throughout");
    const mainShoe = dialog.getByRole("combobox", {
      name: /^Shoes for synthetic-match/,
    });
    const warmupShoe = dialog.getByRole("combobox", {
      name: /^Shoes for synthetic-warmup/,
    });
    await expect(mainShoe).toHaveValue("");
    await mainShoe.selectOption("shoe-daily-trainer");
    const include = dialog.getByRole("checkbox", {
      name: /Include synthetic-warmup/,
    });
    await include.uncheck();
    await expect(warmupShoe).toBeDisabled();
    await include.check();
    await expect(warmupShoe).toBeEnabled();
    await include.uncheck();
    await preview.press("Enter");
    await expect(
      dialog.getByRole("heading", { name: "Confirm preview" }),
    ).toBeFocused();
    await expect(
      dialog.getByRole("button", { name: "Confirm activity" }),
    ).toBeDisabled();
    await expect(
      dialog.getByText(/original FIT file must be verified/),
    ).toBeVisible();
    await expect(dialog.getByText("Felt steady throughout")).toBeVisible();
    await expect(
      dialog.getByText("Shortened the final interval"),
    ).toBeVisible();
    await expect(dialog.getByText(/Daily trainer/)).toBeVisible();
    const resolutions = dialog.getByRole("group", {
      name: "Duplicate decisions",
    });
    await expect(resolutions).toContainText(
      width === 680 ? "Keep both" : "Merge",
    );
    await expect(dialog.getByText("Review separately")).toBeVisible();
    await dialog.getByRole("button", { name: "Back to Feedback" }).click();
    await expect(effort).toHaveValue("6");
    await expect(mainShoe).toHaveValue("shoe-daily-trainer");
    await expect(include).not.toBeChecked();
    await dialog.getByRole("button", { name: "Back to Group" }).click();
    await expect(
      roles.getByRole("combobox", { name: /synthetic-warmup/ }),
    ).toHaveValue("Warm-up");
    const box = await dialog.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    if (width === 680) {
      await page.keyboard.press("Escape");
    } else {
      await dialog.getByRole("button", { name: "Back to Match" }).click();
      await dialog.getByRole("radio", { name: /^Review Later/ }).check();
      await expect(next).toBeHidden();
      await dialog.getByRole("button", { name: "Leave for later" }).click();
    }
    await expect(dialog).toBeHidden();
    await expect(review).toBeFocused();
    await expect(
      page.getByRole("heading", { name: "synthetic-match.fit" }),
    ).toBeVisible();
  }
  expect(
    await page.evaluate(() => localStorage.getItem("stride-plan:data:v1")),
  ).toBe(snapshot);
});

test("corrects verified FIT feedback from History and reopens it with one shoe credit", async ({
  page,
}) => {
  const data = createInitialData();
  const date = "2026-11-24";
  const time = `${date}T12:00:00Z`;
  await page.clock.setFixedTime(new Date(`${date}T12:00:00`));
  const sourceHash = "a".repeat(64);
  data.fitSources = [
    {
      id: "synthetic-correction-source",
      sourceHash,
      originalFileName: "synthetic-correction.fit",
      byteLength: 100,
      importedAt: time,
      decoderId: "test",
      decoderVersion: "1",
      preservationStatus: "verified",
      storedRelativePath: `fit-sources/aa/${sourceHash}.fit`,
    },
  ];
  data.fitSourceActivities = [
    {
      id: "synthetic-correction-fit",
      sourceId: "synthetic-correction-source",
      sourceIndex: 0,
      occurredAt: time,
      localDate: date,
      sport: "running",
      distanceMeters: 8046.72,
      durationSeconds: 2400,
      elapsedDurationSeconds: 2400,
      pauses: [{ startElapsedSeconds: 600, endElapsedSeconds: 720 }],
      recordCount: 2,
      laps: [
        {
          id: "synthetic-lap",
          sourceIndex: 0,
          startTime: time,
          distanceMeters: 4000,
          durationSeconds: 1080,
        },
        {
          id: "synthetic-lap-2",
          sourceIndex: 1,
          startTime: new Date(Date.parse(time) + 1_200_000).toISOString(),
          distanceMeters: 2000,
          durationSeconds: 600,
        },
        {
          id: "synthetic-lap-3",
          sourceIndex: 2,
          startTime: new Date(Date.parse(time) + 1_800_000).toISOString(),
          distanceMeters: 2046.72,
          durationSeconds: 600,
        },
      ],
      samples: [
        {
          heartRate: 145,
          id: "synthetic-point-1",
          sourceIndex: 0,
          elapsedSeconds: 0,
          speedMetersPerSecond: 3,
          position: { latitudeDegrees: 35, longitudeDegrees: -120 },
        },
        {
          id: "synthetic-point-2",
          sourceIndex: 1,
          elapsedSeconds: 1800,
          speedMetersPerSecond: 3.2,
          position: { latitudeDegrees: 35.01, longitudeDegrees: -120.01 },
        },
      ],
    },
  ];
  const warmupHash = "b".repeat(64);
  data.fitSources.push({
    ...data.fitSources[0],
    id: "synthetic-warmup-source",
    sourceHash: warmupHash,
    originalFileName: "synthetic-warmup.fit",
    storedRelativePath: `fit-sources/bb/${warmupHash}.fit`,
  });
  data.fitSourceActivities.push({
    ...data.fitSourceActivities[0],
    id: "synthetic-warmup-fit",
    sourceId: "synthetic-warmup-source",
    distanceMeters: 1609.344,
    durationSeconds: 600,
    elapsedDurationSeconds: 600,
    pauses: undefined,
    recordCount: 0,
    laps: [],
    samples: [],
  });
  const confirmed = applyConfirmation(
    { activities: [], commands: [] },
    {
      commandId: "initial-correction-command",
      activityId: "synthetic-correction-activity",
      eventId: "initial-correction-event",
      expectedRevision: null,
      assignedDate: date,
      plannedSessionId: null,
      duplicateDecisions: [],
      sources: [
        {
          kind: "fit",
          activityId: "synthetic-correction-fit",
          sourceId: "synthetic-correction-source",
          sourceHash,
          occurredAt: time,
          localDate: date,
          timezone: null,
        },
        {
          kind: "fit",
          activityId: "synthetic-warmup-fit",
          sourceId: "synthetic-warmup-source",
          sourceHash: warmupHash,
          occurredAt: time,
          localDate: date,
          timezone: null,
        },
      ],
      recorded: {
        distanceMiles: 6,
        durationSeconds: 3000,
        averageHr: null,
        outcome: "unplanned",
        note: "Original evidence note",
        shoeAllocations: [{ shoeId: "shoe-daily-trainer", distanceMiles: 5 }],
        fitReview: {
          rpe: 4,
          recordings: [
            {
              activityId: "synthetic-correction-fit",
              role: "work",
              shoeId: "shoe-daily-trainer",
            },
            {
              activityId: "synthetic-warmup-fit",
              role: "warm-up",
            },
          ],
        },
      },
    },
    time,
  );
  if (confirmed.status !== "confirmed")
    throw new Error("Expected synthetic confirmation");
  data.schemaVersion = 7;
  data.logicalActivities = confirmed.state;
  // Only the explicitly labeled workout supplies a work lap.
  data.activities = [
    {
      id: "synthetic-correction-fit",
      sourceHash,
      fileName: "synthetic-correction.fit",
      occurredAt: time,
      importedAt: time,
      isPrimary: true,
      role: "primary-workout",
      distanceMiles: 5,
      laps: [
        {
          id: "synthetic-lap",
          role: "work",
          distanceMiles: 4000 / 1609.344,
          durationSeconds: 1080,
        },
      ],
    },
  ];
  await page.evaluate(
    (value) => localStorage.setItem("stride-plan:data:v1", value),
    JSON.stringify(data),
  );
  await page.reload();

  await page.getByRole("button", { name: /^Analytics,/ }).click();
  await page.getByRole("button", { name: "Performance", exact: true }).click();
  const trend = page.getByRole("region", { name: "Workout repetition trend" });
  await trend.getByText(/1 of 1 work laps/).press("Enter");
  await trend.getByRole("button", { name: "View in History" }).press("Enter");
  const analysis = page.getByRole("region", {
    name: "Recorded activity analysis",
  });
  await analysis
    .getByText("Recorded activity details 1", { exact: true })
    .press("Enter");
  await expect(
    analysis.getByRole("heading", { name: "Recorded pace" }),
  ).toBeVisible();
  await expect(
    analysis.getByRole("img", { name: "Recorded route" }),
  ).toBeVisible();
  await analysis
    .getByRole("button", { name: "Lap 1", exact: true })
    .press("Enter");
  const route = analysis.getByRole("img", {
    name: "Recorded route with lap 1 selected",
  });
  await expect(route).toBeVisible();
  await expect
    .poll(() =>
      route.evaluate((element) => {
        const canvas = element as HTMLCanvasElement;
        const pixels = canvas
          .getContext("2d")!
          .getImageData(0, 0, canvas.width, canvas.height).data;
        return pixels.some((value, index) => index % 4 === 3 && value > 0);
      }),
    )
    .toBe(true);
  const inspector = analysis.getByRole("slider", { name: "Recorded sample" });
  await expect(analysis.locator(".fit-isolated-pace")).toHaveCount(2);
  // The only two GPS points straddle a timer pause. Keep both endpoints
  // visible without drawing a route through the center of the canvas.
  const routeCenterHasInk = (element: HTMLElement | SVGElement) => {
    const canvas = element as HTMLCanvasElement;
    const pixels = canvas
      .getContext("2d")!
      .getImageData(
        Math.floor(canvas.width / 2) - 2,
        Math.floor(canvas.height / 2) - 2,
        5,
        5,
      ).data;
    return pixels.some((value, index) => index % 4 === 3 && value > 0);
  };
  expect(await route.evaluate(routeCenterHasInk)).toBe(false);
  const firstSampleRoute = await route.evaluate((element) =>
    (element as HTMLCanvasElement).toDataURL(),
  );
  await inspector.press("End");
  await expect(inspector).toHaveValue("1");
  await expect(
    analysis.getByText("Elapsed 30:00 · Pace 8:23/mi"),
  ).toBeVisible();
  await expect
    .poll(() =>
      route.evaluate((element) => (element as HTMLCanvasElement).toDataURL()),
    )
    .not.toBe(firstSampleRoute);
  await analysis.getByText("Recorded timer pauses (1)").press("Enter");
  await expect(analysis.getByText("Elapsed 10:00 to 12:00")).toBeVisible();
  await expect(analysis.locator(".fit-timer-pause")).toBeVisible();
  const compact = analysis.getByRole("checkbox", { name: "Compact pauses" });
  await expect(compact).not.toBeChecked();
  await compact.check();
  await expect(
    analysis.getByText(/^Elapsed time excluding recorded pauses/),
  ).toBeVisible();
  await expect(analysis.locator(".fit-timer-pause")).toHaveCount(0);
  await expect(
    analysis.getByText("Elapsed 30:00 · Pace 8:23/mi"),
  ).toBeVisible();
  await expect(analysis.getByText("Elapsed 10:00 to 12:00")).toBeVisible();
  await compact.uncheck();
  const average = analysis.getByRole("checkbox", {
    name: "Show 10-second pace average",
  });
  await expect(analysis.locator(".fit-isolated-averagePace")).toHaveCount(0);
  await expect(average).not.toBeChecked();
  await average.check();
  await expect(analysis.locator(".fit-isolated-averagePace")).toHaveCount(2);
  await expect(
    analysis.getByText(
      "Elapsed 30:00 · Pace 8:23/mi · 10-second average 8:23/mi",
    ),
  ).toBeVisible();
  await expect(inspector).toHaveAttribute(
    "aria-valuetext",
    "Elapsed 30:00 · Pace 8:23/mi · 10-second average 8:23/mi",
  );
  await average.uncheck();
  await expect(
    analysis.getByText("Elapsed 30:00 · Pace 8:23/mi", { exact: true }),
  ).toBeVisible();
  await expect(analysis.locator(".fit-timer-pause")).toBeVisible();
  const openAnalysis = page.getByRole("button", { name: "Full Analysis" });
  await openAnalysis.press("Enter");
  const workspace = page.getByRole("region", {
    name: "Activity Analysis",
    exact: true,
  });
  await expect(
    workspace.getByRole("heading", { name: "Activity Analysis" }),
  ).toBeFocused();
  await expect(
    workspace.getByRole("img", { name: "Recorded route" }),
  ).toBeVisible();
  const overlay = workspace.getByRole("combobox", { name: "Metric overlay" });
  await expect(overlay).toHaveValue("");
  await overlay.selectOption("heartRate");
  await expect(
    workspace.getByText(/Heart rate \(bpm, right axis\)/),
  ).toBeVisible();
  await expect(workspace.getByText(/Heart rate 145 bpm/)).toBeVisible();
  await expect(workspace.locator(".fit-isolated-heartRate")).toBeVisible();
  const metricSlider = workspace.getByRole("slider", {
    name: "Recorded sample",
  });
  await expect(metricSlider).toHaveAttribute(
    "aria-valuetext",
    /Heart rate 145 bpm/,
  );
  const analysisSize = page.viewportSize()!;
  for (const width of [410, 430, 450, 470, 490, 510, 530, 870, 910, 950]) {
    await page.setViewportSize({ width, height: 800 });
    await metricSlider.press("Home");
    const readoutHeight = () =>
      workspace
        .locator(".fit-sample-inspector")
        .evaluate((node) => node.getBoundingClientRect().height);
    const initialReadoutHeight = await readoutHeight();
    await metricSlider.press("End");
    expect(await readoutHeight(), "Readout at " + width).toBe(
      initialReadoutHeight,
    );
  }
  await page.setViewportSize(analysisSize);
  await expect(metricSlider).toHaveAttribute(
    "aria-valuetext",
    /Heart rate Not recorded/,
  );
  await expect(workspace.getByText(/Heart rate Not recorded/)).toBeVisible();
  const zoomSample = workspace.getByRole("slider", { name: "Recorded sample" });
  await workspace
    .getByRole("button", { name: "Lap 1", exact: true })
    .press("Enter");
  await expect(
    workspace.getByText("Zoomed to lap 1 · 0:00 to 22:00"),
  ).toBeVisible();
  await expect(zoomSample).toBeDisabled();
  const lapPicker = workspace.getByRole("combobox", { name: "Recorded lap" });
  await expect(lapPicker).toHaveValue("synthetic-lap");
  const desktopSize = page.viewportSize()!;
  await page.setViewportSize({ width: 640, height: 800 });
  await lapPicker.press("ArrowDown");
  await expect(lapPicker).toBeFocused();
  await expect(lapPicker).toBeInViewport({ ratio: 1 });
  const narrowSummary = workspace.getByRole("region", {
    name: "Recording summary",
  });
  expect(
    await narrowSummary.evaluate(
      (node) => node.scrollWidth <= node.clientWidth,
    ),
  ).toBe(true);
  const averageToggle = workspace.getByRole("checkbox", {
    name: "Show 10-second pace average",
  });
  await expect(averageToggle).toHaveCSS("width", "16px");
  await expect(lapPicker).toHaveValue("synthetic-lap-2");
  await expect(
    workspace.getByRole("button", { name: "Lap 2", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(zoomSample).toHaveAttribute(
    "aria-valuetext",
    /Elapsed 30:00.*Outside selected lap/,
  );
  await expect(
    workspace.getByRole("img", { name: "Recorded route with lap 2 selected" }),
  ).toBeVisible();
  await lapPicker.press("End");
  await expect(lapPicker).toHaveValue("synthetic-lap-3");
  await expect(zoomSample).toHaveAttribute(
    "aria-valuetext",
    /^Elapsed 30:00 · Pace 8:23\/mi · Heart rate Not recorded$/,
  );
  await workspace
    .getByRole("button", { name: "Show full recording" })
    .press("Enter");
  await expect(workspace.getByText(/Zoomed to lap/)).toHaveCount(0);
  await expect(lapPicker).toHaveValue("");
  await page.setViewportSize(desktopSize);
  await expect(zoomSample).toHaveValue("1");
  await expect(zoomSample).not.toHaveAttribute(
    "aria-valuetext",
    /Outside selected lap/,
  );
  await expect(zoomSample).toBeEnabled();
  const recordingSelect = workspace.getByRole("combobox", {
    name: "Confirmed recording",
  });
  const summary = workspace.getByRole("region", { name: "Recording summary" });
  await expect(summary).toContainText("synthetic-correction.fit");
  await expect(summary.locator("time")).toHaveAttribute("datetime", time);
  await expect(summary.getByText("5.00 mi")).toBeVisible();
  await expect(summary.getByText("8:00/mi")).toBeVisible();
  await expect(summary.getByText("Daily trainer")).toBeVisible();
  await expect(recordingSelect).toHaveValue("synthetic-correction-fit");
  await recordingSelect.press("End");
  await expect(recordingSelect).toHaveValue("synthetic-warmup-fit");
  await expect(summary).toContainText("synthetic-warmup.fit");
  await expect(summary.getByText("1.00 mi")).toBeVisible();
  await expect(summary.getByText("10:00/mi")).toBeVisible();
  await expect(summary.getByText("warm-up")).toBeVisible();
  await expect(summary.getByText("Not assigned")).toBeVisible();
  await expect(summary).not.toContainText("Daily trainer");
  await expect(
    workspace.getByText("No laps were recorded in this FIT file."),
  ).toBeVisible();
  await expect(
    workspace.getByRole("img", { name: "Recorded route" }),
  ).toHaveCount(0);
  await recordingSelect.press("Home");
  await expect(
    workspace.getByRole("img", { name: "Recorded route" }),
  ).toBeVisible();
  await workspace
    .getByRole("button", { name: "Back to History" })
    .press("Enter");
  await expect(openAnalysis).toBeFocused();
  await expect(workspace).toHaveCount(0);
  const trigger = page.getByRole("button", { name: "Correct FIT feedback" });
  await page.setViewportSize({ width: 680, height: 768 });
  await trigger.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Correct FIT feedback" });
  const notes = dialog.getByRole("textbox", { name: /^Notes/ });
  await expect(notes).toHaveValue("Original evidence note");
  await notes.fill("Discard this draft");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.press("Enter");
  await expect(notes).toHaveValue("Original evidence note");
  const save = dialog.getByRole("button", { name: "Save correction" });
  await expect(save).toBeDisabled();
  await notes.fill("Even effort for the full run");
  await dialog.getByRole("combobox", { name: /^Effort/ }).selectOption("5");
  await dialog
    .getByRole("combobox", { name: /synthetic-correction/ })
    .selectOption("shoe-workout");
  await expect(save).toBeDisabled();
  await dialog
    .getByRole("textbox", { name: "Correction reason" })
    .fill("Corrected shoe and effort");
  await save.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(page.getByText("Correction saved.")).toBeVisible();

  await page.reload();
  const other = page.getByRole("region", { name: "Other activities" });
  await expect(other.getByText("Recorded: 6.00 mi · 50:00")).toBeVisible();
  await other
    .getByRole("button", { name: "Full Analysis for other activity" })
    .press("Enter");
  await expect(
    workspace.getByRole("img", { name: "Recorded route" }),
  ).toBeVisible();
  await expect(
    workspace.getByRole("combobox", { name: "Confirmed recording" }),
  ).toHaveValue("synthetic-correction-fit");
  await expect(summary.getByText("Workout shoe")).toBeVisible();
  await page.getByRole("button", { name: /^Today,/ }).click();
  const openOther = other.getByRole("button", { name: "View other activity" });
  await openOther.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(openOther).toBeFocused();
  expect(
    await openOther.evaluate((button) => button.matches(":focus-visible")),
  ).toBe(true);
  await openOther.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await expect(
    page.getByRole("button", { name: "History", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("Even effort for the full run")).toBeVisible();
  await expect(page.getByText("Workout shoe · 5.00 mi")).toBeVisible();
  await page.getByText("Correction history").click();
  await expect(page.getByText(/Corrected shoe and effort/)).toBeVisible();

  await page.getByRole("button", { name: /^Analytics,/ }).click();
  await page
    .getByRole("navigation", { name: "Analytics views" })
    .getByRole("button", { name: "Training", exact: true })
    .press("Enter");
  const fitMix = page.getByRole("region", { name: "Run-type mix" });
  await expect(fitMix.getByLabel("Run-type counts")).toHaveText(
    "0 of 1 classified",
  );
  await fitMix.getByRole("button", { name: "Unclassified" }).press("Enter");
  await expect(fitMix.getByRole("listitem")).toHaveCount(1);
  await expect(fitMix.getByRole("listitem")).toContainText("6.00 mi");
  const rating = page.getByRole("region", { name: "Recorded RPE" });
  await expect(rating.getByRole("option")).toHaveCount(1);
  await expect(rating.getByLabel("Selected effort")).toContainText(
    "RPE 5/10 · 6.00 mi",
  );
  await rating
    .getByRole("group", { name: "Effort details" })
    .getByRole("button", { name: /View in History/ })
    .press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await expect(page.getByText("Even effort for the full run")).toBeVisible();
  await openAnalysis.press("Enter");
  await expect(summary.getByText("5.00 mi")).toBeVisible();
  await expect(summary.getByText("Workout shoe")).toBeVisible();
  await recordingSelect.press("End");
  await expect(summary.getByText("1.00 mi")).toBeVisible();
  await expect(summary.getByText("Not assigned")).toBeVisible();
  const reopened = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("stride-plan:data:v1")!),
  );
  expect(reopened.logicalActivities.activities).toHaveLength(1);
  expect(reopened.logicalActivities.activities[0].versions).toHaveLength(2);
  expect(reopened.logicalActivities.activities[0].versions[0]).toEqual(
    confirmed.state.activities[0].versions[0],
  );
  expect(reopened.fitSourceActivities).toEqual(data.fitSourceActivities);
  expect(reopened.fitSources).toEqual(data.fitSources);

  await page.setViewportSize(desktopSize);
  const dense = reopened.fitSourceActivities[0];
  dense.elapsedDurationSeconds = 10_800;
  dense.recordCount = 10_801;
  dense.samples = Array.from(
    { length: dense.recordCount },
    (_, elapsedSeconds) => ({
      id: "synthetic-dense-" + elapsedSeconds,
      sourceIndex: elapsedSeconds,
      elapsedSeconds,
      speedMetersPerSecond: 3 + (elapsedSeconds % 60) / 150,
      position: {
        latitudeDegrees: 35 + elapsedSeconds / 1_000_000,
        longitudeDegrees: -120 - elapsedSeconds / 1_000_000,
      },
    }),
  );
  delete dense.samples[1].position;
  delete dense.samples[2].position;
  async function openDenseRecording() {
    await page.evaluate(
      (snapshot) => localStorage.setItem("stride-plan:data:v1", snapshot),
      JSON.stringify(reopened),
    );
    await page.reload();
    await page.getByRole("button", { name: /^Activities,/ }).click();
    await page
      .getByRole("button", { name: "Full Analysis", exact: true })
      .press("Enter");
  }
  await openDenseRecording();
  // The source pause spans 600–720 seconds. Only its interior samples
  // lack a connected neighbor on either side.
  await expect(workspace.locator(".fit-isolated-pace")).toHaveCount(119);
  dense.pauses = [];
  await openDenseRecording();
  const denseSample = workspace.getByRole("slider", {
    name: "Recorded sample",
  });
  await denseSample.press("End");
  await expect(workspace.locator(".fit-isolated-pace")).toHaveCount(0);
  await expect
    .poll(() =>
      workspace
        .getByRole("img", { name: "Recorded route" })
        .evaluate(routeCenterHasInk),
    )
    .toBe(true);
  await expect(denseSample).toHaveValue("10800");
  await expect(workspace.getByText(/^Elapsed 3:00:00 · Pace/)).toBeVisible();
  const denseRoute = workspace.getByRole("img", { name: "Recorded route" });
  const routeBitmap = () =>
    denseRoute.evaluate((node) => (node as HTMLCanvasElement).toDataURL());
  const endMarker = await routeBitmap();
  await denseRoute.evaluate((node) => {
    const canvas = node as HTMLCanvasElement;
    const context = canvas.getContext("2d")!;
    const lineTo = context.lineTo.bind(context);
    let segments = 0;
    context.lineTo = (x, y) => {
      segments++;
      lineTo(x, y);
    };
    Object.defineProperty(canvas, "segmentsDrawn", { get: () => segments });
  });
  await denseSample.press("Home");
  await expect(denseSample).toHaveValue("0");
  await expect.poll(routeBitmap).not.toBe(endMarker);
  const startMarker = await routeBitmap();
  await denseSample.press("ArrowRight");
  await expect.poll(routeBitmap).not.toBe(startMarker);
  await expect(denseSample).toHaveAttribute(
    "aria-valuetext",
    /GPS position unavailable/,
  );
  const noMarker = await routeBitmap();
  await denseSample.press("ArrowRight");
  await expect(denseSample).toHaveValue("2");
  expect(await routeBitmap()).toBe(noMarker);
  await denseSample.press("End");
  await expect.poll(routeBitmap).toBe(endMarker);
  await expect(denseSample).not.toHaveAttribute(
    "aria-valuetext",
    /GPS position unavailable/,
  );
  expect(
    await denseRoute.evaluate((node) => Reflect.get(node, "segmentsDrawn")),
  ).toBe(0);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(routeBitmap).not.toBe(endMarker);
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(routeBitmap).toBe(endMarker);
  await page.setViewportSize({ width: 640, height: 800 });
  await expect.poll(routeBitmap).not.toBe(endMarker);
  await page.setViewportSize(desktopSize);
  await expect.poll(routeBitmap).toBe(endMarker);
  await denseSample.press("Home");
  const xAxis = workspace.locator(
    ".recharts-xAxis .recharts-cartesian-axis-line",
  );
  await xAxis.scrollIntoViewIfNeeded();
  const axis = await xAxis.boundingBox();
  if (!axis) throw new Error("Expected a visible elapsed chart axis");
  await page.mouse.move(axis.x + axis.width * 0.75, axis.y - 45);
  await expect
    .poll(async () => Number(await denseSample.inputValue()))
    .toBeGreaterThan(5400);
});

test("draft review shows direct and named pace prescriptions before activation", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Settings, Alt+6" }).click();
  await page.getByRole("tab", { name: "Import", exact: true }).click();
  await page.getByLabel("JSON training-plan file").setInputFiles({
    name: "synthetic-paces.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(workoutWithPaces())),
  });
  await page
    .getByRole("region", { name: "Draft schedule" })
    .getByRole("button", { name: "Synthetic workout", exact: true })
    .press("Enter");
  await expect(
    page.getByText("Session target: 5:00/km (300 s/km)"),
  ).toBeVisible();
  await expect(
    page.getByText(/Interval · 7:00–7:30\/mi \(420–450 s\/mi\)/).first(),
  ).toBeVisible();
});

test("@a11y Performance lists only confirmed race results across restart", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(2026, 10, 20, 12));
  await page.setViewportSize({ width: 480, height: 768 });
  await page.reload();
  async function performance() {
    await page.getByRole("button", { name: /^Analytics,/ }).click();
    await page
      .getByRole("button", { name: "Performance", exact: true })
      .press("Enter");
  }
  await performance();
  await expect(
    page.getByText("No confirmed runs marked as races in this period."),
  ).toBeVisible();
  await page.getByRole("button", { name: /^Today,/ }).click();
  await page.getByRole("button", { name: "Log unplanned run" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("spinbutton", { name: /Actual distance/ }).fill("3.1");
  await dialog
    .getByRole("combobox", { name: /^Run type/ })
    .selectOption("race");
  await dialog.getByRole("textbox", { name: /^Duration/ }).fill("22:15");
  await dialog.getByRole("button", { name: "Review entry" }).click();
  await dialog.getByRole("button", { name: "Confirm and save" }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await performance();
  const results = page.getByRole("region", { name: "Recorded races" });
  await expect(results.getByRole("row")).toHaveCount(2);
  await expect(results.getByText("3.10 mi")).toBeVisible();
  await expect(results.getByText("22:15")).toBeVisible();
  await expect(results.getByText("7:11/mi")).toBeVisible();
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await checkAccessibility(
      page.getByRole("region", { name: "Race results", exact: true }),
    );
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "New season" }).press("Enter");
  await page.getByLabel("Name", { exact: true }).fill("Before race");
  await page.getByLabel("Start date").fill("2026-11-19");
  await page.getByLabel("End date").fill("2026-11-19");
  await page.getByRole("button", { name: "Save season" }).press("Enter");
  await expect(results).toHaveCount(0);
  await page.getByRole("combobox", { name: "Season" }).selectOption("");
  await expect(results.getByRole("row")).toHaveCount(2);
  await results.getByRole("button", { name: "View in History" }).press("Enter");
  await expect(
    page.getByRole("button", { pressed: true }).filter({ hasText: "3.10 mi" }),
  ).toBeVisible();
});

test("@a11y adds a shoe without changing defaults or prior mileage", async ({
  page,
}) => {
  await page.setViewportSize({ width: 480, height: 800 });
  const shoes = page.getByRole("button", { name: /^Shoes,/ });
  await shoes.click();
  const add = page.getByRole("button", { name: "Add shoe" });
  await add.press("Enter");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Model").fill("Lake");
  await dialog.getByLabel("Brand").fill("Example");
  await dialog.getByLabel("Category").selectOption("Daily Trainer");
  await checkAccessibility(dialog);
  await dialog.getByRole("button", { name: "Save shoe" }).press("Enter");
  await expect(add).toBeFocused();
  const pair = page.getByRole("button", { name: /Lake.*Active/ });
  await expect(pair).toHaveAttribute("aria-pressed", "true");
  await expect(pair).toContainText("0 mi");
  await expect(pair).not.toContainText("Default shoe");
  await page.reload();
  await shoes.click();
  await expect(pair).toHaveCount(1);
  await page.getByRole("button", { name: /^Today,/ }).click();
  await page.getByRole("button", { name: "Log unplanned run" }).click();
  const picker = dialog.getByRole("combobox", { name: /^Shoes/ });
  await expect(picker).toHaveValue("");
  await expect(
    picker.locator("option").filter({ hasText: "Lake" }),
  ).toHaveCount(1);
});
