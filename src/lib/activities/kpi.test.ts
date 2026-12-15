import { describe, expect, it } from "vitest";
import { computeKpis, groupKpis, type KpiRow } from "@/lib/activities/kpi";

const NOW = new Date("2026-06-15T12:00:00Z");
const H = 3600000;

function row(overrides: Partial<KpiRow>): KpiRow {
  return {
    statut: "PLANIFIEE",
    debutLe: new Date(NOW.getTime() - 10 * H),
    echeanceLe: new Date(NOW.getTime() - 2 * H),
    soumiseLe: null,
    premiereSoumissionLe: null,
    premiereSoumissionDansLesDelais: null,
    premiereDecisionLe: null,
    ...overrides,
  };
}

const submitted = (onTime: boolean, statut: KpiRow["statut"], decisionAfterH: number | null = 2): Partial<KpiRow> => {
  const at = new Date(NOW.getTime() - 5 * H);
  return {
    statut,
    soumiseLe: at,
    premiereSoumissionLe: at,
    premiereSoumissionDansLesDelais: onTime,
    premiereDecisionLe: decisionAfterH === null ? null : new Date(at.getTime() + decisionAfterH * H),
  };
};

describe("computeKpis (§11.3)", () => {
  const rows: KpiRow[] = [
    row(submitted(true, "VALIDEE", 2)), // échue, validée, dans les délais
    row(submitted(true, "VALIDEE", 4)), // échue, validée, dans les délais
    row(submitted(false, "VALIDEE", 6)), // échue, soumise en retard → en retard
    row({}), // échue, jamais soumise → en retard
    row({ statut: "NON_REALISEE" }), // échue, non réalisée : comptée à part
    row({ statut: "ANNULEE" }), // exclue de tous les taux
    row({ statut: "SOUMISE", soumiseLe: new Date(NOW.getTime() - 30 * H), premiereSoumissionLe: new Date(NOW.getTime() - 30 * H), premiereSoumissionDansLesDelais: true, echeanceLe: new Date(NOW.getTime() + 5 * H) }), // non échue, en attente depuis 30 h
    row({ debutLe: new Date(NOW.getTime() - H), echeanceLe: new Date(NOW.getTime() + 3 * H) }), // à faire
  ];
  const k = computeKpis(rows, NOW, 24);

  it("compte les annulées à part et les exclut des dénominateurs", () => {
    expect(k.prevues).toBe(7);
    expect(k.annulees).toBe(1);
    expect(k.echues).toBe(5);
  });

  it("taux de réalisation = validées échues ÷ échues", () => {
    expect(k.valideesEchues).toBe(3);
    expect(k.tauxRealisation).toBe(60);
  });

  it("taux de soumission dans les délais = soumises à temps ÷ échues", () => {
    expect(k.soumisesDansLesDelais).toBe(2);
    expect(k.tauxSoumissionDansLesDelais).toBe(40);
  });

  it("taux de retard : jamais soumise ou soumise après l'échéance, hors non réalisée", () => {
    expect(k.enRetard).toBe(2);
    expect(k.nonRealisees).toBe(1);
    expect(k.tauxRetard).toBe(40);
  });

  it("taux de validation = validées ÷ soumises ; délai moyen sur la première décision", () => {
    expect(k.soumises).toBe(4);
    expect(k.tauxValidation).toBe(75);
    expect(k.delaiMoyenValidationHeures).toBe(4);
  });

  it("instantané : à faire, en attente de validation et retard de validation (scénario 12)", () => {
    expect(k.aFaire).toBe(1);
    expect(k.enAttenteValidation).toBe(1);
    expect(k.retardsValidation).toBe(1);
    // Soumise dans les délais mais pas encore validée : jamais en retard d'exécution.
    expect(k.enRetard).toBe(2);
  });

  it("aucun dénominateur : taux absents plutôt que 0 %", () => {
    const empty = computeKpis([], NOW, 24);
    expect(empty.tauxRealisation).toBeNull();
    expect(empty.delaiMoyenValidationHeures).toBeNull();
  });
});

describe("groupKpis (scénario 13)", () => {
  it("les totaux par groupe reconstituent le total filtré", () => {
    const rows = [
      { ...row(submitted(true, "VALIDEE")), dep: "A" },
      { ...row({}), dep: "A" },
      { ...row(submitted(true, "VALIDEE")), dep: "B" },
    ];
    const groups = groupKpis(rows, (r) => ({ key: r.dep, label: `Dép. ${r.dep}` }), NOW, 24);
    expect(groups.map((g) => [g.key, g.kpis.prevues, g.kpis.tauxRealisation])).toEqual([
      ["A", 2, 50],
      ["B", 1, 100],
    ]);
    expect(groups.reduce((s, g) => s + g.kpis.prevues, 0)).toBe(computeKpis(rows, NOW, 24).prevues);
  });
});
