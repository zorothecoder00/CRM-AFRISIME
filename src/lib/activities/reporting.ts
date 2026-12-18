import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { assigneeLabel, visibleInstancesWhere, type ActivityUser } from "@/lib/activities/access";
import { whereDisplayStatus, type ActivityDisplayStatus } from "@/lib/activities/status";
import {
  addCivilDays,
  addCivilMonths,
  civilDate,
  civilKey,
  civilWeekday,
  formatCivilDate,
  lomeInstant,
  todayCivil,
} from "@/lib/activities/time";
import type { KpiRow } from "@/lib/activities/kpi";

// Filtres communs (cahier des charges §11.2) du tableau de bord, des rapports
// et des exports — une seule interprétation des paramètres d'URL, pour que
// l'écran et le fichier exporté portent exactement sur les mêmes occurrences.
// La période porte sur l'ÉCHÉANCE des occurrences.

export const PERIODES = ["jour", "semaine", "mois", "trimestre", "annee", "perso"] as const;
export type Periode = (typeof PERIODES)[number];

export const PERIODE_LABELS: Record<Periode, string> = {
  jour: "Jour",
  semaine: "Semaine",
  mois: "Mois",
  trimestre: "Trimestre",
  annee: "Année",
  perso: "Personnalisée",
};

export type ActivityFilters = {
  periode: Periode;
  date?: string;
  du?: string;
  au?: string;
  departement?: string;
  superviseur?: string;
  collaborateur?: string;
  categorie?: string;
  priorite?: string;
  statut?: string;
  programmation?: string;
  /** Type d'activité : RECURRENTE ou PONCTUELLE. */
  type?: string;
  /** Point de vente AfriGes du modèle (code), ou « entreprise » pour les modèles sans point de vente. */
  pdv?: string;
  q?: string;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Valeur du filtre point de vente pour les modèles sans point de vente (toute l'entreprise). */
export const PDV_ENTREPRISE = "entreprise";

export function parseActivityFilters(params: Record<string, string | string[] | undefined>): ActivityFilters {
  const get = (k: string) => {
    const v = params[k];
    const s = Array.isArray(v) ? v[0] : v;
    return s && s.trim() ? s.trim() : undefined;
  };
  const periode = (PERIODES as readonly string[]).includes(get("periode") ?? "") ? (get("periode") as Periode) : "mois";
  const date = get("date");
  const du = get("du");
  const au = get("au");
  return {
    periode,
    date: date && DATE_RE.test(date) ? date : undefined,
    du: du && DATE_RE.test(du) ? du : undefined,
    au: au && DATE_RE.test(au) ? au : undefined,
    departement: get("departement"),
    superviseur: get("superviseur"),
    collaborateur: get("collaborateur"),
    categorie: get("categorie"),
    priorite: get("priorite"),
    statut: get("statut"),
    programmation: get("programmation"),
    type: get("type") === "RECURRENTE" || get("type") === "PONCTUELLE" ? get("type") : undefined,
    pdv: get("pdv"),
    q: get("q"),
  };
}

/** Paramètres d'URL représentant ces filtres (pour liens, pagination et export). */
export function filtersToSearchParams(filters: ActivityFilters, extra: Record<string, string | undefined> = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...filters, ...extra })) if (v) q.set(k, String(v));
  return q;
}

function mondayOf(day: Date) {
  return addCivilDays(day, -((civilWeekday(day) + 6) % 7));
}

export type ResolvedPeriod = { debut: Date; fin: Date; label: string };

/** Bornes civiles [debut, fin[ de la période, et libellé. */
export function resolvePeriod(filters: ActivityFilters, now: Date = new Date()): ResolvedPeriod {
  const anchor = filters.date ? civilDate(filters.date) : todayCivil(now);
  switch (filters.periode) {
    case "jour":
      return { debut: anchor, fin: addCivilDays(anchor, 1), label: formatCivilDate(anchor, { dateStyle: "full" }) };
    case "semaine": {
      const debut = mondayOf(anchor);
      return {
        debut,
        fin: addCivilDays(debut, 7),
        label: `Semaine du ${formatCivilDate(debut, { day: "numeric", month: "long", year: "numeric" })}`,
      };
    }
    case "trimestre": {
      const q = Math.floor(anchor.getUTCMonth() / 3);
      const debut = new Date(Date.UTC(anchor.getUTCFullYear(), q * 3, 1));
      return { debut, fin: addCivilMonths(debut, 3, 1), label: `T${q + 1} ${anchor.getUTCFullYear()}` };
    }
    case "annee": {
      const debut = new Date(Date.UTC(anchor.getUTCFullYear(), 0, 1));
      return { debut, fin: addCivilMonths(debut, 12, 1), label: `Année ${anchor.getUTCFullYear()}` };
    }
    case "perso": {
      const debut = filters.du ? civilDate(filters.du) : addCivilDays(todayCivil(now), -30);
      const finIncl = filters.au ? civilDate(filters.au) : todayCivil(now);
      const fin = addCivilDays(finIncl < debut ? debut : finIncl, 1);
      return {
        debut,
        fin,
        label: `Du ${formatCivilDate(debut)} au ${formatCivilDate(addCivilDays(fin, -1))}`,
      };
    }
    default: {
      const debut = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1));
      return { debut, fin: addCivilMonths(debut, 1, 1), label: formatCivilDate(debut, { month: "long", year: "numeric" }) };
    }
  }
}

/** Période précédente / suivante de même type (navigation). */
export function shiftPeriod(filters: ActivityFilters, direction: -1 | 1, now: Date = new Date()): string {
  const { debut } = resolvePeriod(filters, now);
  const step: Record<Exclude<Periode, "perso">, (d: Date) => Date> = {
    jour: (d) => addCivilDays(d, direction),
    semaine: (d) => addCivilDays(d, 7 * direction),
    mois: (d) => addCivilMonths(d, direction, 1),
    trimestre: (d) => addCivilMonths(d, 3 * direction, 1),
    annee: (d) => addCivilMonths(d, 12 * direction, 1),
  };
  return civilKey(filters.periode === "perso" ? debut : step[filters.periode](debut));
}

/** Filtres hors période (dimensions). */
function dimensionWhere(filters: ActivityFilters, user: ActivityUser, now: Date): Prisma.ActivityInstanceWhereInput[] {
  const and: Prisma.ActivityInstanceWhereInput[] = [visibleInstancesWhere(user)];
  if (filters.departement) and.push({ template: { departmentId: filters.departement === "aucun" ? null : filters.departement } });
  if (filters.superviseur) and.push({ superviseurId: filters.superviseur });
  if (filters.collaborateur) and.push({ responsableId: filters.collaborateur });
  if (filters.categorie) and.push({ template: { categorie: filters.categorie } });
  if (filters.pdv) and.push({ template: { afrigesPointDeVente: filters.pdv === PDV_ENTREPRISE ? null : filters.pdv } });
  if (filters.priorite) and.push({ priorite: filters.priorite as Prisma.EnumActivityPrioriteFilter["equals"] });
  if (filters.programmation) and.push({ scheduleId: filters.programmation });
  if (filters.type) and.push({ nature: filters.type as "RECURRENTE" | "PONCTUELLE" });
  if (filters.statut) and.push(whereDisplayStatus(filters.statut as ActivityDisplayStatus, now));
  if (filters.q) {
    and.push({
      OR: [
        { template: { code: { contains: filters.q, mode: "insensitive" } } },
        { template: { intitule: { contains: filters.q, mode: "insensitive" } } },
        { responsable: { name: { contains: filters.q, mode: "insensitive" } } },
        { template: { department: { name: { contains: filters.q, mode: "insensitive" } } } },
      ],
    });
  }
  return and;
}

export function buildInstanceWhere(
  filters: ActivityFilters,
  user: ActivityUser,
  range: { debut: Date; fin: Date },
  now: Date = new Date()
): Prisma.ActivityInstanceWhereInput {
  return {
    AND: [
      ...dimensionWhere(filters, user, now),
      { echeanceLe: { gte: lomeInstant(range.debut, "00:00"), lt: lomeInstant(range.fin, "00:00") } },
    ],
  };
}

export type ReportRow = KpiRow & {
  id: string;
  priorite: string;
  nature: string;
  code: string;
  intitule: string;
  categorie: string;
  categorieLabel: string;
  departmentId: string | null;
  departmentName: string | null;
  responsableId: string;
  responsableName: string;
  superviseurName: string | null;
  motif: string | null;
  /** Objectifs mesurables évalués et atteints sur l'occurrence (étapes à objectif renseignées). */
  objectifsEvalues: number;
  objectifsAtteints: number;
};

/** Occurrences filtrées, avec leur première soumission et décision. */
export async function loadReportRows(where: Prisma.ActivityInstanceWhereInput, take?: number): Promise<ReportRow[]> {
  const rows = await prisma.activityInstance.findMany({
    where,
    orderBy: { echeanceLe: "asc" },
    take,
    select: {
      id: true,
      statut: true,
      priorite: true,
      nature: true,
      debutLe: true,
      echeanceLe: true,
      soumiseLe: true,
      motifAnnulation: true,
      motifNonRealisation: true,
      responsableId: true,
      equipeId: true,
      responsable: { select: { name: true } },
      equipe: { select: { nom: true } },
      superviseur: { select: { name: true } },
      template: {
        select: {
          code: true,
          intitule: true,
          categorie: true,
          categorieRef: { select: { libelle: true } },
          departmentId: true,
          department: { select: { name: true } },
        },
      },
      steps: { where: { objectifAtteint: { not: null } }, select: { objectifAtteint: true } },
      submissions: {
        orderBy: { version: "asc" },
        take: 1,
        select: {
          soumisLe: true,
          dansLesDelais: true,
          // Première décision = premier niveau du circuit (délai moyen de validation).
          decisions: { orderBy: { niveau: "asc" }, take: 1, select: { decideLe: true } },
        },
      },
    },
  });
  return rows.map((r) => {
    const first = r.submissions[0];
    return {
      id: r.id,
      statut: r.statut,
      priorite: r.priorite,
      nature: r.nature,
      debutLe: r.debutLe,
      echeanceLe: r.echeanceLe,
      soumiseLe: r.soumiseLe,
      premiereSoumissionLe: first?.soumisLe ?? null,
      premiereSoumissionDansLesDelais: first ? first.dansLesDelais : null,
      premiereDecisionLe: first?.decisions[0]?.decideLe ?? null,
      code: r.template.code,
      intitule: r.template.intitule,
      categorie: r.template.categorie,
      categorieLabel: r.template.categorieRef.libelle,
      departmentId: r.template.departmentId,
      departmentName: r.template.department?.name ?? null,
      // Occurrence d'équipe pas encore prise en charge : regroupée sous l'équipe.
      responsableId: r.responsableId ?? `equipe:${r.equipeId ?? "aucune"}`,
      responsableName: r.responsable ? r.responsable.name : `${assigneeLabel(r)} (non prise en charge)`,
      superviseurName: r.superviseur?.name ?? null,
      motif: r.motifNonRealisation ?? r.motifAnnulation,
      objectifsEvalues: r.steps.length,
      objectifsAtteints: r.steps.filter((st) => st.objectifAtteint).length,
    };
  });
}

export type EvolutionBucket = { key: string; label: string; debut: Date; fin: Date };

/** Périodes précédentes pour l'évolution (6 mois par défaut, 8 semaines, 4 trimestres, 3 ans, 14 jours). */
export function evolutionBuckets(filters: ActivityFilters, now: Date = new Date()): EvolutionBucket[] {
  const { debut, fin } = resolvePeriod(filters, now);
  const buckets: EvolutionBucket[] = [];
  const fmtMonth = (d: Date) => formatCivilDate(d, { month: "short", year: "2-digit" });
  switch (filters.periode) {
    case "jour":
      for (let i = 13; i >= 0; i--) {
        const d = addCivilDays(debut, -i);
        buckets.push({ key: civilKey(d), label: formatCivilDate(d, { day: "numeric", month: "short" }), debut: d, fin: addCivilDays(d, 1) });
      }
      break;
    case "semaine":
      for (let i = 7; i >= 0; i--) {
        const d = addCivilDays(debut, -7 * i);
        buckets.push({ key: civilKey(d), label: formatCivilDate(d, { day: "numeric", month: "short" }), debut: d, fin: addCivilDays(d, 7) });
      }
      break;
    case "trimestre":
      for (let i = 3; i >= 0; i--) {
        const d = addCivilMonths(debut, -3 * i, 1);
        buckets.push({ key: civilKey(d), label: `T${Math.floor(d.getUTCMonth() / 3) + 1} ${d.getUTCFullYear()}`, debut: d, fin: addCivilMonths(d, 3, 1) });
      }
      break;
    case "annee":
      for (let i = 2; i >= 0; i--) {
        const d = addCivilMonths(debut, -12 * i, 1);
        buckets.push({ key: civilKey(d), label: String(d.getUTCFullYear()), debut: d, fin: addCivilMonths(d, 12, 1) });
      }
      break;
    default: {
      // Mois, ou période personnalisée : les 6 mois se terminant avec la période.
      const lastMonth = new Date(Date.UTC(addCivilDays(fin, -1).getUTCFullYear(), addCivilDays(fin, -1).getUTCMonth(), 1));
      for (let i = 5; i >= 0; i--) {
        const d = addCivilMonths(lastMonth, -i, 1);
        buckets.push({ key: civilKey(d), label: fmtMonth(d), debut: d, fin: addCivilMonths(d, 1, 1) });
      }
    }
  }
  return buckets;
}

/** Filtre Prisma pour toute la fenêtre d'évolution (mêmes dimensions, sans la période). */
export function buildEvolutionWhere(
  filters: ActivityFilters,
  user: ActivityUser,
  buckets: EvolutionBucket[],
  now: Date = new Date()
) {
  return buildInstanceWhere(filters, user, { debut: buckets[0].debut, fin: buckets[buckets.length - 1].fin }, now);
}

/** Listes des filtres (départements, utilisateurs, programmations actives). */
export async function loadFilterOptions() {
  const [departments, users, schedules, categories] = await Promise.all([
    prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.user.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.activitySchedule.findMany({
      where: { template: { statut: { not: "ARCHIVE" } } },
      select: {
        id: true,
        frequence: true,
        template: { select: { code: true, intitule: true } },
        responsable: { select: { name: true } },
        equipe: { select: { nom: true } },
      },
      orderBy: [{ template: { code: "asc" } }, { createdAt: "asc" }],
    }),
    // Toutes, même désactivées : des occurrences passées peuvent encore les porter.
    prisma.activityCategory.findMany({ orderBy: [{ ordre: "asc" }, { libelle: "asc" }], select: { code: true, libelle: true } }),
  ]);
  return {
    categories: categories.map((c) => ({ id: c.code, label: c.libelle })),
    departments: departments.map((d) => ({ id: d.id, label: d.name })),
    users: users.map((u) => ({ id: u.id, label: u.name })),
    schedules: schedules.map((s) => ({ id: s.id, label: `${s.template.code} — ${s.template.intitule} (${assigneeLabel(s)})` })),
  };
}

/** Répartit des lignes dans les périodes d'évolution selon leur échéance. */
export function rowsInBucket<R extends { echeanceLe: Date }>(rows: R[], bucket: EvolutionBucket): R[] {
  const from = lomeInstant(bucket.debut, "00:00");
  const to = lomeInstant(bucket.fin, "00:00");
  return rows.filter((r) => r.echeanceLe >= from && r.echeanceLe < to);
}
