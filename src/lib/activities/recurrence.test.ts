import { describe, expect, it } from "vitest";
import { computeOccurrences, expandHolidays, type ScheduleRule, type WorkCalendar } from "@/lib/activities/recurrence";
import { civilDate, civilKey, lomeInstant } from "@/lib/activities/time";

const MON_SAT: WorkCalendar = { joursOuvres: [1, 2, 3, 4, 5, 6], feries: new Set() };

function rule(overrides: Partial<ScheduleRule>): ScheduleRule {
  return {
    frequence: "QUOTIDIENNE",
    joursSemaine: [],
    regleMensuelle: "JOUR_FIXE",
    jourDuMois: null,
    moisReference: null,
    intervalle: null,
    uniteIntervalle: null,
    dateDebut: civilDate("2026-01-01"),
    dateFin: null,
    heureDebut: "08:00",
    heureEcheance: "18:00",
    delaiEcheanceJours: 0,
    regleJourNonOuvre: "REPORTER",
    ...overrides,
  };
}

const keys = (occ: { datePrevue: Date }[]) => occ.map((o) => civilKey(o.datePrevue));
const effective = (occ: { debutLe: Date }[]) => occ.map((o) => civilKey(o.debutLe));

describe("computeOccurrences", () => {
  it("quotidienne : jours ouvrés seulement, le dimanche n'est ni créé ni reporté", () => {
    // 2026-01-04 est un dimanche.
    const occ = computeOccurrences(rule({}), MON_SAT, civilDate("2026-01-03"), civilDate("2026-01-05"));
    expect(keys(occ)).toEqual(["2026-01-03", "2026-01-05"]);
  });

  it("jours sélectionnés : uniquement aux dates prévues (scénario 2)", () => {
    const occ = computeOccurrences(
      rule({ frequence: "HEBDOMADAIRE", joursSemaine: [1, 3] }),
      MON_SAT,
      civilDate("2026-01-05"),
      civilDate("2026-01-18")
    );
    expect(keys(occ)).toEqual(["2026-01-05", "2026-01-07", "2026-01-12", "2026-01-14"]);
  });

  it("heures de début et d'échéance à Lomé, échéance décalée de N jours", () => {
    const [o] = computeOccurrences(
      rule({ delaiEcheanceJours: 2 }),
      MON_SAT,
      civilDate("2026-01-05"),
      civilDate("2026-01-05")
    );
    expect(o.debutLe.toISOString()).toBe("2026-01-05T08:00:00.000Z");
    expect(o.echeanceLe).toEqual(lomeInstant(civilDate("2026-01-07"), "18:00"));
  });

  it("hebdomadaire sur un jour férié : reportée au prochain jour ouvré, date prévue conservée", () => {
    const cal: WorkCalendar = { ...MON_SAT, feries: new Set(["2026-01-05"]) };
    const occ = computeOccurrences(
      rule({ frequence: "HEBDOMADAIRE", joursSemaine: [1] }),
      cal,
      civilDate("2026-01-05"),
      civilDate("2026-01-05")
    );
    expect(keys(occ)).toEqual(["2026-01-05"]);
    expect(effective(occ)).toEqual(["2026-01-06"]);
    expect(occ[0].reportee).toBe(true);
  });

  it("règle IGNORER : pas d'occurrence le jour non ouvré", () => {
    const occ = computeOccurrences(
      rule({ frequence: "HEBDOMADAIRE", joursSemaine: [0], regleJourNonOuvre: "IGNORER" }),
      MON_SAT,
      civilDate("2026-01-01"),
      civilDate("2026-01-31")
    );
    expect(occ).toEqual([]);
  });

  it("mensuelle jour fixe 31 : ramenée au dernier jour des mois courts", () => {
    const occ = computeOccurrences(
      rule({ frequence: "MENSUELLE", jourDuMois: 31, regleJourNonOuvre: "EXECUTER" }),
      MON_SAT,
      civilDate("2026-01-01"),
      civilDate("2026-04-30")
    );
    expect(keys(occ)).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
  });

  it("mensuelle dernier jour ouvré : évite le dimanche et les fériés", () => {
    // 2026-05-31 est un dimanche, 2026-05-30 est déclaré férié.
    const cal: WorkCalendar = { ...MON_SAT, feries: new Set(["2026-05-30"]) };
    const occ = computeOccurrences(
      rule({ frequence: "MENSUELLE", regleMensuelle: "DERNIER_JOUR_OUVRE" }),
      cal,
      civilDate("2026-05-01"),
      civilDate("2026-05-31")
    );
    expect(keys(occ)).toEqual(["2026-05-29"]);
  });

  it("trimestrielle alignée sur le mois de référence", () => {
    const occ = computeOccurrences(
      rule({ frequence: "TRIMESTRIELLE", moisReference: 2, jourDuMois: 10, regleJourNonOuvre: "EXECUTER" }),
      MON_SAT,
      civilDate("2026-01-01"),
      civilDate("2026-12-31")
    );
    expect(keys(occ)).toEqual(["2026-02-10", "2026-05-10", "2026-08-10", "2026-11-10"]);
  });

  it("annuelle à la date anniversaire de dateDebut", () => {
    const occ = computeOccurrences(
      rule({ frequence: "ANNUELLE", dateDebut: civilDate("2026-03-15"), regleJourNonOuvre: "EXECUTER" }),
      MON_SAT,
      civilDate("2026-01-01"),
      civilDate("2028-12-31")
    );
    expect(keys(occ)).toEqual(["2026-03-15", "2027-03-15", "2028-03-15"]);
  });

  it("personnalisée tous les 10 jours depuis dateDebut, fenêtre au milieu", () => {
    const occ = computeOccurrences(
      rule({
        frequence: "PERSONNALISEE",
        intervalle: 10,
        uniteIntervalle: "JOURS",
        dateDebut: civilDate("2026-01-01"),
        regleJourNonOuvre: "EXECUTER",
      }),
      MON_SAT,
      civilDate("2026-01-15"),
      civilDate("2026-02-05")
    );
    expect(keys(occ)).toEqual(["2026-01-21", "2026-01-31"]);
  });

  it("respecte dateFin et ne produit rien avant dateDebut", () => {
    const occ = computeOccurrences(
      rule({ dateDebut: civilDate("2026-01-06"), dateFin: civilDate("2026-01-07") }),
      MON_SAT,
      civilDate("2026-01-01"),
      civilDate("2026-01-31")
    );
    expect(keys(occ)).toEqual(["2026-01-06", "2026-01-07"]);
  });

  it("deux occurrences ne tombent jamais le même jour effectif après report", () => {
    // Samedi et dimanche fermés : l'occurrence du samedi et celle du dimanche
    // seraient toutes deux reportées au lundi.
    const cal: WorkCalendar = { joursOuvres: [1, 2, 3, 4, 5], feries: new Set() };
    const occ = computeOccurrences(
      rule({ frequence: "HEBDOMADAIRE", joursSemaine: [6, 0] }),
      cal,
      civilDate("2026-01-03"),
      civilDate("2026-01-04")
    );
    expect(effective(occ)).toEqual(["2026-01-05"]);
  });

  it("calcul déterministe : deux exécutions donnent exactement le même résultat (base de l'idempotence)", () => {
    const r = rule({ frequence: "HEBDOMADAIRE", joursSemaine: [2, 4] });
    const a = computeOccurrences(r, MON_SAT, civilDate("2026-01-01"), civilDate("2026-03-01"));
    const b = computeOccurrences(r, MON_SAT, civilDate("2026-01-01"), civilDate("2026-03-01"));
    expect(a).toEqual(b);
  });
});

describe("expandHolidays", () => {
  it("répète les fériés annuels sur chaque année de la fenêtre", () => {
    const set = expandHolidays(
      [
        { date: civilDate("2020-04-27"), recurrenceAnnuelle: true },
        { date: civilDate("2026-06-10"), recurrenceAnnuelle: false },
      ],
      civilDate("2026-12-01"),
      civilDate("2027-05-01")
    );
    expect([...set].sort()).toEqual(["2026-04-27", "2026-06-10", "2027-04-27"]);
  });
});
