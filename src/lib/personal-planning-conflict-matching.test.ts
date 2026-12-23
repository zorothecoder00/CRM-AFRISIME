import { describe, expect, it } from "vitest";
import { matchScheduleConflicts } from "@/lib/personal-planning-conflict-matching";

const at = (h: number, m = 0) => new Date(2026, 11, 23, h, m);
const entry = (id: string, from: Date, to: Date) => ({ id, titre: id, dateDebut: from, dateFin: to });
const meeting = (id: string, dateHeure: Date) => ({ id, titre: id, dateHeure });

describe("matchScheduleConflicts", () => {
  it("signale deux activités qui se chevauchent, chacune avec l'autre", () => {
    const entries = [entry("a", at(9), at(11)), entry("b", at(10), at(12))];
    const result = matchScheduleConflicts(entries, entries, []);
    expect(result.map((r) => r?.kind === "entry" && r.entry.id)).toEqual(["b", "a"]);
  });

  it("ignore l'activité elle-même et les créneaux qui se touchent", () => {
    const entries = [entry("a", at(9), at(10)), entry("b", at(10), at(11))];
    expect(matchScheduleConflicts(entries, entries, [])).toEqual([null, null]);
  });

  it("retient une réunion qui commence pendant le créneau, début inclus et fin exclue", () => {
    const slot = [entry("a", at(9), at(10))];
    expect(matchScheduleConflicts(slot, slot, [meeting("m", at(9))])[0]?.kind).toBe("meeting");
    expect(matchScheduleConflicts(slot, slot, [meeting("m", at(10))])).toEqual([null]);
    expect(matchScheduleConflicts(slot, slot, [meeting("m", at(8, 30))])).toEqual([null]);
  });

  it("donne priorité à l'activité sur la réunion", () => {
    const slot = [entry("a", at(9), at(11))];
    const result = matchScheduleConflicts(slot, [entry("b", at(10), at(12))], [meeting("m", at(9))]);
    expect(result[0]?.kind).toBe("entry");
  });
});
