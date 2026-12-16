import { PERMISSIONS } from "@/lib/permissions";
import type { Prisma } from "@/generated/prisma/client";

// Droits du module Activités récurrentes (cahier des charges §12), par ACTION
// et par PÉRIMÈTRE :
// - périmètre : ACTIVITY_MANAGE_ALL (tous les départements, y compris les
//   activités sans département) ou ACTIVITY_MANAGE (son propre département) ;
// - actions : ACTIVITY_CREATE, _UPDATE, _SCHEDULE, _ASSIGN, _VALIDATE, _CANCEL
//   (une action n'est permise que dans son périmètre), ACTIVITY_EXPORT ;
// - consultation : ACTIVITY_READ (tout lire), ACTIVITY_AUDIT (tout lire et
//   signaler des anomalies, sans rien modifier) ;
// - sans permission : ses propres occurrences (« Mes activités ») ;
// - le superviseur désigné d'une activité peut toujours la contrôler ;
// - ACTIVITY_SETTINGS (paramétrage technique) ne donne aucun droit métier.

export type ActivityUser = { id: string; permissions: string[]; departmentId: string | null };

export type ActivityAction = "create" | "update" | "schedule" | "assign" | "validate" | "cancel";

const ACTION_PERMISSION: Record<ActivityAction, string> = {
  create: PERMISSIONS.ACTIVITY_CREATE,
  update: PERMISSIONS.ACTIVITY_UPDATE,
  schedule: PERMISSIONS.ACTIVITY_SCHEDULE,
  assign: PERMISSIONS.ACTIVITY_ASSIGN,
  validate: PERMISSIONS.ACTIVITY_VALIDATE,
  cancel: PERMISSIONS.ACTIVITY_CANCEL,
};

export const ACTION_LABELS: Record<ActivityAction, string> = {
  create: "créer",
  update: "modifier",
  schedule: "programmer",
  assign: "affecter",
  validate: "valider",
  cancel: "annuler",
};

export function canManageAllActivities(user: ActivityUser): boolean {
  return user.permissions.includes(PERMISSIONS.ACTIVITY_MANAGE_ALL);
}

/** A un périmètre d'action (tous les départements, ou le sien). */
export function canManageSomeActivities(user: ActivityUser): boolean {
  return canManageAllActivities(user) || (user.permissions.includes(PERMISSIONS.ACTIVITY_MANAGE) && !!user.departmentId);
}

/** Ce département est-il dans le périmètre de l'utilisateur ? */
export function canManageActivityDepartment(user: ActivityUser, departmentId: string | null): boolean {
  if (canManageAllActivities(user)) return true;
  return (
    user.permissions.includes(PERMISSIONS.ACTIVITY_MANAGE) &&
    !!departmentId &&
    departmentId === user.departmentId
  );
}

/** Action permise sur une activité de ce département (droit d'action ET périmètre). */
export function canDoActivity(user: ActivityUser, action: ActivityAction, departmentId: string | null): boolean {
  return user.permissions.includes(ACTION_PERMISSION[action]) && canManageActivityDepartment(user, departmentId);
}

/** Action permise dans au moins un périmètre (pour afficher un bouton). */
export function canDoActivitySomewhere(user: ActivityUser, action: ActivityAction): boolean {
  return user.permissions.includes(ACTION_PERMISSION[action]) && canManageSomeActivities(user);
}

/** Message d'erreur explicite quand l'action est refusée. */
export function activityDeniedMessage(user: ActivityUser, action: ActivityAction, departmentId: string | null): string {
  if (!user.permissions.includes(ACTION_PERMISSION[action])) {
    return `Vous n'avez pas le droit de ${ACTION_LABELS[action]} des activités.`;
  }
  return departmentId
    ? `Vous ne pouvez ${ACTION_LABELS[action]} que les activités de votre département.`
    : `Seuls les gestionnaires de tous les départements peuvent ${ACTION_LABELS[action]} une activité sans département.`;
}

export function assertCanDoActivity(user: ActivityUser, action: ActivityAction, departmentId: string | null) {
  if (!canDoActivity(user, action, departmentId)) throw new Error(activityDeniedMessage(user, action, departmentId));
}

export function canAuditActivities(user: ActivityUser): boolean {
  return user.permissions.includes(PERMISSIONS.ACTIVITY_AUDIT);
}

export function canReadAllActivities(user: ActivityUser): boolean {
  return (
    user.permissions.includes(PERMISSIONS.ACTIVITY_READ) || canAuditActivities(user) || canManageSomeActivities(user)
  );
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
  if (user.permissions.includes(PERMISSIONS.ACTIVITY_READ) || canAuditActivities(user) || canManageAllActivities(user)) {
    return {};
  }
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

/** « Équipe X », sans doublon si le nom commence déjà par « Équipe ». */
export function teamLabel(nom: string): string {
  return /^équipe\b/i.test(nom.trim()) ? nom : `Équipe ${nom}`;
}

/** Libellé de l'affectation : la personne, ou l'équipe tant que personne n'a pris en charge. */
export function assigneeLabel(instance: {
  responsable?: { name: string } | null;
  equipe?: { nom: string } | null;
}): string {
  if (instance.responsable) return instance.responsable.name;
  if (instance.equipe) return teamLabel(instance.equipe.nom);
  return "—";
}

// Valider ou renvoyer en correction : voir canDecideAtLevel
// (src/lib/activities/validation-circuit.ts), qui applique le niveau en cours
// du circuit de validation.

/** Annuler une occurrence : droit « annuler » dans le périmètre. */
export function canCancelInstance(user: ActivityUser, instance: InstanceAccess): boolean {
  return canDoActivity(user, "cancel", instance.departmentId);
}

/** Déclarer « non réalisée » : le responsable, ou le droit « annuler » dans le périmètre. */
export function canDeclareNotRealized(user: ActivityUser, instance: InstanceAccess): boolean {
  return canExecuteInstance(user, instance) || canCancelInstance(user, instance);
}

/** Réaffecter une occurrence (personne, équipe, superviseur) : droit « affecter ». */
export function canReassignInstance(user: ActivityUser, instance: InstanceAccess): boolean {
  return canDoActivity(user, "assign", instance.departmentId);
}

/** Signaler une anomalie : contrôleur/auditeur, ou toute personne qui consulte toutes les activités. */
export function canReportAnomaly(user: ActivityUser): boolean {
  return canReadAllActivities(user);
}

/** Traiter une anomalie ou examiner un motif : mêmes personnes que le contrôle. */
export function canReviewInstance(user: ActivityUser, instance: InstanceAccess): boolean {
  return instance.superviseurId === user.id || canDoActivity(user, "validate", instance.departmentId);
}

/**
 * Occurrences qu'un utilisateur peut avoir à contrôler (superviseur désigné,
 * personne désignée à un niveau du circuit, ou périmètre géré), hors les
 * siennes. Large : le niveau en cours est vérifié ensuite avec canDecideAtLevel.
 */
export function decidableInstancesWhere(user: ActivityUser): Prisma.ActivityInstanceWhereInput {
  // « Différent de moi » doit inclure les occurrences sans responsable : en
  // SQL, NOT (responsableId = x) écarte les valeurs NULL.
  const notMine: Prisma.ActivityInstanceWhereInput = { OR: [{ responsableId: null }, { responsableId: { not: user.id } }] };
  const canValidate = user.permissions.includes(PERMISSIONS.ACTIVITY_VALIDATE);
  // Tous les départements : aucune autre restriction. Ne jamais écrire
  // OR: [..., {}] pour « tout » : Prisma 7 le traduit en « rien ».
  if (canValidate && canManageAllActivities(user)) return notMine;
  const or: Prisma.ActivityInstanceWhereInput[] = [{ superviseurId: user.id }, { validateurAttenduId: user.id }];
  if (canValidate && user.permissions.includes(PERMISSIONS.ACTIVITY_MANAGE) && user.departmentId) {
    or.push({ template: { departmentId: user.departmentId } });
  }
  return { AND: [notMine, { OR: or }] };
}

/**
 * Retard de validation : en attente au niveau en cours depuis plus longtemps
 * que le délai de contrôle (chaque niveau dispose du même délai).
 */
export function isValidationLate(
  instance: { statut: string; soumiseLe: Date | null; niveauDepuis?: Date | null },
  delaiValidationHeures: number,
  now: Date = new Date()
): boolean {
  const since = instance.niveauDepuis ?? instance.soumiseLe;
  return instance.statut === "SOUMISE" && !!since && now.getTime() - since.getTime() > delaiValidationHeures * 3600 * 1000;
}

/** Exports PDF/Excel du tableau de bord et des rapports (Phase 4). */
export function canExportActivities(user: ActivityUser): boolean {
  return user.permissions.includes(PERMISSIONS.ACTIVITY_EXPORT);
}
