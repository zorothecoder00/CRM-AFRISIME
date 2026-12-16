import { prisma } from "@/lib/prisma";
import { decidableInstancesWhere, isValidationLate, unclaimedForUserWhere, type ActivityUser } from "@/lib/activities/access";
import { getActivitySettings } from "@/lib/activities/engine";
import { computeKpis, groupKpis, type GroupKpi, type Kpis } from "@/lib/activities/kpi";
import { buildInstanceWhere, loadReportRows, parseActivityFilters, resolvePeriod } from "@/lib/activities/reporting";
import { whereDisplayStatus } from "@/lib/activities/status";
import { canDecideAtLevel, currentLevel, delegationCovers, parseCircuit } from "@/lib/activities/validation-circuit";
import { activeDelegationsOf } from "@/lib/activities/delegations";

// Activités récurrentes dans les tableaux de bord de l'application (cahier
// des charges §10, « Tableau de bord : consolider les indicateurs validés des
// différents modules ») :
// - « Tableaux de bord » (Direction) : widget des indicateurs du mois ;
// - « Pour vous » (chacun) : ses activités à faire, en retard, à corriger, à contrôler.

const QUEUE_LIMIT = 200;

const QUEUE_INCLUDE = {
  template: { select: { code: true, intitule: true, departmentId: true } },
  responsable: { select: { name: true } },
  equipe: { select: { nom: true } },
  submissions: { orderBy: { version: "desc" }, take: 1, select: { decisions: { select: { decideurId: true } } } },
} as const;

/**
 * Soumissions dont le niveau en cours du circuit de validation revient à
 * l'utilisateur (même règle que la page « Suivi et validation »), plus ses
 * propres soumissions au premier niveau couvertes par une délégation
 * d'auto-validation en vigueur (marquées `autoValidation`).
 */
export async function instancesToDecide(user: ActivityUser, now: Date = new Date()) {
  const [soumises, delegations] = await Promise.all([
    prisma.activityInstance.findMany({
      where: { AND: [decidableInstancesWhere(user), { statut: "SOUMISE" }] },
      include: QUEUE_INCLUDE,
      orderBy: { soumiseLe: "asc" },
      take: QUEUE_LIMIT,
    }),
    activeDelegationsOf(user.id, now),
  ]);
  const own =
    delegations.length > 0
      ? (
          await prisma.activityInstance.findMany({
            where: { responsableId: user.id, statut: "SOUMISE", niveauEnCours: 1 },
            include: QUEUE_INCLUDE,
            orderBy: { soumiseLe: "asc" },
            take: QUEUE_LIMIT,
          })
        ).filter((i) =>
          delegations.some((d) =>
            delegationCovers(d, { responsableId: i.responsableId, templateId: i.templateId, departmentId: i.template.departmentId }, now)
          )
        )
      : [];

  const withLevel = <T extends (typeof soumises)[number]>(i: T) => {
    const circuit = parseCircuit(i.niveauxValidation);
    return { ...i, circuit, level: currentLevel(circuit, i.niveauEnCours) };
  };
  const others = soumises.map(withLevel).filter((i) =>
    canDecideAtLevel(
      user,
      i.level,
      { responsableId: i.responsableId, superviseurId: i.superviseurId, departmentId: i.template.departmentId },
      i.submissions[0]?.decisions.map((d) => d.decideurId) ?? []
    )
  );
  return [
    ...others.map((i) => ({ ...i, autoValidation: false })),
    ...own.map(withLevel).map((i) => ({ ...i, autoValidation: true })),
  ];
}

export type PersonalActivitySummary = {
  aFaire: number;
  enRetard: number;
  aCorriger: number;
  aControler: number;
  aControlerEnRetard: number;
};

/** Compteurs de « Pour vous » ; null si la personne n'a rien en cours ni à contrôler. */
export async function loadPersonalActivitySummary(user: ActivityUser, now: Date = new Date()): Promise<PersonalActivitySummary | null> {
  const mine = { OR: [{ responsableId: user.id }, unclaimedForUserWhere(user.id)] };
  const [aFaire, enRetard, aCorriger, toDecide, settings] = await Promise.all([
    prisma.activityInstance.count({ where: { AND: [mine, whereDisplayStatus("A_FAIRE", now)] } }),
    prisma.activityInstance.count({ where: { AND: [mine, whereDisplayStatus("EN_RETARD", now)] } }),
    prisma.activityInstance.count({ where: { responsableId: user.id, statut: "A_CORRIGER" } }),
    instancesToDecide(user),
    getActivitySettings(),
  ]);
  const summary = {
    aFaire,
    enRetard,
    aCorriger,
    aControler: toDecide.length,
    aControlerEnRetard: toDecide.filter((i) => isValidationLate(i, settings.delaiValidationHeures, now)).length,
  };
  return Object.values(summary).some((n) => n > 0) ? summary : null;
}

export type ActivitiesWidgetData = {
  periodLabel: string;
  kpis: Kpis;
  anomaliesOuvertes: number;
  parDepartement: GroupKpi[];
};

/** Widget « Activités récurrentes » : mois en cours, dans le périmètre visible de l'utilisateur. */
export async function loadActivitiesWidgetData(user: ActivityUser, now: Date = new Date()): Promise<ActivitiesWidgetData> {
  const filters = parseActivityFilters({});
  const period = resolvePeriod(filters, now);
  const where = buildInstanceWhere(filters, user, period, now);
  const [settings, rows, anomaliesOuvertes] = await Promise.all([
    getActivitySettings(),
    loadReportRows(where),
    prisma.activityAnomaly.count({ where: { statut: { in: ["OUVERTE", "EN_TRAITEMENT"] }, instance: where } }),
  ]);
  return {
    periodLabel: period.label,
    kpis: computeKpis(rows, now, settings.delaiValidationHeures),
    anomaliesOuvertes,
    parDepartement: groupKpis(
      rows,
      (r) => ({ key: r.departmentId ?? "aucun", label: r.departmentName ?? "Sans département" }),
      now,
      settings.delaiValidationHeures
    ),
  };
}
