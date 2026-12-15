import { expect, it } from "vitest";
import fixture from "./__fixtures__/training-plan/valid-1.2-40.json";
import { activationCandidate } from "./active-plan";
import {
  applyWeekSwap,
  previewWeekSwap,
  resolveScheduleMove,
} from "./schedule-move";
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

it("conserves session identities and prescriptions across every legacy week swap and undo", () => {
  const data = createInitialData();
  const dates = Array.from({ length: 7 }, (_, day) => `2026-11-0${day + 2}`);
  const today = dates[0];
  const timestamp = "2026-11-02T12:00:00Z";
  const prescriptions = (snapshot: typeof data) =>
    snapshot.sessions.map(
      ({
        id,
        originalDate,
        originalDistanceMiles,
        plannedDistanceMiles,
        week,
      }) => ({
        id,
        originalDate,
        originalDistanceMiles,
        plannedDistanceMiles,
        week,
      }),
    );
  for (const from of dates) {
    for (const to of dates) {
      const preview = previewWeekSwap(data, null, 1, from, to, today);
      if (from === to) {
        expect(preview).toHaveProperty("error");
        continue;
      }
      if ("error" in preview) throw new Error(preview.error);
      const swapped = applyWeekSwap(data, null, preview, today, timestamp);
      if ("error" in swapped) throw new Error(swapped.error);
      expect(prescriptions(swapped)).toEqual(prescriptions(data));
      expect(swapped.sessions.map((session) => session.scheduledDate)).toEqual(
        data.sessions.map(({ scheduledDate }) =>
          scheduledDate === from
            ? to
            : scheduledDate === to
              ? from
              : scheduledDate,
        ),
      );
      const reverse = previewWeekSwap(swapped, null, 1, to, from, today);
      if ("error" in reverse) throw new Error(reverse.error);
      const restored = applyWeekSwap(swapped, null, reverse, today, timestamp);
      if ("error" in restored) throw new Error(restored.error);
      expect(restored.sessions.map((session) => session.scheduledDate)).toEqual(
        data.sessions.map((session) => session.scheduledDate),
      );
      expect(
        applyWeekSwap(swapped, null, preview, today, timestamp),
      ).toHaveProperty("error");
    }
  }
});

it("preserves source Rest through swap and undo and rejects past or performed work", () => {
  const validation = validateTrainingPlan(fixture);
  if (!validation.ok) throw new Error("Invalid synthetic plan");
  const active = {
    source: validation.plan,
    activationId: "rest",
    effectiveDate: "2026-11-16",
  };
  const timestamp = "2026-11-18T12:00:00Z";
  const data = activationCandidate(
    active.source,
    createInitialData(),
    active.activationId,
    active.effectiveDate,
    timestamp,
  );
  const workout = data.sessions.find(
    (session) => session.sourceSessionId === "session-3",
  )!;
  const rest = active.source.weeks[0].days.find((day) => day.kind === "rest")!;
  const preview = previewWeekSwap(
    data,
    active,
    1,
    workout.scheduledDate,
    rest.date,
    workout.scheduledDate,
  );
  if ("error" in preview) throw new Error(preview.error);
  const swapped = applyWeekSwap(
    data,
    active,
    preview,
    workout.scheduledDate,
    timestamp,
  );
  if ("error" in swapped) throw new Error(swapped.error);
  expect(swapped.days).toBe(data.days);
  expect(
    swapped.sessions.find((session) => session.id.startsWith("rest:")),
  ).toMatchObject({
    originalDate: rest.date,
    scheduledDate: workout.scheduledDate,
    instructions: rest.coachText.join("\n"),
  });
  const reverse = previewWeekSwap(
    swapped,
    active,
    1,
    rest.date,
    workout.scheduledDate,
    workout.scheduledDate,
  );
  if ("error" in reverse) throw new Error(reverse.error);
  const restored = applyWeekSwap(
    swapped,
    active,
    reverse,
    workout.scheduledDate,
    timestamp,
  );
  if ("error" in restored) throw new Error(restored.error);
  expect(
    restored.sessions.find((session) => session.id === workout.id)
      ?.scheduledDate,
  ).toBe(workout.scheduledDate);
  expect(
    restored.sessions.find((session) => session.id.startsWith("rest:"))
      ?.scheduledDate,
  ).toBe(rest.date);
  expect(
    previewWeekSwap(
      data,
      active,
      1,
      workout.scheduledDate,
      rest.date,
      "2026-11-19",
    ),
  ).toHaveProperty("error", "Past days are locked.");
  const performed = {
    ...data,
    journals: [
      {
        id: "performed",
        sessionId: workout.id,
        date: workout.scheduledDate,
        updatedAt: timestamp,
      },
    ],
  };
  expect(
    applyWeekSwap(performed, active, preview, workout.scheduledDate, timestamp),
  ).toHaveProperty(
    "error",
    "Days with recorded outcomes or activity are locked.",
  );
});
