import { expect, it } from "vitest";
import fixture from "./__fixtures__/training-plan/valid-1.2-40.json";
import { activationCandidate } from "./active-plan";
import { resolveScheduleMove } from "./schedule-move";
import { createInitialData } from "./seed";
import { validateTrainingPlan } from "./training-plan";

it("resolves the same linked group from either session and enforces the fixed date", () => {
  const validation = validateTrainingPlan(fixture);
  if (!validation.ok) throw new Error("Invalid synthetic plan");
  const active = {
    source: validation.plan,
    activationId: "move-test",
    effectiveDate: "2026-11-16",
  };
  const { sessions } = activationCandidate(
    active.source,
    createInitialData(),
    active.activationId,
    active.effectiveDate,
    "2026-11-16T12:00:00Z",
  );
  const primary = sessions.find(
    (session) => session.title === "Synthetic threshold session",
  )!;
  const double = sessions.find(
    (session) => session.title === "Synthetic optional double",
  )!;
  const expected = { sessionIds: new Set([primary.id, double.id]) };
  expect(
    resolveScheduleMove(sessions, active, primary, primary.originalDate),
  ).toEqual(expected);
  expect(
    resolveScheduleMove(sessions, active, double, primary.originalDate),
  ).toEqual(expected);
  expect(
    resolveScheduleMove(sessions, active, double, "2026-11-18"),
  ).toHaveProperty("error", expect.stringContaining("source fixes"));
});
