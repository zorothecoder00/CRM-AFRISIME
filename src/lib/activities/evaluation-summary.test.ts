import { describe, expect, it } from "vitest";
import type { KpiRow } from "@/lib/activities/kpi";
import {
  evaluationIssues,
  summarizeForEvaluation,
  supervisionSummary,
  type EvaluationActivityRow,
} from "@/lib/activities/evaluation-summary";

const NOW = new Date("2026-06-15T12:00:00Z");
const H = 3_600_000;

function row(id: string, overrides: Partial<EvaluationActivityRow> = {}): EvaluationActivityRow {
  return {
    id,
    code: `ACT-${id}`,
    intitule: `Activité ${id}`,
    categorie: "CAISSE",
    categorieLabel: "Caisse",
    motifStatut: null,
    objectifsEvalues: 0,
    objectifsAtteints: 0,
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

const validatedOnTime = (at: number): Partial<EvaluationActivityRow> => ({
  statut: "VALIDEE",
  soumiseLe: new Date(at),
  premiereSoumissionLe: new Date(at),
  premiereSoumissionDansLesDelais: true,
  premiereDecisionLe: new Date(at + 3 * H),
});

describe("evaluationIssues", () => {
  it("retient les retards et les non-réalisations, les plus récents d'abord", () => {
    const issues = evaluationIssues(
      [
        row("ok", validatedOnTime(NOW.getTime() - 5 * H)),
        row("retard-ancien", { echeanceLe: new Date(NOW.getTime() - 48 * H) }),
        row("non-realisee", { statut: "NON_REALISEE", motifStatut: "ACCEPTE", echeanceLe: new Date(NOW.getTime() - 24 * H) }),
        row("a-venir", { echeanceLe: new Date(NOW.getTime() + 24 * H) }),
        row("annulee", { statut: "ANNULEE" }),
      ],
      NOW
    );
    expect(issues.map((i) => [i.id, i.nature])).toEqual([
      ["non-realisee", "NON_REALISEE"],
      ["retard-ancien", "EN_RETARD"],
    ]);
    expect(issues[0].motifStatut).toBe("ACCEPTE");
  });
});

describe("supervisionSummary", () => {
  const submittedAt = NOW.getTime() - 100 * H;
  const supervised = (decisionAfterH: number | null): KpiRow => ({
    statut: decisionAfterH === null ? "SOUMISE" : "VALIDEE",
    debutLe: new Date(submittedAt - 10 * H),
    echeanceLe: new Date(submittedAt + H),
    soumiseLe: new Date(submittedAt),
    premiereSoumissionLe: new Date(submittedAt),
    premiereSoumissionDansLesDelais: true,
    premiereDecisionLe: decisionAfterH === null ? null : new Date(submittedAt + decisionAfterH * H),
  });

  it("compte les contrôles hors délai, y compris ceux encore en attente", () => {
    const s = supervisionSummary([supervised(2), supervised(30), supervised(null)], NOW, 24);
    expect(s).toEqual({ controles: 3, horsDelai: 2, delaiMoyenHeures: 16 });
  });

  it("ne renvoie rien sans soumission à contrôler", () => {
    expect(supervisionSummary([], NOW, 24)).toBeNull();
  });
});

describe("summarizeForEvaluation", () => {
  it("consolide résultats, motifs acceptés et catégories, sans produire de note", () => {
    const summary = summarizeForEvaluation({
      rows: [
        row("a", validatedOnTime(NOW.getTime() - 5 * H)),
        row("b", { statut: "NON_REALISEE", motifStatut: "ACCEPTE" }),
        row("c", { categorie: "STOCK", categorieLabel: "Stock" }),
      ],
      supervisedRows: [],
      correctionsDemandees: 1,
      anomalies: 0,
      now: NOW,
      delaiValidationHeures: 24,
    });
    expect(summary.kpis.echues).toBe(3);
    expect(summary.kpis.valideesEchues).toBe(1);
    expect(summary.kpis.nonRealisees).toBe(1);
    expect(summary.kpis.enRetard).toBe(1);
    expect(summary.motifsAcceptes).toBe(1);
    expect(summary.parCategorie.map((g) => [g.label, g.kpis.prevues])).toEqual([
      ["Caisse", 2],
      ["Stock", 1],
    ]);
    expect(summary.supervision).toBeNull();
    expect(Object.keys(summary)).not.toContain("score");
  });
});
