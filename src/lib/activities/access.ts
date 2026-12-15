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
  const or: Prisma.ActivityInstanceWhereInput[] = [{ responsableId: user.id }, { superviseurId: user.id }];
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
