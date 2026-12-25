import { workoutWithPaces } from "./workout-with-paces";
import React from "react";
import { createRoot } from "react-dom/client";
import App from "../src/App";
import { applyConfirmation } from "../src/domain/logical-activity";
import { AppProvider } from "../src/data/app-context";
import type { AppRepository } from "../src/data/repository";
import { activationCandidate } from "../src/domain/active-plan";
import { createInitialData } from "../src/domain/seed";
import { validateTrainingPlan } from "../src/domain/training-plan";
import structured from "../src/domain/__fixtures__/training-plan/valid-workout.json";
import easy from "../src/domain/__fixtures__/training-plan/valid-1.2-40.json";
import { TodayDashboard } from "../src/screens/TodayDashboard";
import "../src/styles.css";

const choices = new URLSearchParams(location.search);
const fixture = choices.has("easy")
  ? easy
  : choices.has("paces")
    ? workoutWithPaces()
    : structured;
const result = validateTrainingPlan(fixture);
if (!result.ok) throw new Error("Invalid synthetic fixture");
const confirmedFixture = choices.has("confirmed");
const isolatedSchedule = confirmedFixture || choices.has("plan-only");
const initial = createInitialData();
if (isolatedSchedule) initial.sessions = [];
const data = activationCandidate(
  result.plan,
  initial,
  "visual-test",
  "2026-11-16",
  "2026-11-16T12:00:00Z",
);
if (confirmedFixture) {
  const main = data.sessions.find(
    (session) => session.sourceSessionId === "session-1" && !session.retiredAt,
  );
  if (!main) throw new Error("Synthetic main workout is missing.");
  const time = new Date(2026, 10, 16, 11, 40).toISOString();
  const original = {
    id: "synthetic-completion",
    sessionId: main.id,
    date: main.scheduledDate,
    actualDistanceMiles: 4.25,
    durationSeconds: 2000,
    averageHr: 150,
    rpe: 6,
    shoeId: "shoe-workout",
    updatedAt: time,
  };
  const confirmation = applyConfirmation(
    { activities: [], commands: [] },
    {
      commandId: "synthetic-confirmation",
      activityId: "synthetic-activity",
      eventId: "synthetic-event",
      expectedRevision: null,
      assignedDate: main.scheduledDate,
      plannedSessionId: main.id,
      sources: [
        {
          kind: "manual",
          sourceId: original.id,
          original,
          occurredAt: null,
          localDate: main.scheduledDate,
          timezone: null,
        },
      ],
      recorded: {
        distanceMiles: original.actualDistanceMiles,
        durationSeconds: original.durationSeconds,
        averageHr: original.averageHr,
        outcome: "completed",
        note: "Synthetic recorded effort.",
        manualEntry: original,
        shoeAllocations: [{ shoeId: "shoe-workout", distanceMiles: 4.25 }],
      },
      duplicateDecisions: [],
    },
    time,
  );
  if (confirmation.status !== "confirmed")
    throw new Error("Synthetic confirmation failed.");
  data.schemaVersion = 7;
  data.logicalActivities = confirmation.state;
}
const repository: AppRepository = {
  load: async () => structuredClone(data),
  save: async () => {},
  inspectActive: async () => ({
    activationId: "visual-test",
    effectiveDate: "2026-11-16",
    sourceBytes: new TextEncoder().encode(JSON.stringify(fixture)),
  }),
};
createRoot(document.getElementById("root")!).render(
  <AppProvider repository={repository}>
    {isolatedSchedule ? (
      <App />
    ) : (
      <TodayDashboard openPlan={() => {}} openActivityReview={() => {}} />
    )}
  </AppProvider>,
);
