import { checkAccessibility } from "./accessibility";
import { expect, test } from "@playwright/test";

test("previews keyboard and pointer swaps, saves whole days, and undoes the swap", async ({
  page,
  context,
}) => {
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === "http://127.0.0.1:41739"
      ? route.continue()
      : route.abort(),
  );
  await context.routeWebSocket("**/*", (socket) => {
    if (new URL(socket.url()).host === "127.0.0.1:41739")
      socket.connectToServer();
    else socket.close();
  });
  await page.clock.setFixedTime(new Date(2026, 10, 3, 12));
  await page.goto("/");
  await page.getByRole("button", { name: /^Training,/ }).click();
  await page.getByRole("button", { name: "Rearrange week" }).click();
  await expect(
    page.getByRole("button", { name: "Move Monday, Nov 2" }),
  ).toBeDisabled();
  const rows = page.locator(".rearrange-days > li");
  const friday = rows.filter({ hasText: "Friday, Nov 6" });
  const tuesday = rows.filter({ hasText: "Tuesday, Nov 3" });
  const move = tuesday.getByRole("button", { name: "Move Tuesday, Nov 3" });
  await move.focus();
  await page.keyboard.press("Enter");
  await friday
    .getByRole("button", { name: "Swap with Friday, Nov 6" })
    .press("Enter");
  const preview = page.getByRole("dialog", { name: "Preview week swap" });
  await expect(preview.getByText(/Rest.*Friday.*Tuesday/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(preview).toBeHidden();
  await expect(friday).toContainText("Rest");
  await tuesday.getByRole("button", { name: "Cancel selection" }).click();

  await move.dragTo(friday);
  await expect(preview).toBeVisible();
  await preview.getByRole("button", { name: "Confirm swap" }).click();
  await expect(page.getByRole("status")).toHaveText("Schedule swap saved.");
  await expect(tuesday).toContainText("Rest");
  await expect(friday).toContainText("Easy + strides");
  const savedDates = await page.evaluate(() => {
    const snapshot = JSON.parse(localStorage.getItem("stride-plan:data:v1")!);
    return snapshot.sessions
      .filter((session: { originalDate: string }) =>
        ["2026-11-03", "2026-11-06"].includes(session.originalDate),
      )
      .map((session: { scheduledDate: string }) => session.scheduledDate);
  });
  expect(savedDates).toEqual(["2026-11-06", "2026-11-03"]);
  await page.getByRole("button", { name: "Undo last swap" }).click();
  await expect(page.getByRole("status")).toHaveText("Swap undone.");
  await page.reload();
  await page.getByRole("button", { name: /^Training,/ }).click();
  const schedule = page.getByRole("table", { name: "Week 1 schedule" });
  await expect(
    schedule.getByRole("row", { name: /Tue, Nov 3.*Easy/ }),
  ).toBeVisible();
  await expect(
    schedule.getByRole("row", { name: /Fri, Nov 6.*Rest/ }),
  ).toBeVisible();
});

test("uses the schedule table at desktop and narrow widths with keyboard access", async ({
  page,
  context,
}) => {
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === "http://127.0.0.1:41739"
      ? route.continue()
      : route.abort(),
  );
  await context.routeWebSocket("**/*", (socket) => {
    if (new URL(socket.url()).host === "127.0.0.1:41739")
      socket.connectToServer();
    else socket.close();
  });
  await page.clock.install({ time: new Date(2026, 10, 8, 23, 58) });
  await page.clock.pauseAt(new Date(2026, 10, 8, 23, 59, 50));
  await page.goto("/");
  await page.getByRole("button", { name: /^Training,/ }).click();
  const region = page.getByRole("region", { name: "Schedule table" });
  await expect(
    region.getByRole("table", { name: "Week 1 schedule" }).getByRole("row"),
  ).toHaveCount(8);
  await expect(page.getByText("Current week")).toBeVisible();
  await expect(page.getByText(/core complete through today/)).toBeVisible();
  await page.getByRole("combobox", { name: "Week" }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(
    region.getByRole("table", { name: "Week 2 schedule" }),
  ).toBeVisible();
  await expect(page.getByText("Upcoming week")).toBeVisible();
  await expect(page.getByText(/core complete through today/)).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(region).toBeFocused();
  await expect(region).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Tab");
  const instructions = region.locator("summary").first();
  await expect(instructions).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(instructions.locator("..")).toHaveAttribute("open", "");

  await page.setViewportSize({ width: 680, height: 850 });
  const sizes = await region.evaluate((element) => ({
    width: element.clientWidth,
    content: element.scrollWidth,
    documentWidth: document.documentElement.scrollWidth,
  }));
  expect(sizes.content).toBeGreaterThan(sizes.width);
  expect(sizes.documentWidth).toBe(680);
  await region.focus();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => region.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(0);

  await page.clock.fastForward(10_000);
  await expect(page.getByText("Current week")).toBeVisible();
  await expect(page.getByText(/core complete through today/)).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Week" })).toHaveValue("2");

  const week = page.getByRole("combobox", { name: "Week" });
  await page.getByRole("button", { name: "Weekly Review" }).click();
  await expect(
    page.getByRole("heading", { name: "Weekly review" }),
  ).toBeVisible();
  await expect(week).toHaveValue("2");
  const summary = page.getByRole("region", { name: "Week summary" });
  await expect(
    summary.getByRole("heading", { name: "Current week" }),
  ).toBeVisible();
  await expect(summary.getByText("Core complete through today")).toBeVisible();
  await expect(summary.getByText("Sessions scheduled later")).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "Scheduled later" }).first(),
  ).toBeVisible();

  await week.selectOption("3");
  await expect(
    summary.getByRole("heading", { name: "Upcoming week" }),
  ).toBeVisible();
  await expect(
    summary.getByText("Core planned", { exact: true }),
  ).toBeVisible();
  await expect(summary.getByText("Core complete", { exact: true })).toHaveCount(
    0,
  );
  await expect(summary.getByText("Actual", { exact: true })).toHaveCount(0);
  const recordedDistance = page.getByRole("columnheader", {
    name: "Recorded distance",
  });
  await expect(recordedDistance).toHaveCount(0);
  await expect(
    page.getByRole("cell", { name: "Planned", exact: true }).first(),
  ).toBeVisible();

  await week.selectOption("1");
  await expect(
    summary.getByRole("heading", { name: "Completed week" }),
  ).toBeVisible();
  await expect(summary.getByText("Actual", { exact: true })).toBeVisible();
  await expect(summary.getByText("Run days", { exact: true })).toBeVisible();
  await expect(recordedDistance).toBeVisible();
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await expect(week).toHaveValue("1");
  await expect(
    region.getByRole("table", { name: "Week 1 schedule" }),
  ).toBeVisible();
});

for (const [screen, first, last, heading] of [
  ["Training", "Plan", "Weekly Review", "Weekly review"],
  ["Analytics", "Overview", "Performance", "Workout repetition trend"],
] as const) {
  test(`@a11y the ${screen} underline follows rapid keyboard selection and resize`, async ({
    page,
  }) => {
    await page.goto("/");
    await page
      .getByRole("button", { name: new RegExp("^" + screen + ",") })
      .click();
    const views = page.getByRole("navigation", { name: screen + " views" });
    const initial = views.getByRole("button", { name: first, exact: true });
    const target = views.getByRole("button", { name: last });
    const underlineTracksSelection = () =>
      views.evaluate((nav) => {
        const selected = nav.querySelector('[aria-current="page"]')!;
        const underline = getComputedStyle(nav, "::after");
        const offset =
          underline.transform === "none"
            ? 0
            : new DOMMatrixReadOnly(underline.transform).m41;
        const expected = selected.getBoundingClientRect();
        return (
          Math.abs(nav.getBoundingClientRect().left + offset - expected.left) <
            1 && Math.abs(parseFloat(underline.width) - expected.width) < 1
        );
      });

    await target.press("Enter");
    if (screen === "Analytics")
      await views
        .getByRole("button", { name: "Training", exact: true })
        .press("Enter");
    await initial.press("Enter");
    await target.press("Enter");
    await expect(target).toHaveAttribute("aria-current", "page");
    await expect(target).toBeFocused();
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await expect.poll(underlineTracksSelection).toBe(true);

    await page.setViewportSize({ width: 480, height: 768 });
    await expect.poll(underlineTracksSelection).toBe(true);

    expect(
      await views.evaluate((nav) => nav.scrollWidth <= nav.clientWidth),
    ).toBe(true);
    await checkAccessibility(views);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await initial.press("Enter");
    await expect(initial).toBeFocused();
    await expect(initial).toHaveAttribute("aria-current", "page");
    expect(
      await views.evaluate(
        (nav) => getComputedStyle(nav, "::after").transitionDuration,
      ),
    ).toBe("0s");
    expect(await underlineTracksSelection()).toBe(true);
    if (screen === "Analytics") {
      await views
        .getByRole("button", { name: "Training", exact: true })
        .press("Enter");
      expect(await underlineTracksSelection()).toBe(true);
    }
  });
}
