import { PERMISSIONS } from "@/lib/permissions";
import { canDoActivity, canManageAllActivities, type ActivityUser } from "@/lib/activities/access";

// Validation à plusieurs niveaux (cahier des charges §5 « circuit de
// validation », §13 « niveau de validation »). Le circuit est défini sur le
// modèle et copié dans l'occurrence à son démarrage : le modifier ne change pas
// une activité déjà commencée.
//
// Règles :
// - chaque niveau, dans l'ordre, valide ou renvoie en correction ;
// - une validation transmet au niveau suivant ; l'activité n'est « Validée »
//   qu'après le dernier niveau ;
// - un renvoi en correction, à n'importe quel niveau, rend l'activité au
//   collaborateur ; la nouvelle soumission repart du niveau 1 ;
// - une même personne ne valide pas deux niveaux d'une même soumission, et le
//   responsable de l'activité ne la valide jamais.

export const NIVEAU_TYPES = ["SUPERVISEUR", "RESPONSABLE_DEPARTEMENT", "DIRECTION", "PERSONNE"] as const;
export type NiveauType = (typeof NIVEAU_TYPES)[number];
export type NiveauValidation = { type: NiveauType; userId?: string };

export const MAX_NIVEAUX = 3;
export const DEFAULT_CIRCUIT: NiveauValidation[] = [{ type: "SUPERVISEUR" }];

export const NIVEAU_TYPE_LABELS: Record<NiveauType, string> = {
  SUPERVISEUR: "Superviseur de l'activité",
  RESPONSABLE_DEPARTEMENT: "Responsable du département",
  DIRECTION: "Direction",
  PERSONNE: "Personne désignée",
};

/** Lecture tolérante du JSON stocké : un circuit invalide ou vide redevient le circuit par défaut. */
export function parseCircuit(value: unknown): NiveauValidation[] {
  if (!Array.isArray(value)) return DEFAULT_CIRCUIT;
  const levels = value
    .filter((l): l is { type: string; userId?: unknown } => !!l && typeof l === "object" && "type" in l)
    .filter((l) => (NIVEAU_TYPES as readonly string[]).includes(l.type))
    .map((l) =>
      l.type === "PERSONNE"
        ? { type: "PERSONNE" as const, userId: typeof l.userId === "string" ? l.userId : undefined }
        : { type: l.type as NiveauType }
    )
    .filter((l) => l.type !== "PERSONNE" || !!l.userId)
    .slice(0, MAX_NIVEAUX);
  return levels.length > 0 ? levels : DEFAULT_CIRCUIT;
}

export type LevelAccess = {
  responsableId: string | null;
  superviseurId: string | null;
  departmentId: string | null;
};

/** Qui peut décider à ce niveau, avant la règle « pas deux niveaux par la même personne ». */
function eligibleAtLevel(user: ActivityUser, level: NiveauValidation, instance: LevelAccess): boolean {
  switch (level.type) {
    case "SUPERVISEUR":
      // Comme avant les circuits : le superviseur désigné, ou un responsable du département.
      return instance.superviseurId === user.id || canDoActivity(user, "validate", instance.departmentId);
    case "RESPONSABLE_DEPARTEMENT":
      return canDoActivity(user, "validate", instance.departmentId);
    case "DIRECTION":
      return user.permissions.includes(PERMISSIONS.ACTIVITY_VALIDATE) && canManageAllActivities(user);
    case "PERSONNE":
      // Si la personne désignée est justement le responsable de l'activité,
      // un responsable du département décide à sa place.
      return level.userId === user.id || (level.userId === instance.responsableId && canDoActivity(user, "validate", instance.departmentId));
  }
}

/**
 * Peut-il décider au niveau en cours ? `priorDeciderIds` : personnes ayant
 * déjà validé un niveau précédent de la même soumission.
 */
export function canDecideAtLevel(
  user: ActivityUser,
  level: NiveauValidation,
  instance: LevelAccess,
  priorDeciderIds: readonly string[]
): boolean {
  if (instance.responsableId === user.id) return false;
  if (priorDeciderIds.includes(user.id)) return false;
  return eligibleAtLevel(user, level, instance);
}

/** Niveau en cours (1-based), borné au circuit. */
export function currentLevel(circuit: NiveauValidation[], niveauEnCours: number): NiveauValidation {
  return circuit[Math.min(Math.max(niveauEnCours, 1), circuit.length) - 1];
}

/** Après une validation au niveau `niveau` : dernier niveau atteint, ou niveau suivant. */
export function afterValidation(circuit: NiveauValidation[], niveau: number): { final: true } | { final: false; next: number } {
  return niveau >= circuit.length ? { final: true } : { final: false, next: niveau + 1 };
}

/** Personne explicitement attendue à un niveau (pour la file « À contrôler »). */
export function expectedValidatorId(level: NiveauValidation): string | null {
  return level.type === "PERSONNE" ? (level.userId ?? null) : null;
}

/** « Superviseur de l'activité », « Personne désignée : Awa K. »… */
export function levelLabel(level: NiveauValidation, userNames: ReadonlyMap<string, string> = new Map()): string {
  if (level.type === "PERSONNE" && level.userId) return userNames.get(level.userId) ?? NIVEAU_TYPE_LABELS.PERSONNE;
  return NIVEAU_TYPE_LABELS[level.type];
}

// ---------- Délégation d'auto-validation ----------
//
// « Il ne peut valider ses propres activités, sauf délégation expressément
// autorisée » (cahier des charges §16, scénario 15). Une délégation couvre un
// modèle précis ou tout un département, sur une période bornée ; elle permet au
// bénéficiaire de VALIDER (jamais de renvoyer en correction) sa propre activité
// au PREMIER niveau du circuit. Les niveaux suivants restent à d'autres.

export type DelegationScope = {
  beneficiaireId: string;
  templateId: string | null;
  departmentId: string | null;
  debut: Date;
  fin: Date;
  revoqueeLe: Date | null;
};

/** La délégation couvre-t-elle cette activité, à cet instant ? */
export function delegationCovers(
  d: DelegationScope,
  instance: { responsableId: string | null; templateId: string; departmentId: string | null },
  now: Date
): boolean {
  if (d.revoqueeLe || d.beneficiaireId !== instance.responsableId) return false;
  if (now < d.debut || now > d.fin) return false;
  if (d.templateId) return d.templateId === instance.templateId;
  return !!d.departmentId && d.departmentId === instance.departmentId;
}

/** Auto-validation : son activité, au premier niveau, avec une délégation qui la couvre. */
export function canSelfValidate(user: ActivityUser, niveau: number, instance: { responsableId: string | null }, covered: boolean): boolean {
  return covered && niveau === 1 && instance.responsableId === user.id;
}

/**
 * Accorder une délégation sur ce périmètre : il faut soi-même pouvoir y
 * valider (responsable du département, ou Direction pour tout périmètre).
 */
export function canGrantDelegation(user: ActivityUser, scopeDepartmentId: string | null): boolean {
  return canDoActivity(user, "validate", scopeDepartmentId);
}
