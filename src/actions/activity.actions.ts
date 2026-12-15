"use server";

import { revalidatePath } from "next/cache";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import {
  activityScheduleActifSchema,
  activitySettingsSchema,
  activityTemplateSchema,
  activityTemplateStatutSchema,
  createActivityScheduleSchema,
  updateActivityScheduleSchema,
  type ActivitySettingsInput,
  type ActivityTemplateInput,
  type CreateActivityScheduleInput,
  type UpdateActivityScheduleInput,
} from "@/lib/validations/activity.schema";
import {
  canConfigureActivities,
  canManageActivityDepartment,
  canManageAllActivities,
  nextActivityCode,
  type ActivityUser,
} from "@/lib/activities/access";
import { cancelUpcomingInstances, runRecurrenceEngine } from "@/lib/activities/engine";
import { civilDate } from "@/lib/activities/time";
import { ANNEX_A_PRESETS } from "@/lib/activities/presets";
import { notifyScheduleAssigned } from "@/lib/activities/notifications";
import { assertTeamUsable } from "@/lib/activities/teams";

// Module « Activités récurrentes » — Phase 1 (bibliothèque, programmation,
// moteur). Règle de modification d'une programmation (validée le 2026-12-15) :
// les occurrences démarrées, soumises, validées ou déjà en retard ne sont
// jamais touchées ; les occurrences futures non commencées sont annulées (pas
// supprimées) puis régénérées selon la nouvelle règle ; motif obligatoire,
// auteur/date/ancienne règle journalisés.

async function requireUser(): Promise<ActivityUser> {
  const session = await getServerSession(authOptions);
  if (!session) throw new Error("Non authentifié");
  return { id: session.user.id, permissions: session.user.permissions, departmentId: session.user.departmentId };
}

function assertCanManage(user: ActivityUser, departmentId: string | null) {
  if (!canManageActivityDepartment(user, departmentId)) {
    throw new Error(
      departmentId
        ? "Vous ne pouvez gérer que les activités de votre département."
        : "Seuls les gestionnaires de tous les départements peuvent gérer une activité sans département."
    );
  }
}

function revalidateModule() {
  revalidatePath("/activites", "layout");
}

// ---------- Bibliothèque ----------

export async function createActivityTemplate(input: ActivityTemplateInput) {
  const user = await requireUser();
  const data = activityTemplateSchema.parse(input);
  assertCanManage(user, data.departmentId ?? null);

  const template = await prisma.$transaction(async (tx) => {
    const code = await nextActivityCode(tx);
    return tx.activityTemplate.create({
      data: {
        code,
        intitule: data.intitule,
        description: data.description,
        categorie: data.categorie,
        departmentId: data.departmentId,
        prioriteDefaut: data.prioriteDefaut,
        responsableId: data.responsableId,
        equipeId: data.equipeId,
        superviseurId: data.superviseurId,
        livrables: data.livrables,
        indicateurs: data.indicateurs,
        circuitValidation: data.circuitValidation,
        createdById: user.id,
      },
    });
  });

  await logAudit({
    userId: user.id,
    action: "activity_template.created",
    entityType: "ActivityTemplate",
    entityId: template.id,
    changes: { code: template.code, intitule: template.intitule },
  });
  revalidateModule();
  return { id: template.id, code: template.code };
}

export async function updateActivityTemplate(templateId: string, input: ActivityTemplateInput) {
  const user = await requireUser();
  const data = activityTemplateSchema.parse(input);
  const existing = await prisma.activityTemplate.findUniqueOrThrow({ where: { id: templateId } });
  assertCanManage(user, existing.departmentId);
  assertCanManage(user, data.departmentId ?? null);
  if (existing.statut === "ARCHIVE") throw new Error("Un modèle archivé ne peut plus être modifié.");

  await prisma.activityTemplate.update({
    where: { id: templateId },
    data: {
      intitule: data.intitule,
      description: data.description ?? null,
      categorie: data.categorie,
      departmentId: data.departmentId ?? null,
      prioriteDefaut: data.prioriteDefaut,
      responsableId: data.responsableId ?? null,
      equipeId: data.equipeId ?? null,
      superviseurId: data.superviseurId ?? null,
      livrables: data.livrables ?? null,
      indicateurs: data.indicateurs ?? null,
      circuitValidation: data.circuitValidation ?? null,
    },
  });

  await logAudit({
    userId: user.id,
    action: "activity_template.updated",
    entityType: "ActivityTemplate",
    entityId: templateId,
    changes: {
      avant: { intitule: existing.intitule, categorie: existing.categorie, departmentId: existing.departmentId },
      apres: { intitule: data.intitule, categorie: data.categorie, departmentId: data.departmentId ?? null },
    },
  });
  revalidateModule();
  return { id: templateId };
}

/**
 * Activer, suspendre, archiver ou remettre en brouillon un modèle. Suspendre
 * ou archiver annule les occurrences futures non commencées de toutes ses
 * programmations (l'historique reste) ; activer lance la génération.
 */
export async function setActivityTemplateStatut(input: { templateId: string; statut: string; motif?: string }) {
  const user = await requireUser();
  const data = activityTemplateStatutSchema.parse(input);
  const existing = await prisma.activityTemplate.findUniqueOrThrow({
    where: { id: data.templateId },
    select: { id: true, statut: true, departmentId: true, schedules: { select: { id: true } } },
  });
  assertCanManage(user, existing.departmentId);
  if (existing.statut === "ARCHIVE" && data.statut !== "ARCHIVE") {
    throw new Error("Un modèle archivé ne peut pas être réactivé : dupliquez-le plutôt.");
  }

  let annulees = 0;
  await prisma.$transaction(async (tx) => {
    await tx.activityTemplate.update({ where: { id: data.templateId }, data: { statut: data.statut } });
    if (data.statut !== "ACTIF") {
      annulees = await cancelUpcomingInstances(
        { templateId: data.templateId },
        `Modèle ${data.statut === "ARCHIVE" ? "archivé" : data.statut === "SUSPENDU" ? "suspendu" : "repassé en brouillon"}${data.motif ? ` : ${data.motif}` : ""}`,
        tx
      );
      // Nouvelle version : une réactivation régénère des occurrences neuves
      // plutôt que de buter sur l'unicité des occurrences annulées.
      await tx.activitySchedule.updateMany({ where: { templateId: data.templateId }, data: { version: { increment: 1 } } });
    }
  });

  if (data.statut === "ACTIF" && existing.schedules.length > 0) {
    await runRecurrenceEngine({ declencheur: "activation_modele", userId: user.id, scheduleIds: existing.schedules.map((s) => s.id) });
    for (const s of existing.schedules) await notifyScheduleAssigned(s.id);
  }

  await logAudit({
    userId: user.id,
    action: "activity_template.statut_updated",
    entityType: "ActivityTemplate",
    entityId: data.templateId,
    changes: { avant: existing.statut, apres: data.statut, motif: data.motif ?? null, occurrencesAnnulees: annulees },
  });
  revalidateModule();
  return { annulees };
}

/** Importe en brouillon les activités de l'annexe A qui n'existent pas encore (par intitulé). */
export async function importAnnexActivityTemplates() {
  const user = await requireUser();
  if (!canManageAllActivities(user)) {
    throw new Error("Réservé aux gestionnaires de tous les départements.");
  }

  const existing = new Set(
    (await prisma.activityTemplate.findMany({ select: { intitule: true } })).map((t) => t.intitule.toLowerCase())
  );
  const missing = ANNEX_A_PRESETS.filter((p) => !existing.has(p.intitule.toLowerCase()));

  await prisma.$transaction(async (tx) => {
    for (const preset of missing) {
      const code = await nextActivityCode(tx);
      await tx.activityTemplate.create({
        data: {
          code,
          intitule: preset.intitule,
          description: `Fréquence indicative : ${preset.frequenceIndicative} (à confirmer par la Direction).`,
          categorie: preset.categorie,
          prioriteDefaut: preset.prioriteDefaut ?? "NORMALE",
          livrables: preset.livrables,
          indicateurs: preset.indicateurs,
          circuitValidation: preset.circuitValidation,
          preconfigure: true,
          createdById: user.id,
        },
      });
    }
  });

  await logAudit({
    userId: user.id,
    action: "activity_template.annex_imported",
    entityType: "ActivityTemplate",
    entityId: "annexe-a",
    changes: { importes: missing.length },
  });
  revalidateModule();
  return { importes: missing.length };
}

// ---------- Programmation ----------

function scheduleData(d: ReturnType<typeof createActivityScheduleSchema.parse>) {
  const monthly = ["MENSUELLE", "TRIMESTRIELLE", "SEMESTRIELLE", "ANNUELLE"].includes(d.frequence);
  return {
    frequence: d.frequence,
    joursSemaine: d.frequence === "QUOTIDIENNE" || d.frequence === "HEBDOMADAIRE" ? [...new Set(d.joursSemaine)].sort() : [],
    regleMensuelle: monthly ? d.regleMensuelle : "JOUR_FIXE",
    jourDuMois: monthly && d.regleMensuelle === "JOUR_FIXE" ? (d.jourDuMois ?? null) : null,
    moisReference: monthly && d.frequence !== "MENSUELLE" ? (d.moisReference ?? null) : null,
    intervalle: d.frequence === "PERSONNALISEE" ? (d.intervalle ?? null) : null,
    uniteIntervalle: d.frequence === "PERSONNALISEE" ? (d.uniteIntervalle ?? null) : null,
    dateDebut: civilDate(d.dateDebut),
    dateFin: d.dateFin ? civilDate(d.dateFin) : null,
    heureDebut: d.heureDebut,
    heureEcheance: d.heureEcheance,
    delaiEcheanceJours: d.delaiEcheanceJours,
    regleJourNonOuvre: d.regleJourNonOuvre,
    priorite: d.priorite,
    responsableId: d.responsableId ?? null,
    equipeId: d.equipeId ?? null,
    superviseurId: d.superviseurId ?? null,
  } as const;
}

export async function createActivitySchedule(input: CreateActivityScheduleInput) {
  const user = await requireUser();
  const data = createActivityScheduleSchema.parse(input);
  await assertTeamUsable(data.equipeId);
  const template = await prisma.activityTemplate.findUniqueOrThrow({
    where: { id: data.templateId },
    select: { id: true, statut: true, departmentId: true },
  });
  assertCanManage(user, template.departmentId);
  if (template.statut === "ARCHIVE") throw new Error("Impossible de programmer un modèle archivé.");

  const schedule = await prisma.activitySchedule.create({
    data: { templateId: template.id, createdById: user.id, ...scheduleData(data) },
  });

  const result =
    template.statut === "ACTIF"
      ? await runRecurrenceEngine({ declencheur: "creation_programmation", userId: user.id, scheduleIds: [schedule.id] })
      : null;
  await notifyScheduleAssigned(schedule.id);

  await logAudit({
    userId: user.id,
    action: "activity_schedule.created",
    entityType: "ActivitySchedule",
    entityId: schedule.id,
    changes: { templateId: template.id, regle: scheduleData(data) },
  });
  revalidateModule();
  return { id: schedule.id, creees: result?.creees ?? 0, modeleActif: template.statut === "ACTIF" };
}

export async function updateActivitySchedule(input: UpdateActivityScheduleInput) {
  const user = await requireUser();
  const data = updateActivityScheduleSchema.parse(input);
  await assertTeamUsable(data.equipeId);
  const existing = await prisma.activitySchedule.findUniqueOrThrow({
    where: { id: data.scheduleId },
    include: { template: { select: { departmentId: true, statut: true } } },
  });
  assertCanManage(user, existing.template.departmentId);

  const next = scheduleData({ ...data, templateId: existing.templateId });
  let annulees = 0;
  await prisma.$transaction(async (tx) => {
    annulees = await cancelUpcomingInstances(
      { scheduleId: existing.id },
      `Programmation modifiée : ${data.motif}`,
      tx
    );
    await tx.activitySchedule.update({
      where: { id: existing.id },
      data: { ...next, version: { increment: 1 } },
    });
  });

  const result =
    existing.actif && existing.template.statut === "ACTIF"
      ? await runRecurrenceEngine({ declencheur: "modification_programmation", userId: user.id, scheduleIds: [existing.id] })
      : null;
  await notifyScheduleAssigned(existing.id);

  const { id, templateId, version, createdById, createdAt, updatedAt, template, actif, ...ancienneRegle } = existing;
  void id; void templateId; void createdById; void createdAt; void updatedAt; void template; void actif;
  await logAudit({
    userId: user.id,
    action: "activity_schedule.updated",
    entityType: "ActivitySchedule",
    entityId: existing.id,
    changes: {
      motif: data.motif,
      ancienneVersion: version,
      ancienneRegle: JSON.parse(JSON.stringify(ancienneRegle)),
      nouvelleRegle: JSON.parse(JSON.stringify(next)),
      occurrencesAnnulees: annulees,
      occurrencesCreees: result?.creees ?? 0,
    },
  });
  revalidateModule();
  return { annulees, creees: result?.creees ?? 0 };
}

/** Suspendre (annule les occurrences futures non commencées) ou réactiver une programmation. */
export async function setActivityScheduleActif(input: { scheduleId: string; actif: boolean; motif: string }) {
  const user = await requireUser();
  const data = activityScheduleActifSchema.parse(input);
  const existing = await prisma.activitySchedule.findUniqueOrThrow({
    where: { id: data.scheduleId },
    include: { template: { select: { departmentId: true, statut: true } } },
  });
  assertCanManage(user, existing.template.departmentId);
  if (existing.actif === data.actif) return { annulees: 0, creees: 0 };

  let annulees = 0;
  await prisma.$transaction(async (tx) => {
    if (!data.actif) {
      annulees = await cancelUpcomingInstances({ scheduleId: existing.id }, `Programmation suspendue : ${data.motif}`, tx);
    }
    await tx.activitySchedule.update({
      where: { id: existing.id },
      data: { actif: data.actif, ...(data.actif ? {} : { version: { increment: 1 } }) },
    });
  });

  const result =
    data.actif && existing.template.statut === "ACTIF"
      ? await runRecurrenceEngine({ declencheur: "reactivation_programmation", userId: user.id, scheduleIds: [existing.id] })
      : null;
  if (data.actif) await notifyScheduleAssigned(existing.id);

  await logAudit({
    userId: user.id,
    action: data.actif ? "activity_schedule.resumed" : "activity_schedule.suspended",
    entityType: "ActivitySchedule",
    entityId: existing.id,
    changes: { motif: data.motif, occurrencesAnnulees: annulees, occurrencesCreees: result?.creees ?? 0 },
  });
  revalidateModule();
  return { annulees, creees: result?.creees ?? 0 };
}

// ---------- Paramètres et moteur ----------

export async function updateActivitySettings(input: ActivitySettingsInput) {
  const user = await requireUser();
  if (!canConfigureActivities(user)) throw new Error("Permission refusée.");
  const data = activitySettingsSchema.parse(input);

  const before = await prisma.activitySettings.findUnique({ where: { id: "default" } });
  await prisma.activitySettings.upsert({
    where: { id: "default" },
    update: { ...data, joursOuvres: [...new Set(data.joursOuvres)].sort(), updatedById: user.id },
    create: { id: "default", ...data, updatedById: user.id },
  });
  // Un horizon plus long ou de nouveaux jours ouvrés s'appliquent tout de
  // suite aux occurrences à générer (les existantes ne sont pas réécrites).
  await runRecurrenceEngine({ declencheur: "parametres", userId: user.id });

  await logAudit({
    userId: user.id,
    action: "activity_settings.updated",
    entityType: "ActivitySettings",
    entityId: "default",
    changes: { avant: before ? JSON.parse(JSON.stringify(before)) : null, apres: data },
  });
  revalidateModule();
}

export async function runActivityEngineNow() {
  const user = await requireUser();
  if (!canConfigureActivities(user)) throw new Error("Permission refusée.");
  const result = await runRecurrenceEngine({ declencheur: "manuel", userId: user.id });
  await logAudit({
    userId: user.id,
    action: "activity_engine.run",
    entityType: "ActivityEngineRun",
    entityId: result.runId,
    changes: { creees: result.creees, erreurs: result.erreurs.length },
  });
  revalidateModule();
  return { creees: result.creees, erreurs: result.erreurs.length };
}
