import type { Prisma } from "@/generated/prisma/client";

// Statut AFFICHÉ d'une occurrence (cycle de vie du cahier des charges) à
// partir du statut enregistré et de l'heure courante :
// - « À venir » / « À faire » : PLANIFIEE avant / après l'heure de début ;
// - « En retard » : échéance dépassée sans soumission (PLANIFIEE, EN_COURS ou
//   A_CORRIGER). Une occurrence SOUMISE dans les délais n'est jamais en retard
//   d'exécution, même si sa validation tarde (suivi séparé, Phase 2).

export type ActivityDisplayStatus =
  | "A_VENIR"
  | "A_FAIRE"
  | "EN_COURS"
  | "SOUMISE"
  | "A_CORRIGER"
  | "VALIDEE"
  | "EN_RETARD"
  | "NON_REALISEE"
  | "ANNULEE";

type StoredStatus = "PLANIFIEE" | "EN_COURS" | "SOUMISE" | "A_CORRIGER" | "VALIDEE" | "NON_REALISEE" | "ANNULEE";

const OPEN_STATUSES: StoredStatus[] = ["PLANIFIEE", "EN_COURS", "A_CORRIGER"];

export function displayStatus(
  instance: { statut: StoredStatus; debutLe: Date; echeanceLe: Date },
  now: Date = new Date()
): ActivityDisplayStatus {
  if (OPEN_STATUSES.includes(instance.statut) && now > instance.echeanceLe) return "EN_RETARD";
  if (instance.statut === "PLANIFIEE") return now < instance.debutLe ? "A_VENIR" : "A_FAIRE";
  return instance.statut;
}

export const DISPLAY_STATUS_LABELS: Record<ActivityDisplayStatus, string> = {
  A_VENIR: "À venir",
  A_FAIRE: "À faire",
  EN_COURS: "En cours",
  SOUMISE: "Soumise",
  A_CORRIGER: "À corriger",
  VALIDEE: "Validée",
  EN_RETARD: "En retard",
  NON_REALISEE: "Non réalisée",
  ANNULEE: "Annulée",
};

export const DISPLAY_STATUS_TONES: Record<
  ActivityDisplayStatus,
  "secondary" | "outline" | "success" | "warning" | "destructive" | "info" | "violet"
> = {
  A_VENIR: "outline",
  A_FAIRE: "info",
  EN_COURS: "violet",
  SOUMISE: "secondary",
  A_CORRIGER: "warning",
  VALIDEE: "success",
  EN_RETARD: "destructive",
  NON_REALISEE: "destructive",
  ANNULEE: "outline",
};

/** Filtre Prisma équivalent à un statut affiché (mêmes règles que displayStatus). */
export function whereDisplayStatus(status: ActivityDisplayStatus, now: Date = new Date()): Prisma.ActivityInstanceWhereInput {
  switch (status) {
    case "A_VENIR":
      return { statut: "PLANIFIEE", debutLe: { gt: now } };
    case "A_FAIRE":
      return { statut: "PLANIFIEE", debutLe: { lte: now }, echeanceLe: { gte: now } };
    case "EN_COURS":
      return { statut: "EN_COURS", echeanceLe: { gte: now } };
    case "A_CORRIGER":
      return { statut: "A_CORRIGER", echeanceLe: { gte: now } };
    case "EN_RETARD":
      return { statut: { in: OPEN_STATUSES }, echeanceLe: { lt: now } };
    default:
      return { statut: status };
  }
}

export const PRIORITE_LABELS: Record<string, string> = {
  BASSE: "Basse",
  NORMALE: "Normale",
  ELEVEE: "Élevée",
  URGENTE: "Urgente",
};

export const PRIORITE_TONES: Record<string, "outline" | "secondary" | "warning" | "destructive"> = {
  BASSE: "outline",
  NORMALE: "secondary",
  ELEVEE: "warning",
  URGENTE: "destructive",
};

export const CATEGORIE_LABELS: Record<string, string> = {
  FINANCE: "Finance",
  CAISSE: "Caisse",
  COMMERCIAL: "Commercial",
  APPROVISIONNEMENT: "Approvisionnement",
  STOCK: "Stock",
  LOGISTIQUE: "Logistique",
  CREDIT: "Crédit / recouvrement",
  RH: "Ressources humaines",
  ADMINISTRATION: "Administration",
  MARKETING: "Marketing",
  DEVELOPPEMENT: "Développement",
  RELATION_CLIENT: "Relation clientèle",
  DIRECTION: "Direction",
};

export const GRAVITE_LABELS: Record<string, string> = { MINEURE: "Mineure", MAJEURE: "Majeure", CRITIQUE: "Critique" };

export const ANOMALY_STATUT_LABELS: Record<string, string> = {
  OUVERTE: "Ouverte",
  EN_TRAITEMENT: "En traitement",
  RESOLUE: "Résolue",
  CLASSEE: "Classée sans suite",
};

export const NATURE_LABELS: Record<string, string> = {
  RECURRENTE: "Récurrente",
  PONCTUELLE: "Ponctuelle",
};

export const TEMPLATE_STATUT_LABELS: Record<string, string> = {
  BROUILLON: "Brouillon",
  ACTIF: "Actif",
  SUSPENDU: "Suspendu",
  ARCHIVE: "Archivé",
};

export const TEMPLATE_STATUT_TONES: Record<string, "outline" | "success" | "warning" | "secondary"> = {
  BROUILLON: "outline",
  ACTIF: "success",
  SUSPENDU: "warning",
  ARCHIVE: "secondary",
};

export const FREQUENCE_LABELS: Record<string, string> = {
  QUOTIDIENNE: "Quotidienne",
  HEBDOMADAIRE: "Hebdomadaire",
  MENSUELLE: "Mensuelle",
  TRIMESTRIELLE: "Trimestrielle",
  SEMESTRIELLE: "Semestrielle",
  ANNUELLE: "Annuelle",
  PERSONNALISEE: "Personnalisée",
};

export const WEEKDAY_SHORT = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];
export const WEEKDAY_LONG = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** Résumé lisible d'une règle de programmation. */
export function describeSchedule(s: {
  frequence: string;
  joursSemaine: number[];
  regleMensuelle: string;
  jourDuMois: number | null;
  moisReference: number | null;
  intervalle: number | null;
  uniteIntervalle: string | null;
  heureDebut: string;
  heureEcheance: string;
  delaiEcheanceJours: number;
}): string {
  const days = (list: number[]) => [...list].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => WEEKDAY_LONG[d]).join(", ");
  const dayRule =
    s.regleMensuelle === "DERNIER_JOUR"
      ? "le dernier jour"
      : s.regleMensuelle === "DERNIER_JOUR_OUVRE"
        ? "le dernier jour ouvré"
        : `le ${s.jourDuMois ?? "même jour que le début"}`;
  let base: string;
  switch (s.frequence) {
    case "QUOTIDIENNE":
      base = s.joursSemaine.length ? `Chaque ${days(s.joursSemaine)}` : "Chaque jour ouvré";
      break;
    case "HEBDOMADAIRE":
      base = `Chaque semaine (${days(s.joursSemaine)})`;
      break;
    case "MENSUELLE":
      base = `Chaque mois, ${dayRule}`;
      break;
    case "TRIMESTRIELLE":
    case "SEMESTRIELLE":
    case "ANNUELLE": {
      const label = s.frequence === "TRIMESTRIELLE" ? "Chaque trimestre" : s.frequence === "SEMESTRIELLE" ? "Chaque semestre" : "Chaque année";
      base = `${label}, ${dayRule}${s.moisReference ? ` (à partir de ${MONTHS[s.moisReference - 1]})` : ""}`;
      break;
    }
    default: {
      const unit = s.uniteIntervalle === "MOIS" ? "mois" : s.uniteIntervalle === "SEMAINES" ? "semaine(s)" : "jour(s)";
      base = `Tous les ${s.intervalle ?? 1} ${unit}`;
    }
  }
  const echeance =
    s.delaiEcheanceJours > 0 ? `échéance J+${s.delaiEcheanceJours} à ${s.heureEcheance}` : `échéance ${s.heureEcheance}`;
  return `${base} · ${s.heureDebut} → ${echeance}`;
}
