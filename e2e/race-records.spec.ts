import { test, expect } from "@playwright/test";
import { checkAccessibility } from "./accessibility";

test("@a11y race records require link confirmation and keep independent times across restart", async ({
  page,
}) => {
  await page.setViewportSize({ width: 480, height: 780 });
  await page.clock.setFixedTime(new Date(2026, 10, 20, 12));
  await page.goto("/");
  await page.getByRole("button", { name: "Log unplanned run" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("spinbutton", { name: /Actual distance/ }).fill("3.1");
  await dialog.getByRole("textbox", { name: /^Duration/ }).fill("22:15");
  await dialog.getByRole("button", { name: "Review entry" }).click();
  await dialog.getByRole("button", { name: "Confirm and save" }).click();
  await expect(dialog).toBeHidden();
  async function performance() {
    await page.getByRole("button", { name: /^Analytics,/ }).click();
    await page
      .getByRole("button", { name: "Performance", exact: true })
      .press("Enter");
  }
  const evidence = () =>
    page.evaluate(() => {
      const data = JSON.parse(localStorage.getItem("stride-plan:data:v1")!);
      delete data.races;
      return data;
    });
  await performance();
  const before = await evidence();
  const panel = page.getByRole("region", { name: "My races" });
  await panel.getByRole("button", { name: "Add race" }).press("Enter");
  await dialog.getByLabel("Race name").fill("Bay run");
  await dialog.getByLabel("Distance").fill("5");
  await dialog.getByLabel("Unit").selectOption("km");
  await dialog.getByLabel("Chip time").fill("22:10");
  await dialog.getByLabel("Gun time").fill("22:18");
  await dialog.getByLabel("Official time").fill("22:99");
  const save = dialog.getByRole("button", { name: "Save race" });
  await save.click();
  await expect(dialog.getByRole("alert")).toContainText("Official");
  await dialog.getByLabel("Official time").fill("22:11");
  await dialog.getByLabel("Activity (optional)").selectOption({ index: 1 });
  await save.click();
  await expect(dialog.getByRole("checkbox")).toBeFocused();
  await dialog.getByRole("checkbox").press("Space");
  expect(
    (await dialog.getByRole("checkbox").boundingBox())!.width,
  ).toBeLessThan(32);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await checkAccessibility(dialog);
    expect(
      await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
  }
  await save.click();
  await expect(dialog).toBeHidden();
  await expect(panel.getByRole("button", { name: "Add race" })).toBeFocused();
  await page.reload();
  await performance();
  await expect(panel).toContainText("Bay run");
  await expect(panel).toContainText("5 km");
  for (const time of ["22:10", "22:11", "22:18"])
    await expect(panel.getByText(time)).toBeVisible();
  await panel.getByRole("button", { name: "Edit race" }).press("Enter");
  await dialog.getByLabel("Race date").fill("2025-12-31");
  await save.click();
  await expect(panel.getByText(/Dec 31/)).toBeVisible();
  expect(await evidence()).toEqual(before);
  const season = page.getByRole("combobox", { name: "Season" });
  await season.selectOption("year:2026");
  await expect(panel.getByText("Bay run")).toHaveCount(0);
  await season.selectOption("year:2025");
  await panel.getByRole("button", { name: "View in History" }).press("Enter");
  await expect(
    page.getByRole("button", { pressed: true }).filter({ hasText: "3.10 mi" }),
  ).toBeVisible();
});
