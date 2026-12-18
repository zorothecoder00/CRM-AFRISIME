import { prisma } from "@/lib/prisma";
import { createNotification } from "@/lib/notify";
import { PERMISSIONS } from "@/lib/permissions";
import { assigneeLabel, teamLabel } from "@/lib/activities/access";
import type { NotificationChannel, NotificationType } from "@/generated/prisma/enums";
import { getActivitySettings } from "@/lib/activities/engine";
import { civilKey, formatLomeDate, formatLomeDateTime, formatLomeTime, lomeInstant, addCivilDays, todayCivil } from "@/lib/activities/time";
import { currentLevel, parseCircuit, type NiveauValidation } from "@/lib/activities/validation-circuit";

// Notifications du module Activités récurrentes (Phase 3, tableau §9).
// Toutes passent par createNotification : idempotentes grâce à la contrainte
// unique (destinataire, type, entité) — relancer un traitement ne renvoie
// jamais deux fois la même alerte. Les canaux suivent les préférences de
// chaque utilisateur (/parametres/notifications) : centre de notifications
// et notification push aujourd'hui, e-mail dès qu'un fournisseur sera configuré.
//
// Une erreur d'envoi n'interrompt jamais l'action métier qui l'a déclenchée.

const OPEN_STATUSES = ["PLANIFIEE", "EN_COURS", "A_CORRIGER"] as const;
// Les synthèses ne font pas sonner les téléphones.
const DIGEST_CHANNELS: NotificationChannel[] = ["INTERNE", "EMAIL"];
// Fenêtre de rattrapage : un premier passage ne réveille pas des retards anciens.
const RETARD_LOOKBACK_DAYS = 7;
const ESCALADE_LOOKBACK_DAYS = 30;

const occurrenceLink = (id: string) => `/activites/occurrences/${id}`;

async function send(params: {
  userIds: Iterable<string>;
  type: NotificationType;
  titre: string;
  lien: string;
  entityType: string;
  entityId: string;
  channels?: NotificationChannel[];
}): Promise<number> {
  let sent = 0;
  for (const userId of new Set(params.userIds)) {
    try {
      await createNotification({
        userId,
        type: params.type,
        titre: params.titre,
        lien: params.lien,
        entityType: params.entityType,
        entityId: params.entityId,
        channels: params.channels,
      });
      sent += 1;
    } catch (error) {
      console.error("[activites] notification non envoyée", params.type, userId, error);
    }
  }
  return sent;
}

/** Utilisateurs actifs dont le rôle accorde cette permission (optionnellement dans un département). */
async function usersWithPermission(key: string, departmentId?: string | null): Promise<string[]> {
  const users = await prisma.user.findMany({
    where: {
      isActive: true,
      ...(departmentId ? { departmentId } : {}),
      role: { permissions: { some: { permission: { key } } } },
    },
    select: { id: true },
  });
  return users.map((u) => u.id);
}

/** Responsables du département (gestion des activités dans ce département). */
async function departmentManagers(departmentId: string | null): Promise<string[]> {
  if (!departmentId) return [];
  return usersWithPermission(PERMISSIONS.ACTIVITY_MANAGE, departmentId);
}

/** Direction : gestion des activités de tous les départements. */
async function direction(): Promise<string[]> {
  return usersWithPermission(PERMISSIONS.ACTIVITY_MANAGE_ALL);
}

/** Contrôleurs d'une occurrence : le superviseur, sinon les responsables du département. */
/**
 * Destinataires « exécution » d'une occurrence : son responsable, ou tous les
 * membres de l'équipe à qui elle est confiée tant que personne ne l'a prise
 * en charge.
 */
async function assignees(instance: {
  responsableId: string | null;
  equipeId: string | null;
  superviseurId?: string | null;
}): Promise<string[]> {
  if (instance.responsableId) return [instance.responsableId];
  if (!instance.equipeId) return [];
  const members = await prisma.teamMember.findMany({
    where: { teamId: instance.equipeId, user: { isActive: true } },
    select: { userId: true },
  });
  // Le superviseur, même membre de l'équipe, ne prend jamais en charge.
  return members.map((m) => m.userId).filter((id) => id !== instance.superviseurId);
}

async function controllers(instance: { superviseurId: string | null; responsableId: string | null; departmentId: string | null }) {
  const ids = instance.superviseurId ? [instance.superviseurId] : await departmentManagers(instance.departmentId);
  return ids.filter((id) => id !== instance.responsableId);
}

/** Responsables (périmètre + droit de valider) du département, sinon la Direction. */
async function departmentValidators(departmentId: string | null): Promise<string[]> {
  const validators = new Set(await usersWithPermission(PERMISSIONS.ACTIVITY_VALIDATE));
  const managers = (await departmentManagers(departmentId)).filter((id) => validators.has(id));
  return managers.length > 0 ? managers : (await direction()).filter((id) => validators.has(id));
}

/**
 * Personnes à prévenir pour un niveau du circuit de validation, hors le
 * responsable de l'activité et les personnes ayant déjà validé un niveau.
 */
async function levelValidators(
  level: NiveauValidation,
  instance: { superviseurId: string | null; responsableId: string | null; departmentId: string | null },
  excludeIds: readonly string[] = []
): Promise<string[]> {
  let ids: string[];
  switch (level.type) {
    case "SUPERVISEUR":
      ids = await controllers(instance);
      break;
    case "RESPONSABLE_DEPARTEMENT":
      ids = await departmentValidators(instance.departmentId);
      break;
    case "DIRECTION": {
      const validators = new Set(await usersWithPermission(PERMISSIONS.ACTIVITY_VALIDATE));
      ids = (await direction()).filter((id) => validators.has(id));
      break;
    }
    case "PERSONNE":
      ids = level.userId && level.userId !== instance.responsableId ? [level.userId] : await departmentValidators(instance.departmentId);
      break;
  }
  return ids.filter((id) => id !== instance.responsableId && !excludeIds.includes(id));
}

async function safely<T>(label: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (error) {
    console.error(`[activites] ${label}`, error);
    return null;
  }
}

// ---------- Événements immédiats ----------

/** Nouvelle activité attribuée : à la création, modification ou activation d'une programmation. */
export function notifyScheduleAssigned(scheduleId: string) {
  return safely("attribution", async () => {
    const s = await prisma.activitySchedule.findUnique({
      where: { id: scheduleId },
      select: {
        id: true,
        version: true,
        actif: true,
        responsableId: true,
        equipeId: true,
        superviseurId: true,
        equipe: { select: { nom: true } },
        template: { select: { id: true, intitule: true, statut: true } },
      },
    });
    // Rien à annoncer tant que le modèle ne génère pas d'occurrences.
    if (!s || !s.actif || s.template.statut !== "ACTIF") return 0;
    return send({
      userIds: await assignees(s),
      type: "ACTIVITE_ATTRIBUEE",
      titre: s.equipe
        ? `Activité récurrente confiée à : ${teamLabel(s.equipe.nom)} — ${s.template.intitule}`
        : `Activité récurrente attribuée : ${s.template.intitule}`,
      lien: "/activites/mes-activites?statut=a-venir",
      entityType: "ActivitySchedule",
      // Une nouvelle version (modification) peut justifier une nouvelle annonce.
      entityId: `${s.id}:v${s.version}`,
    });
  });
}

/**
 * Activité ponctuelle, occurrence exceptionnelle ou réaffectation : prévient
 * la personne ou l'équipe désormais en charge. `key` distingue une
 * réaffectation d'une attribution initiale (sinon l'alerte serait dédupliquée).
 */
export function notifyInstanceAssigned(instanceId: string, key?: string) {
  return safely("attribution ponctuelle", async () => {
    const i = await prisma.activityInstance.findUnique({
      where: { id: instanceId },
      select: {
        id: true,
        responsableId: true,
        equipeId: true,
        superviseurId: true,
        equipe: { select: { nom: true } },
        echeanceLe: true,
        template: { select: { intitule: true } },
      },
    });
    if (!i) return 0;
    return send({
      userIds: await assignees(i),
      type: "ACTIVITE_ATTRIBUEE",
      titre: `${key ? "Activité réaffectée" : "Activité ponctuelle"}${i.equipe && !i.responsableId ? ` (${teamLabel(i.equipe.nom)})` : ""} : ${i.template.intitule} — échéance le ${formatLomeDateTime(i.echeanceLe)}`,
      lien: occurrenceLink(i.id),
      entityType: key ? "ActivityReassignment" : "ActivityInstance",
      entityId: key ? `${i.id}:${key}` : i.id,
    });
  });
}

export function notifySubmitted(instanceId: string, submissionId: string) {
  return safely("soumission", async () => {
    const i = await prisma.activityInstance.findUniqueOrThrow({
      where: { id: instanceId },
      select: {
        responsableId: true,
        superviseurId: true,
        niveauxValidation: true,
        responsable: { select: { name: true } },
        template: { select: { intitule: true, departmentId: true } },
      },
    });
    const circuit = parseCircuit(i.niveauxValidation);
    return send({
      userIds: await levelValidators(currentLevel(circuit, 1), { ...i, departmentId: i.template.departmentId }),
      type: "ACTIVITE_SOUMISE",
      titre: `À contrôler : ${i.template.intitule} (soumise par ${assigneeLabel(i)})`,
      lien: occurrenceLink(instanceId),
      entityType: "ActivitySubmission",
      entityId: submissionId,
    });
  });
}

/** Niveau validé, transmis au suivant : prévenir les validateurs de ce niveau. */
export function notifyLevelReached(params: { instanceId: string; submissionId: string; niveau: number; excludeIds: string[] }) {
  return safely("niveau de validation", async () => {
    const i = await prisma.activityInstance.findUniqueOrThrow({
      where: { id: params.instanceId },
      select: {
        responsableId: true,
        superviseurId: true,
        niveauxValidation: true,
        responsable: { select: { name: true } },
        template: { select: { intitule: true, departmentId: true } },
      },
    });
    const circuit = parseCircuit(i.niveauxValidation);
    return send({
      userIds: await levelValidators(currentLevel(circuit, params.niveau), { ...i, departmentId: i.template.departmentId }, params.excludeIds),
      type: "ACTIVITE_SOUMISE",
      titre: `À valider (niveau ${params.niveau}/${circuit.length}) : ${i.template.intitule} (${assigneeLabel(i)})`,
      lien: occurrenceLink(params.instanceId),
      entityType: "ActivitySubmission",
      entityId: `${params.submissionId}:n${params.niveau}`,
    });
  });
}

export function notifyDecision(params: {
  instanceId: string;
  submissionId: string;
  decision: "VALIDEE" | "A_CORRIGER";
  commentaire?: string;
  decideurId: string;
}) {
  return safely("décision", async () => {
    const i = await prisma.activityInstance.findUniqueOrThrow({
      where: { id: params.instanceId },
      select: { responsableId: true, equipeId: true, template: { select: { intitule: true, departmentId: true } } },
    });
    if (params.decision === "A_CORRIGER") {
      const extrait = params.commentaire ? ` — « ${params.commentaire.slice(0, 120)}${params.commentaire.length > 120 ? "…" : ""} »` : "";
      return send({
        userIds: await assignees(i),
        type: "ACTIVITE_A_CORRIGER",
        titre: `À corriger : ${i.template.intitule}${extrait}`,
        lien: occurrenceLink(params.instanceId),
        entityType: "ActivitySubmission",
        entityId: params.submissionId,
      });
    }
    const managers = (await departmentManagers(i.template.departmentId)).filter((id) => id !== params.decideurId);
    return send({
      // Pas la personne qui vient de valider (cas d'une auto-validation).
      userIds: [...(await assignees(i)), ...managers].filter((id) => id !== params.decideurId),
      type: "ACTIVITE_VALIDEE",
      titre: `Validée : ${i.template.intitule}`,
      lien: occurrenceLink(params.instanceId),
      entityType: "ActivityInstance",
      entityId: params.instanceId,
    });
  });
}

// ---------- Rappels, retards et escalades (traitement planifié) ----------

export type ReminderResult = {
  rappels: number;
  echeancesProches: number;
  retards: number;
  retardsValidation: number;
  escalades: number;
};

/**
 * Rappels et alertes dont le moment est arrivé. Idempotent et rattrapant :
 * peut être appelé à n'importe quelle fréquence (une fois par jour suffit
 * pour les retards et escalades ; l'alerte « échéance proche » n'est
 * ponctuelle que si le traitement passe au moins toutes les heures).
 */
export async function runActivityReminders(now: Date = new Date()): Promise<ReminderResult> {
  const settings = await getActivitySettings();
  const result: ReminderResult = { rappels: 0, echeancesProches: 0, retards: 0, retardsValidation: 0, escalades: 0 };
  const procheMs = settings.rappelProcheMinutes * 60 * 1000;
  const select = {
    id: true,
    echeanceLe: true,
    responsableId: true,
    equipeId: true,
    superviseurId: true,
    soumiseLe: true,
    responsable: { select: { name: true } },
    equipe: { select: { nom: true } },
    template: { select: { intitule: true, departmentId: true } },
  } as const;

  // Rappel avant échéance (hors fenêtre « échéance proche », qui a son propre message).
  const toRemind = await prisma.activityInstance.findMany({
    where: {
      statut: { in: [...OPEN_STATUSES] },
      echeanceLe: { gt: new Date(now.getTime() + procheMs), lte: new Date(now.getTime() + settings.rappelAvantHeures * 3600 * 1000) },
    },
    select,
  });
  for (const i of toRemind) {
    result.rappels += await send({
      userIds: await assignees(i),
      type: "ACTIVITE_RAPPEL",
      titre: `Rappel : ${i.template.intitule} — échéance le ${formatLomeDateTime(i.echeanceLe)}`,
      lien: occurrenceLink(i.id),
      entityType: "ActivityInstance",
      entityId: i.id,
    });
  }

  const soon = await prisma.activityInstance.findMany({
    where: { statut: { in: [...OPEN_STATUSES] }, echeanceLe: { gt: now, lte: new Date(now.getTime() + procheMs) } },
    select,
  });
  for (const i of soon) {
    result.echeancesProches += await send({
      userIds: await assignees(i),
      type: "ACTIVITE_ECHEANCE_PROCHE",
      titre: `Échéance proche : ${i.template.intitule} à ${formatLomeTime(i.echeanceLe)}`,
      lien: occurrenceLink(i.id),
      entityType: "ActivityInstance",
      entityId: i.id,
    });
  }

  // En retard : collaborateur et superviseur, dès le dépassement.
  const late = await prisma.activityInstance.findMany({
    where: {
      statut: { in: [...OPEN_STATUSES] },
      echeanceLe: { lt: now, gte: new Date(now.getTime() - RETARD_LOOKBACK_DAYS * 24 * 3600 * 1000) },
    },
    select,
  });
  for (const i of late) {
    result.retards += await send({
      userIds: [...(await assignees(i)), ...(i.superviseurId ? [i.superviseurId] : [])],
      type: "ACTIVITE_RETARD",
      titre: `En retard : ${i.template.intitule} (${assigneeLabel(i)}, échéance ${formatLomeDateTime(i.echeanceLe)})`,
      lien: occurrenceLink(i.id),
      entityType: "ActivityInstance",
      entityId: i.id,
    });
  }

  // Retard de validation : rappel aux validateurs du niveau en cours, compté
  // depuis l'arrivée à ce niveau ; suivi séparément du retard d'exécution.
  const validationLimit = new Date(now.getTime() - settings.delaiValidationHeures * 3600 * 1000);
  const waiting = await prisma.activityInstance.findMany({
    where: {
      statut: "SOUMISE",
      OR: [{ niveauDepuis: { lt: validationLimit } }, { niveauDepuis: null, soumiseLe: { lt: validationLimit } }],
    },
    select: {
      ...select,
      niveauxValidation: true,
      niveauEnCours: true,
      submissions: { orderBy: { version: "desc" }, take: 1, select: { id: true, decisions: { select: { decideurId: true } } } },
    },
  });
  for (const i of waiting) {
    const circuit = parseCircuit(i.niveauxValidation);
    const last = i.submissions[0];
    const niveauLabel = circuit.length > 1 ? ` (niveau ${i.niveauEnCours}/${circuit.length})` : "";
    result.retardsValidation += await send({
      userIds: await levelValidators(
        currentLevel(circuit, i.niveauEnCours),
        { ...i, departmentId: i.template.departmentId },
        last?.decisions.map((d) => d.decideurId) ?? []
      ),
      type: "ACTIVITE_RETARD",
      titre: `Validation en attente depuis plus de ${settings.delaiValidationHeures} h${niveauLabel} : ${i.template.intitule}`,
      lien: occurrenceLink(i.id),
      entityType: "ActivityValidation",
      // Un rappel par soumission et par niveau.
      entityId: last ? `${i.id}:${last.id}:n${i.niveauEnCours}` : i.id,
    });
  }

  // Retards persistants : escalade au responsable de département et à la Direction.
  const persistent = await prisma.activityInstance.findMany({
    where: {
      statut: { in: [...OPEN_STATUSES] },
      echeanceLe: {
        lt: new Date(now.getTime() - settings.escaladeApresHeures * 3600 * 1000),
        gte: new Date(now.getTime() - ESCALADE_LOOKBACK_DAYS * 24 * 3600 * 1000),
      },
    },
    select,
  });
  if (persistent.length > 0) {
    const directionIds = await direction();
    for (const i of persistent) {
      const recipients = [...(await departmentManagers(i.template.departmentId)), ...directionIds].filter(
        (id) => id !== i.responsableId
      );
      result.escalades += await send({
        userIds: recipients,
        type: "ACTIVITE_ESCALADE",
        titre: `Retard persistant : ${i.template.intitule} (${assigneeLabel(i)}), échéance dépassée depuis le ${formatLomeDateTime(i.echeanceLe)}`,
        lien: occurrenceLink(i.id),
        entityType: "ActivityInstance",
        entityId: i.id,
      });
    }
  }

  return result;
}

// ---------- Synthèses ----------

function countBy<T extends string>(rows: { key: T | null; count: number }[]) {
  const map = new Map<string, number>();
  for (const r of rows) if (r.key) map.set(r.key, (map.get(r.key) ?? 0) + r.count);
  return map;
}

/** Synthèse quotidienne par utilisateur : à faire aujourd'hui, en retard, à contrôler. */
export async function runDailyActivityDigest(now: Date = new Date()): Promise<number> {
  const settings = await getActivitySettings();
  if (!settings.synthesesActives) return 0;
  const today = todayCivil(now);
  const endOfDay = lomeInstant(addCivilDays(today, 1), "00:00");

  const [todo, late, toControl] = await Promise.all([
    prisma.activityInstance.groupBy({
      by: ["responsableId"],
      where: { statut: { in: [...OPEN_STATUSES] }, debutLe: { lt: endOfDay }, echeanceLe: { gte: now } },
      _count: { _all: true },
    }),
    prisma.activityInstance.groupBy({
      by: ["responsableId"],
      where: { statut: { in: [...OPEN_STATUSES] }, echeanceLe: { lt: now } },
      _count: { _all: true },
    }),
    // À contrôler : le superviseur au premier niveau, la personne désignée
    // aux niveaux nominatifs (les autres niveaux ont leurs propres rappels).
    prisma.activityInstance.groupBy({
      by: ["superviseurId"],
      where: { statut: "SOUMISE", niveauEnCours: 1, validateurAttenduId: null, superviseurId: { not: null } },
      _count: { _all: true },
    }),
  ]);
  const toControlByPerson = await prisma.activityInstance.groupBy({
    by: ["validateurAttenduId"],
    where: { statut: "SOUMISE", validateurAttenduId: { not: null } },
    _count: { _all: true },
  });
  const todoBy = countBy(todo.map((r) => ({ key: r.responsableId, count: r._count._all })));
  // Occurrences d'équipe pas encore prises en charge : comptées « à faire »
  // pour chaque membre de l'équipe.
  const unclaimed = await prisma.activityInstance.groupBy({
    by: ["equipeId"],
    where: { responsableId: null, equipeId: { not: null }, statut: { in: [...OPEN_STATUSES] }, debutLe: { lt: endOfDay }, echeanceLe: { gte: now } },
    _count: { _all: true },
  });
  for (const g of unclaimed) {
    const members = await prisma.teamMember.findMany({ where: { teamId: g.equipeId!, user: { isActive: true } }, select: { userId: true } });
    for (const m of members) todoBy.set(m.userId, (todoBy.get(m.userId) ?? 0) + g._count._all);
  }
  const lateBy = countBy(late.map((r) => ({ key: r.responsableId, count: r._count._all })));
  const controlBy = countBy(toControl.map((r) => ({ key: r.superviseurId, count: r._count._all })));
  for (const r of toControlByPerson) {
    if (r.validateurAttenduId) controlBy.set(r.validateurAttenduId, (controlBy.get(r.validateurAttenduId) ?? 0) + r._count._all);
  }

  let sent = 0;
  for (const userId of new Set([...todoBy.keys(), ...lateBy.keys(), ...controlBy.keys()])) {
    const parts = [
      todoBy.get(userId) ? `${todoBy.get(userId)} à faire` : null,
      lateBy.get(userId) ? `${lateBy.get(userId)} en retard` : null,
      controlBy.get(userId) ? `${controlBy.get(userId)} à contrôler` : null,
    ].filter(Boolean);
    sent += await send({
      userIds: [userId],
      type: "ACTIVITE_SYNTHESE",
      titre: `Vos activités du jour : ${parts.join(", ")}`,
      lien: lateBy.get(userId) ? "/activites/mes-activites?statut=en-retard" : controlBy.get(userId) && !todoBy.get(userId) ? "/activites/validation" : "/activites/mes-activites",
      entityType: "ActivitySyntheseQuotidienne",
      entityId: civilKey(today),
      channels: DIGEST_CHANNELS,
    });
  }
  return sent;
}

/**
 * Synthèse hebdomadaire (7 derniers jours) : bilan personnel de chaque
 * responsable, et bilan de département pour ses responsables.
 */
export async function runWeeklyActivityDigest(weekKey: string, now: Date = new Date()): Promise<number> {
  const settings = await getActivitySettings();
  if (!settings.synthesesActives) return 0;
  const since = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
  const due = await prisma.activityInstance.findMany({
    where: { echeanceLe: { gte: since, lt: now }, statut: { not: "ANNULEE" } },
    select: { responsableId: true, statut: true, template: { select: { departmentId: true } } },
  });
  if (due.length === 0) return 0;

  type Tally = { total: number; validees: number; retards: number; nonRealisees: number };
  const empty = (): Tally => ({ total: 0, validees: 0, retards: 0, nonRealisees: 0 });
  const add = (t: Tally, statut: string) => {
    t.total += 1;
    if (statut === "VALIDEE") t.validees += 1;
    else if (statut === "NON_REALISEE") t.nonRealisees += 1;
    else if ((OPEN_STATUSES as readonly string[]).includes(statut)) t.retards += 1;
  };
  const byUser = new Map<string, Tally>();
  const byDept = new Map<string, Tally>();
  for (const d of due) {
    // Bilan personnel : seulement les occurrences prises en charge.
    if (d.responsableId) add(byUser.get(d.responsableId) ?? byUser.set(d.responsableId, empty()).get(d.responsableId)!, d.statut);
    const dept = d.template.departmentId;
    if (dept) add(byDept.get(dept) ?? byDept.set(dept, empty()).get(dept)!, d.statut);
  }
  const describe = (t: Tally) =>
    `${t.validees}/${t.total} validées${t.retards ? `, ${t.retards} en retard` : ""}${t.nonRealisees ? `, ${t.nonRealisees} non réalisée(s)` : ""}`;

  let sent = 0;
  for (const [userId, t] of byUser) {
    sent += await send({
      userIds: [userId],
      type: "ACTIVITE_SYNTHESE",
      titre: `Votre semaine d'activités : ${describe(t)}`,
      lien: "/activites/mes-activites?statut=historique",
      entityType: "ActivitySyntheseHebdo",
      entityId: weekKey,
      channels: DIGEST_CHANNELS,
    });
  }
  const departments = await prisma.department.findMany({ where: { id: { in: [...byDept.keys()] } }, select: { id: true, name: true } });
  for (const dept of departments) {
    const t = byDept.get(dept.id)!;
    sent += await send({
      userIds: await departmentManagers(dept.id),
      type: "ACTIVITE_SYNTHESE",
      titre: `Semaine du département ${dept.name} : ${describe(t)}`,
      lien: `/activites/calendrier?departement=${dept.id}`,
      entityType: "ActivitySyntheseHebdoDepartement",
      entityId: `${weekKey}:${dept.id}`,
      channels: DIGEST_CHANNELS,
    });
  }
  return sent;
}

// ---------- Contrôle : motifs de non-réalisation, anomalies ----------

/** Motif de non-réalisation à examiner : au superviseur (sinon responsables du département). */
export function notifyMotifDeclared(instanceId: string) {
  return safely("motif déclaré", async () => {
    const i = await prisma.activityInstance.findUniqueOrThrow({
      where: { id: instanceId },
      select: {
        responsableId: true,
        superviseurId: true,
        responsable: { select: { name: true } },
        equipe: { select: { nom: true } },
        template: { select: { intitule: true, departmentId: true } },
      },
    });
    return send({
      userIds: await controllers({ ...i, departmentId: i.template.departmentId }),
      type: "ACTIVITE_NON_REALISEE",
      titre: `Motif de non-réalisation à examiner : ${i.template.intitule} (${assigneeLabel(i)})`,
      lien: occurrenceLink(instanceId),
      entityType: "ActivityMotif",
      entityId: instanceId,
    });
  });
}

export function notifyMotifDecision(instanceId: string, decision: "ACCEPTE" | "REFUSE" | "ROUVRIR", key: string) {
  return safely("décision sur motif", async () => {
    const i = await prisma.activityInstance.findUniqueOrThrow({
      where: { id: instanceId },
      select: { responsableId: true, equipeId: true, template: { select: { intitule: true } } },
    });
    const verdict = decision === "ACCEPTE" ? "motif accepté" : decision === "REFUSE" ? "motif refusé" : "activité rouverte, à réaliser";
    return send({
      userIds: await assignees(i),
      type: "ACTIVITE_NON_REALISEE",
      titre: `${i.template.intitule} : ${verdict}`,
      lien: occurrenceLink(instanceId),
      entityType: "ActivityMotifDecision",
      entityId: `${instanceId}:${key}`,
    });
  });
}

/** Anomalie signalée : aux contrôleurs de l'occurrence et à son responsable. */
export function notifyAnomalyReported(anomalyId: string) {
  return safely("anomalie signalée", async () => {
    const a = await prisma.activityAnomaly.findUniqueOrThrow({
      where: { id: anomalyId },
      select: {
        gravite: true,
        signaleParId: true,
        signalePar: { select: { name: true } },
        instance: {
          select: { id: true, responsableId: true, equipeId: true, superviseurId: true, template: { select: { intitule: true, departmentId: true } } },
        },
      },
    });
    const i = a.instance;
    const recipients = [...(await controllers({ ...i, departmentId: i.template.departmentId })), ...(await assignees(i))].filter(
      (id) => id !== a.signaleParId
    );
    const gravite = a.gravite === "CRITIQUE" ? "critique" : a.gravite === "MAJEURE" ? "majeure" : "mineure";
    return send({
      userIds: recipients,
      type: "ACTIVITE_ANOMALIE",
      titre: `Anomalie ${gravite} signalée par ${a.signalePar.name} : ${i.template.intitule}`,
      lien: occurrenceLink(i.id),
      entityType: "ActivityAnomaly",
      entityId: anomalyId,
    });
  });
}

/** Anomalie résolue ou classée : à la personne qui l'a signalée. */
export function notifyAnomalyClosed(anomalyId: string) {
  return safely("anomalie traitée", async () => {
    const a = await prisma.activityAnomaly.findUniqueOrThrow({
      where: { id: anomalyId },
      select: { statut: true, signaleParId: true, instance: { select: { id: true, template: { select: { intitule: true } } } } },
    });
    return send({
      userIds: [a.signaleParId],
      type: "ACTIVITE_ANOMALIE",
      titre: `Anomalie ${a.statut === "RESOLUE" ? "résolue" : "classée sans suite"} : ${a.instance.template.intitule}`,
      lien: occurrenceLink(a.instance.id),
      entityType: "ActivityAnomalyClosed",
      entityId: anomalyId,
    });
  });
}

// ---------- Délégation d'auto-validation ----------

/** Délégation accordée : le bénéficiaire en est informé (périmètre et fin). */
export function notifyDelegationGranted(delegationId: string) {
  return safely("délégation accordée", async () => {
    const d = await prisma.activityDelegation.findUniqueOrThrow({
      where: { id: delegationId },
      select: {
        beneficiaireId: true,
        fin: true,
        accordeePar: { select: { name: true } },
        template: { select: { intitule: true } },
        department: { select: { name: true } },
      },
    });
    const perimetre = d.template ? `« ${d.template.intitule} »` : `les activités du département ${d.department?.name ?? ""}`;
    return send({
      userIds: [d.beneficiaireId],
      type: "ACTIVITE_ATTRIBUEE",
      titre: `${d.accordeePar.name} vous autorise à valider vous-même ${perimetre}, jusqu'au ${formatLomeDate(d.fin)} inclus`,
      lien: "/activites/mes-activites?statut=soumises",
      entityType: "ActivityDelegation",
      entityId: delegationId,
    });
  });
}

/** Auto-validation : la personne qui a accordé la délégation est prévenue (contrôle a posteriori). */
export function notifyAutoValidation(params: { instanceId: string; delegationId: string; decisionId: string }) {
  return safely("auto-validation", async () => {
    const [d, i] = await Promise.all([
      prisma.activityDelegation.findUniqueOrThrow({ where: { id: params.delegationId }, select: { accordeeParId: true } }),
      prisma.activityInstance.findUniqueOrThrow({
        where: { id: params.instanceId },
        select: { responsable: { select: { name: true } }, template: { select: { intitule: true } } },
      }),
    ]);
    return send({
      userIds: [d.accordeeParId],
      type: "ACTIVITE_VALIDEE",
      titre: `Auto-validée par ${i.responsable?.name ?? "le responsable"} (délégation) : ${i.template.intitule}`,
      lien: occurrenceLink(params.instanceId),
      entityType: "ActivityDecision",
      entityId: params.decisionId,
    });
  });
}
