import { computeKpis, groupKpis, isEnRetard, type GroupKpi, type KpiRow, type Kpis } from "@/lib/activities/kpi";
import { validatedObjectives } from "@/lib/activities/objectives";

// Lien Activités récurrentes → Évaluations RH (cahier des charges §10,
// « Évaluation personnel ») : consolider, sur la période d'une évaluation, les
// activités assignées à la personne évaluée, leurs résultats et leurs retards,
// sans évaluation automatique non contrôlée. Ces chiffres informent
// l'évaluateur ; ils ne produisent ni note ni score.
//
// Fonctions pures (testables) : le chargement est dans evaluation-summary-data.ts.

export type EvaluationActivityRow = KpiRow & {
  id: string;
  code: string;
  intitule: string;
  categorie: string;
  categorieLabel: string;
  motifStatut: "EN_ATTENTE" | "ACCEPTE" | "REFUSE" | null;
  objectifsEvalues: number;
  objectifsAtteints: number;
};

export type EvaluationIssue = {
  id: string;
  code: string;
  intitule: string;
  echeanceLe: Date;
  nature: "EN_RETARD" | "NON_REALISEE";
  motifStatut: EvaluationActivityRow["motifStatut"];
};

export type SupervisionSummary = {
  /** Soumissions reçues sur la période (premières soumissions). */
  controles: number;
  /** Premières décisions prises au-delà du délai de contrôle (ou toujours en attente au-delà). */
  horsDelai: number;
  delaiMoyenHeures: number | null;
};

export type EvaluationActivitySummary = {
  kpis: Kpis;
  /** Non-réalisations dont le motif a été accepté par le superviseur. */
  motifsAcceptes: number;
  correctionsDemandees: number;
  anomalies: number;
  /** Objectifs mesurables des activités validées de la période. */
  objectifs: { evalues: number; atteints: number };
  issues: EvaluationIssue[];
  parCategorie: GroupKpi[];
  supervision: SupervisionSummary | null;
};

/** Retards et non-réalisations, du plus récent au plus ancien. */
export function evaluationIssues(rows: EvaluationActivityRow[], now: Date): EvaluationIssue[] {
  return rows
    .filter((r) => r.statut === "NON_REALISEE" || isEnRetard(r, now))
    .sort((a, b) => b.echeanceLe.getTime() - a.echeanceLe.getTime())
    .map((r) => ({
      id: r.id,
      code: r.code,
      intitule: r.intitule,
      echeanceLe: r.echeanceLe,
      nature: r.statut === "NON_REALISEE" ? "NON_REALISEE" : "EN_RETARD",
      motifStatut: r.motifStatut,
    }));
}

/**
 * Rôle de superviseur : délai entre chaque première soumission et la première
 * décision. Une soumission encore sans décision compte hors délai dès que le
 * délai de contrôle est dépassé.
 */
export function supervisionSummary(rows: KpiRow[], now: Date, delaiValidationHeures: number): SupervisionSummary | null {
  const soumises = rows.filter((r) => r.statut !== "ANNULEE" && r.premiereSoumissionLe);
  if (soumises.length === 0) return null;
  const limite = delaiValidationHeures * 3_600_000;
  const horsDelai = soumises.filter((r) => {
    const fin = (r.premiereDecisionLe ?? now).getTime();
    return fin - r.premiereSoumissionLe!.getTime() > limite;
  }).length;
  return { controles: soumises.length, horsDelai, delaiMoyenHeures: computeKpis(soumises, now, delaiValidationHeures).delaiMoyenValidationHeures };
}

export function summarizeForEvaluation(params: {
  rows: EvaluationActivityRow[];
  supervisedRows: KpiRow[];
  correctionsDemandees: number;
  anomalies: number;
  now: Date;
  delaiValidationHeures: number;
}): EvaluationActivitySummary {
  const { rows, now, delaiValidationHeures } = params;
  return {
    kpis: computeKpis(rows, now, delaiValidationHeures),
    motifsAcceptes: rows.filter((r) => r.statut === "NON_REALISEE" && r.motifStatut === "ACCEPTE").length,
    correctionsDemandees: params.correctionsDemandees,
    anomalies: params.anomalies,
    objectifs: validatedObjectives(rows),
    issues: evaluationIssues(rows, now),
    parCategorie: groupKpis(rows, (r) => ({ key: r.categorie, label: r.categorieLabel }), now, delaiValidationHeures),
    supervision: supervisionSummary(params.supervisedRows, now, delaiValidationHeures),
  };
}
