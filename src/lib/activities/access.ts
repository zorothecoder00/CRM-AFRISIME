import { PERMISSIONS } from "@/lib/permissions";
import type { Prisma } from "@/generated/prisma/client";

// Droits du module Activités récurrentes, par action ET par périmètre :
// - ACTIVITY_MANAGE_ALL : tous les départements (y compris modèles sans département) ;
// - ACTIVITY_MANAGE : uniquement les modèles de son propre département ;
// - ACTIVITY_READ : consultation globale ;
// - sans permission : uniquement ses propres occurrences (« Mes activités »).

export type ActivityUser = { id: string; permissions: string[]; departmentId: string | null };

export function canManageAllActivities(user: ActivityUser): boolean {
  return user.permissions.includes(PERMISSIONS.ACTIVITY_MANAGE_ALL);
}

/** Peut créer/modifier/programmer des modèles d'au moins un périmètre. */
export function canManageSomeActivities(user: ActivityUser): boolean {
  return canManageAllActivities(user) || (user.permissions.includes(PERMISSIONS.ACTIVITY_MANAGE) && !!user.departmentId);
}

/** Peut gérer un modèle (et ses programmations) rattaché à ce département. */
export function canManageActivityDepartment(user: ActivityUser, departmentId: string | null): boolean {
  if (canManageAllActivities(user)) return true;
  return (
    user.permissions.includes(PERMISSIONS.ACTIVITY_MANAGE) &&
    !!departmentId &&
    departmentId === user.departmentId
  );
}

export function canReadAllActivities(user: ActivityUser): boolean {
  return user.permissions.includes(PERMISSIONS.ACTIVITY_READ) || canManageSomeActivities(user);
}

export function canConfigureActivities(user: ActivityUser): boolean {
  return user.permissions.includes(PERMISSIONS.ACTIVITY_SETTINGS);
}

/**
 * Occurrences visibles : toutes pour ACTIVITY_READ, sinon celles dont on est
 * responsable ou superviseur, plus celles de son département pour un
 * gestionnaire limité à son département.
 */
export function visibleInstancesWhere(user: ActivityUser): Prisma.ActivityInstanceWhereInput {
  if (user.permissions.includes(PERMISSIONS.ACTIVITY_READ) || canManageAllActivities(user)) return {};
  const or: Prisma.ActivityInstanceWhereInput[] = [
    { responsableId: user.id },
    { superviseurId: user.id },
    // Occurrences confiées à une de ses équipes, pas encore prises en charge.
    unclaimedForUserWhere(user.id),
  ];
  if (canManageSomeActivities(user) && user.departmentId) {
    or.push({ template: { departmentId: user.departmentId } });
  }
  return { OR: or };
}

/** Prochain code ACT-XXXX (le plus grand code existant + 1). */
export async function nextActivityCode(db: {
  activityTemplate: { findMany: (args: { select: { code: true }; where: { code: { startsWith: string } } }) => Promise<{ code: string }[]> };
}): Promise<string> {
  const codes = await db.activityTemplate.findMany({ select: { code: true }, where: { code: { startsWith: "ACT-" } } });
  const max = codes.reduce((m, { code }) => Math.max(m, Number(code.slice(4)) || 0), 0);
  return `ACT-${String(max + 1).padStart(4, "0")}`;
}

// ---------- Phase 2 : exécution et contrôle ----------

type InstanceAccess = {
  responsableId: string | null;
  superviseurId: string | null;
  departmentId: string | null;
  /** Occurrence confiée à une équipe dont l'utilisateur est membre. */
  isTeamMember?: boolean;
};

/** Occurrence confiée à une équipe de l'utilisateur et pas encore prise en charge. */
export function unclaimedForUserWhere(userId: string): Prisma.ActivityInstanceWhereInput {
  return { responsableId: null, equipe: { members: { some: { userId } } } };
}

/**
 * Seul le responsable d'exécution renseigne, joint des preuves et soumet.
 * Une occurrence confiée à une équipe peut être prise en charge par
 * n'importe lequel de ses membres, qui en devient le responsable.
 */
export function canExecuteInstance(user: ActivityUser, instance: InstanceAccess): boolean {
  if (instance.responsableId === null) return !!instance.isTeamMember && instance.superviseurId !== user.id;
  return instance.responsableId === user.id;
}

/** Libellé de l'affectation : la personne, ou l'équipe tant que personne n'a pris en charge. */
export function assigneeLabel(instance: {
  responsable?: { name: string } | null;
  equipe?: { nom: string } | null;
}): string {
  if (instance.responsable) return instance.responsable.name;
  if (instance.equipe) return `Équipe ${instance.equipe.nom}`;
  return "—";
}

/**
 * Valider ou renvoyer en correction : le superviseur désigné, ou un
 * gestionnaire du département de l'activité — jamais le responsable lui-même
 * (on ne valide pas sa propre activité). Le paramétrage technique
 * (ACTIVITY_SETTINGS) ne donne pas ce droit.
 */
export function canDecideInstance(user: ActivityUser, instance: InstanceAccess): boolean {
  if (instance.responsableId === user.id) return false;
  return instance.superviseurId === user.id || canManageActivityDepartment(user, instance.departmentId);
}

/** Annuler une occurrence : gestionnaire du département. */
export function canCancelInstance(user: ActivityUser, instance: InstanceAccess): boolean {
  return canManageActivityDepartment(user, instance.departmentId);
}

/** Déclarer « non réalisée » : le responsable ou un gestionnaire du département. */
export function canDeclareNotRealized(user: ActivityUser, instance: InstanceAccess): boolean {
  return canExecuteInstance(user, instance) || canManageActivityDepartment(user, instance.departmentId);
}

/** Occurrences qu'un utilisateur peut contrôler (superviseur désigné ou périmètre géré), hors les siennes. */
export function decidableInstancesWhere(user: ActivityUser): Prisma.ActivityInstanceWhereInput {
  const or: Prisma.ActivityInstanceWhereInput[] = [{ superviseurId: user.id }];
  if (canManageAllActivities(user)) or.push({});
  else if (user.permissions.includes(PERMISSIONS.ACTIVITY_MANAGE) && user.departmentId) {
    or.push({ template: { departmentId: user.departmentId } });
  }
  // « Différent de moi » doit inclure les occurrences sans responsable : en
  // SQL, NOT (responsableId = x) écarte les valeurs NULL.
  return { AND: [{ OR: [{ responsableId: null }, { responsableId: { not: user.id } }] }, { OR: or }] };
}

/** Retard de validation : soumise depuis plus longtemps que le délai de contrôle. */
export function isValidationLate(
  instance: { statut: string; soumiseLe: Date | null },
  delaiValidationHeures: number,
  now: Date = new Date()
): boolean {
  return (
    instance.statut === "SOUMISE" &&
    !!instance.soumiseLe &&
    now.getTime() - instance.soumiseLe.getTime() > delaiValidationHeures * 3600 * 1000
  );
}

/** Exports PDF/Excel du tableau de bord et des rapports (Phase 4). */
export function canExportActivities(user: ActivityUser): boolean {
  return user.permissions.includes(PERMISSIONS.ACTIVITY_EXPORT);
}
