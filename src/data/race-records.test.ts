import { parseBackup, serializeBackup } from "../domain/backup";
import { expect, it } from "vitest";
import { BrowserRepository } from "./repository";
import { validateSnapshot } from "../domain/snapshot-validation";
import { seasonPresets } from "../domain/seasons";

it("round trips distinct result times without adding training evidence", async () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => values.set(k, v),
    removeItem: (k: string) => values.delete(k),
  };
  const repo = new BrowserRepository(storage);
  const before = await repo.load();
  const race = {
    id: "r1",
    name: "Bay run",
    date: "2023-01-01",
    distance: 5,
    unit: "km" as const,
    location: "Bay",
    notes: "Wind",
    manualSeconds: 1800,
    officialSeconds: 1810,
    chipSeconds: 1790,
    gunSeconds: 1812,
    garminSeconds: 1798,
  };
  const after = { ...before, races: [race] };
  await repo.save(after);
  expect(parseBackup(serializeBackup(after))).toEqual(after);
  expect(await new BrowserRepository(storage).load()).toEqual(after);
  expect(seasonPresets(after, "2027-01-01").years.map((y) => y.name)).toContain(
    "2023",
  );
  for (const patch of [
    { date: "2023-02-29" },
    { distance: 0 },
    { name: " " },
    { chipSeconds: -2 },
    { activityId: "unknown" },
  ]) {
    expect(() =>
      validateSnapshot({ ...after, races: [{ ...race, ...patch }] }),
    ).toThrow();
  }
  expect(() => validateSnapshot({ ...after, races: [race, race] })).toThrow();
  expect(await repo.load()).toEqual(after);
});
