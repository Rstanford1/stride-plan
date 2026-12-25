import structured from "../src/domain/__fixtures__/training-plan/valid-workout.json" with { type: "json" };
export function workoutWithPaces() {
  const fixture = structuredClone(structured);
  Object.assign(fixture.paceReferences[0], {
    pace: { kind: "pace", min: 420, max: 450, unit: "s/mi" },
  });
  Object.assign(fixture.weeks[0].days[0].sessions[0], {
    targets: [{ kind: "pace", min: 300, max: 300, unit: "s/km" }],
  });
  return fixture;
}
