import { expect, it } from "vitest";
import { sessionPaceReferences } from "./pace-references";
import type { Session, Target, Recovery } from "./training-plan-contract";

it("collects explicit session, set, repetition and recovery references once without interpreting free text", () => {
  const targets = (referenceId: string): Target[] => [
    { kind: "pace-reference", referenceId },
  ];
  const recovery = (
    id: string,
  ): Exclude<Recovery, { components: unknown }> => ({
    movement: "jog",
    quantity: { value: 30, unit: "s" },
    coachText: [],
    targets: targets(id),
  });
  const session: Session = {
    id: "session",
    title: "Threshold",
    runType: "workout",
    role: "main",
    participation: "required",
    completionClass: "core",
    coachText: ["Easy"],
    targets: [...targets("session-target"), { kind: "effort", text: "Easy" }],
    workout: {
      structureStatus: "complete",
      blocks: [
        {
          role: "work",
          id: "block",
          coachText: [],
          recoveryAfter: recovery("block-rest"),
          sets: [
            {
              id: "set",
              index: 1,
              coachText: [],
              targets: targets("set-target"),
              recoveryAfter: recovery("set-rest"),
              repetitions: [
                {
                  id: "rep",
                  index: 1,
                  coachText: [],
                  targets: targets("rep-target"),
                  recoveryAfter: {
                    coachText: [],
                    components: [recovery("rep-rest"), recovery("set-rest")],
                  },
                },
              ],
            },
          ],
        },
        {
          id: "after",
          role: "recovery",
          afterId: "block",
          coachText: [],
          recovery: recovery("separate-rest"),
        },
      ],
    },
  };
  expect([...sessionPaceReferences(session)].sort()).toEqual([
    "block-rest",
    "rep-rest",
    "rep-target",
    "separate-rest",
    "session-target",
    "set-rest",
    "set-target",
  ]);
});
