// Indicateurs du module Activités récurrentes (Phase 4, définitions du
// cahier des charges §11.3), calculés à partir des occurrences et de leur
// historique de soumission — sans base de données, pour être testables.
//
// Traitement explicite des cas qui fausseraient les taux :
// - les occurrences ANNULÉES sont exclues de tous les dénominateurs et
//   comptées à part ;
// - une occurrence « échue » est une occurrence non annulée dont l'échéance
//   est arrivée : seules elles entrent dans les taux de réalisation, de
//   soumission dans les délais et de retard (une activité validée en avance
//   n'est comptée qu'une fois son échéance arrivée, sinon le taux dépasserait
//   100 %) ;
// - « en retard » = échue sans soumission dans les délais (jamais soumise, ou
//   première soumission après l'échéance), hors occurrences déclarées non
//   réalisées, comptées à part ;
// - les reports (jour non ouvré) ne sont pas des retards : l'échéance
//   reportée est la référence.

export type KpiRow = {
  statut: "PLANIFIEE" | "EN_COURS" | "SOUMISE" | "A_CORRIGER" | "VALIDEE" | "NON_REALISEE" | "ANNULEE";
  debutLe: Date;
  echeanceLe: Date;
  soumiseLe: Date | null;
  /** Première soumission (version 1), et la décision prise sur elle. */
  premiereSoumissionLe: Date | null;
  premiereSoumissionDansLesDelais: boolean | null;
  premiereDecisionLe: Date | null;
};

export type Kpis = {
  prevues: number;
  annulees: number;
  echues: number;
  validees: number;
  valideesEchues: number;
  soumises: number;
  soumisesDansLesDelais: number;
  enRetard: number;
  nonRealisees: number;
  aFaire: number;
  enCours: number;
  enAttenteValidation: number;
  retardsValidation: number;
  /** Pourcentages arrondis à l'unité ; null si le dénominateur est nul. */
  tauxRealisation: number | null;
  tauxSoumissionDansLesDelais: number | null;
  tauxValidation: number | null;
  tauxRetard: number | null;
  /** Heures entre première soumission et première décision. */
  delaiMoyenValidationHeures: number | null;
};

const pct = (num: number, den: number) => (den === 0 ? null : Math.round((num / den) * 100));

export function isEchue(row: Pick<KpiRow, "statut" | "echeanceLe">, now: Date) {
  return row.statut !== "ANNULEE" && row.echeanceLe <= now;
}

export function isEnRetard(row: KpiRow, now: Date) {
  if (!isEchue(row, now) || row.statut === "NON_REALISEE") return false;
  if (row.premiereSoumissionLe) return row.premiereSoumissionDansLesDelais === false;
  return true;
}

export function computeKpis(rows: KpiRow[], now: Date, delaiValidationHeures: number): Kpis {
  const active = rows.filter((r) => r.statut !== "ANNULEE");
  const echues = active.filter((r) => isEchue(r, now));
  const soumises = active.filter((r) => r.premiereSoumissionLe);
  const validees = active.filter((r) => r.statut === "VALIDEE");
  const valideesEchues = echues.filter((r) => r.statut === "VALIDEE");
  const dansLesDelais = echues.filter((r) => r.premiereSoumissionDansLesDelais === true);
  const enRetard = active.filter((r) => isEnRetard(r, now));

  const delais = active
    .filter((r) => r.premiereSoumissionLe && r.premiereDecisionLe)
    .map((r) => (r.premiereDecisionLe!.getTime() - r.premiereSoumissionLe!.getTime()) / 3600000);

  return {
    prevues: active.length,
    annulees: rows.length - active.length,
    echues: echues.length,
    validees: validees.length,
    valideesEchues: valideesEchues.length,
    soumises: soumises.length,
    soumisesDansLesDelais: dansLesDelais.length,
    enRetard: enRetard.length,
    nonRealisees: active.filter((r) => r.statut === "NON_REALISEE").length,
    aFaire: active.filter((r) => r.statut === "PLANIFIEE" && r.debutLe <= now && r.echeanceLe >= now).length,
    enCours: active.filter((r) => (r.statut === "EN_COURS" || r.statut === "A_CORRIGER") && r.echeanceLe >= now).length,
    enAttenteValidation: active.filter((r) => r.statut === "SOUMISE").length,
    retardsValidation: active.filter(
      (r) => r.statut === "SOUMISE" && r.soumiseLe && now.getTime() - r.soumiseLe.getTime() > delaiValidationHeures * 3600000
    ).length,
    tauxRealisation: pct(valideesEchues.length, echues.length),
    tauxSoumissionDansLesDelais: pct(dansLesDelais.length, echues.length),
    tauxValidation: pct(validees.length, soumises.length),
    tauxRetard: pct(enRetard.length, echues.length),
    delaiMoyenValidationHeures:
      delais.length === 0 ? null : Math.round((delais.reduce((a, b) => a + b, 0) / delais.length) * 10) / 10,
  };
}

export type GroupKpi = { key: string; label: string; kpis: Kpis };

/** Indicateurs par groupe (département, collaborateur, priorité, catégorie...), triés par volume. */
export function groupKpis<R extends KpiRow>(
  rows: R[],
  keyOf: (row: R) => { key: string; label: string },
  now: Date,
  delaiValidationHeures: number
): GroupKpi[] {
  const groups = new Map<string, { label: string; rows: R[] }>();
  for (const row of rows) {
    const { key, label } = keyOf(row);
    const g = groups.get(key) ?? { label, rows: [] };
    g.rows.push(row);
    groups.set(key, g);
  }
  return [...groups.entries()]
    .map(([key, g]) => ({ key, label: g.label, kpis: computeKpis(g.rows, now, delaiValidationHeures) }))
    .sort((a, b) => b.kpis.prevues - a.kpis.prevues || a.label.localeCompare(b.label, "fr"));
}

export function formatRate(rate: number | null): string {
  return rate === null ? "—" : `${rate} %`;
}

export function formatHours(hours: number | null): string {
  if (hours === null) return "—";
  if (hours < 48) return `${hours.toLocaleString("fr-FR")} h`;
  return `${(Math.round((hours / 24) * 10) / 10).toLocaleString("fr-FR")} j`;
}
