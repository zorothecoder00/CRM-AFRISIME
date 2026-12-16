// Indicateurs mesurables d'une activité (cahier des charges §5 « Indicateurs /
// critères : mesures permettant d'apprécier le résultat », §17 « indicateurs
// de performance définitifs par activité »). Un objectif est porté par une
// étape de checklist : la valeur saisie par le collaborateur est comparée à la
// cible dès l'enregistrement de l'étape. Sans base de données (testable, et
// utilisable côté navigateur pour l'affichage).

export const OBJECTIF_OPERATEURS = ["EGAL", "AU_MOINS", "AU_PLUS", "ENTRE"] as const;
export type ObjectifOperateur = (typeof OBJECTIF_OPERATEURS)[number];

export const OBJECTIF_OPERATEUR_LABELS: Record<ObjectifOperateur, string> = {
  EGAL: "égal à",
  AU_MOINS: "au moins",
  AU_PLUS: "au plus",
  ENTRE: "entre",
};

export type Objective = {
  objectifOperateur: ObjectifOperateur | null;
  objectifValeur: number | null;
  objectifValeur2: number | null;
  objectifUnite: string | null;
  /** Réponse attendue pour une étape oui/non (« OUI » / « NON ») ou à choix. */
  objectifReponse: string | null;
};

type StepKind = "CASE" | "TEXTE" | "NOMBRE" | "DATE" | "CHOIX" | "OUI_NON" | "COMMENTAIRE";

/** L'étape porte-t-elle un objectif exploitable pour son type de réponse ? */
export function hasObjective(typeReponse: StepKind, o: Objective): boolean {
  if (typeReponse === "NOMBRE") {
    if (!o.objectifOperateur || o.objectifValeur === null) return false;
    return o.objectifOperateur !== "ENTRE" || o.objectifValeur2 !== null;
  }
  if (typeReponse === "OUI_NON" || typeReponse === "CHOIX") return !!o.objectifReponse;
  return false;
}

/** « 1 250,5 » ou « 1250.5 » → 1250.5 ; null si ce n'est pas un nombre. */
export function parseNumber(value: string | null | undefined): number | null {
  const v = value?.replace(/\s/g, "").replace(",", ".");
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Objectif atteint (true), manqué (false), ou non évaluable (null : pas
 * d'objectif, ou pas encore de réponse valable).
 */
export function evaluateObjective(typeReponse: StepKind, o: Objective, valeur: string | null | undefined): boolean | null {
  if (!hasObjective(typeReponse, o)) return null;
  if (typeReponse === "NOMBRE") {
    const n = parseNumber(valeur);
    if (n === null) return null;
    const a = o.objectifValeur!;
    switch (o.objectifOperateur) {
      case "EGAL":
        return n === a;
      case "AU_MOINS":
        return n >= a;
      case "AU_PLUS":
        return n <= a;
      case "ENTRE":
        return n >= Math.min(a, o.objectifValeur2!) && n <= Math.max(a, o.objectifValeur2!);
      default:
        return null;
    }
  }
  const v = valeur?.trim();
  if (!v) return null;
  return v === o.objectifReponse;
}

const fmt = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 2 });

/** « ≤ 0 FCFA », « ≥ 90 % », « entre 10 et 20 kg », « Oui », « « Conforme » ». */
export function describeObjective(typeReponse: StepKind, o: Objective): string | null {
  if (!hasObjective(typeReponse, o)) return null;
  if (typeReponse === "OUI_NON") return o.objectifReponse === "OUI" ? "Oui" : "Non";
  if (typeReponse === "CHOIX") return `« ${o.objectifReponse} »`;
  const u = o.objectifUnite?.trim() ? ` ${o.objectifUnite.trim()}` : "";
  const a = fmt(o.objectifValeur!);
  switch (o.objectifOperateur) {
    case "EGAL":
      return `= ${a}${u}`;
    case "AU_MOINS":
      return `≥ ${a}${u}`;
    case "AU_PLUS":
      return `≤ ${a}${u}`;
    case "ENTRE":
      return `entre ${a} et ${fmt(o.objectifValeur2!)}${u}`;
    default:
      return null;
  }
}

/** Objectifs évalués et atteints sur un ensemble d'étapes. */
export function countObjectives(steps: { objectifAtteint: boolean | null }[]): { evalues: number; atteints: number } {
  const evaluated = steps.filter((s) => s.objectifAtteint !== null);
  return { evalues: evaluated.length, atteints: evaluated.filter((s) => s.objectifAtteint).length };
}

/** Pourcentage arrondi, null sans objectif évalué. */
export function objectiveRate(c: { evalues: number; atteints: number }): number | null {
  return c.evalues === 0 ? null : Math.round((c.atteints / c.evalues) * 100);
}

/**
 * Objectifs des occurrences VALIDÉES seulement : les indicateurs consolidés
 * portent sur des données contrôlées (cahier des charges §10).
 */
export function validatedObjectives(rows: { statut: string; objectifsEvalues: number; objectifsAtteints: number }[]) {
  const validated = rows.filter((r) => r.statut === "VALIDEE");
  return {
    evalues: validated.reduce((s, r) => s + r.objectifsEvalues, 0),
    atteints: validated.reduce((s, r) => s + r.objectifsAtteints, 0),
  };
}
