import { describe, expect, it } from "vitest";
import {
  ageInDays,
  averageFollowUpDays,
  complaintFollowUps,
  needsRelaunch,
  type ComplaintRow,
  type InteractionRow,
} from "@/lib/activities/linked-data-rules";

const D = (s: string) => new Date(`${s}T10:00:00Z`);

describe("complaintFollowUps", () => {
  const complaints: ComplaintRow[] = [
    { id: "r1", date: D("2026-12-01"), partyKey: "contact:a", label: "Client A" },
    { id: "r2", date: D("2026-12-05"), partyKey: "contact:b", label: "Client B" },
    { id: "r3", date: D("2026-12-10"), partyKey: null, label: "Anonyme" },
  ];
  const interactions: InteractionRow[] = [
    { date: D("2026-11-20"), partyKey: "contact:a", isComplaint: false }, // avant : ignorée
    { date: D("2026-12-03"), partyKey: "contact:a", isComplaint: false }, // suite de r1
    { date: D("2026-12-06"), partyKey: "contact:b", isComplaint: true }, // autre réclamation : pas une suite
    { date: D("2026-12-04"), partyKey: "contact:a", isComplaint: false },
  ];

  it("retient la première interaction ultérieure avec la même partie, hors réclamations", () => {
    const rows = complaintFollowUps(complaints, interactions);
    expect(rows.map((r) => [r.id, r.suiviLe?.toISOString().slice(0, 10) ?? null])).toEqual([
      ["r1", "2026-12-03"],
      ["r2", null],
      ["r3", null],
    ]);
  });

  it("calcule le délai moyen sur les réclamations suivies", () => {
    expect(averageFollowUpDays(complaintFollowUps(complaints, interactions))).toBe(2);
    expect(averageFollowUpDays([])).toBeNull();
  });
});

describe("relances et âges", () => {
  const now = D("2026-12-16");
  it("à relancer au-delà de 14 jours sans interaction", () => {
    expect(needsRelaunch(D("2026-12-01"), now)).toBe(true);
    expect(needsRelaunch(D("2026-12-10"), now)).toBe(false);
  });
  it("âge en jours entiers, jamais négatif", () => {
    expect(ageInDays(D("2026-12-13"), now)).toBe(3);
    expect(ageInDays(D("2026-12-20"), now)).toBe(0);
  });
});
