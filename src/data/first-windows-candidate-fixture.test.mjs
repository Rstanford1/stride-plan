import { expect, it } from "vitest";
import template from "../domain/__fixtures__/training-plan/valid-1.2-40.json";
import { validateTrainingPlan } from "../domain/training-plan";
import { dailyUseFixture } from "../../scripts/d3-i09-daily-use.mjs";

it("creates a later-day Windows activation fixture for every runner weekday", () => {
  for (let offset = 0; offset < 7; offset += 1) {
    const fixture = dailyUseFixture(
      Buffer.from(JSON.stringify(template)),
      new Date(2026, 11, 18 + offset, 12),
    );
    const plan = JSON.parse(fixture.planBytes);
    expect(validateTrainingPlan(plan)).toMatchObject({ ok: true });
    expect(plan.calendar.startDate < fixture.effectiveDate).toBe(true);
    const day = plan.weeks[0].days.find(
      ({ date }) => date === fixture.effectiveDate,
    );
    expect(
      day.sessions.map(({ id, completionClass }) => ({ id, completionClass })),
    ).toEqual([
      { id: "session-2", completionClass: "core" },
      { id: "optional-double", completionClass: "flexible" },
    ]);
  }
});
