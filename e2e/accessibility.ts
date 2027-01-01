import { expect, test, type Locator } from "@playwright/test";
import axe from "axe-core";

/** Inject only into the isolated Playwright page, never into the app bundle. */
export async function checkAccessibility(region: Locator) {
  await expect(region).toBeVisible();
  const page = region.page();
  if (!(await page.evaluate(() => "axe" in window))) {
    await page.addScriptTag({ content: axe.source });
  }
  const result = await region.evaluate(async (element) => {
    await document.fonts.ready;
    const { violations, incomplete } = await (
      window as Window & { axe?: typeof axe }
    ).axe!.run(element, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
      },
      resultTypes: ["violations", "incomplete"],
    });
    return { violations, incomplete };
  });
  if (result.violations.length || result.incomplete.length) {
    await test.info().attach("axe-results", {
      body: JSON.stringify(result, null, 2),
      contentType: "application/json",
    });
  }
  expect(
    result.violations.map(({ id, nodes }) => ({
      id,
      targets: nodes.map((n) => n.target),
    })),
  ).toEqual([]);
}
