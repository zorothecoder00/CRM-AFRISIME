"use server";

import { revalidatePath } from "next/cache";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import {
  exceptionalOccurrenceSchema,
  punctualActivitySchema,
  type ExceptionalOccurrenceInput,
  type PunctualActivityInput,
} from "@/lib/validations/activity.schema";
import { canManageActivityDepartment, nextActivityCode, type ActivityUser } from "@/lib/activities/access";
import { notifyInstanceAssigned } from "@/lib/activities/notifications";
import { parseLomeLocal } from "@/lib/activities/time";
import { assertTeamUsable } from "@/lib/activities/teams";

// Activités ponctuelles (cahier des charges §3.1) : activités exceptionnelles
// ou non répétitives, créées à la main avec un responsable et une échéance.
// Elles suivent ensuite exactement le même circuit que les occurrences
// récurrentes (checklist, preuves, soumission, contrôle, notifications,
// indicateurs), avec la nature PONCTUELLE pour les distinguer.

async function requireUser(): Promise<ActivityUser> {
  const session = await getServerSession(authOptions);
  if (!session) throw new Error("Non authentifié");
  return { id: session.user.id, permissions: session.user.permissions, departmentId: session.user.departmentId };
}

function assertCanManage(user: ActivityUser, departmentId: string | null) {
  if (!canManageActivityDepartment(user, departmentId)) {
    throw new Error(
      departmentId
        ? "Vous ne pouvez créer des activités que pour votre département."
        : "Seuls les gestionnaires de tous les départements peuvent créer une activité sans département."
    );
  }
}

/** Crée une activité ponctuelle : sa fiche (code ACT-xxxx) et sa seule occurrence. */
export async function createPunctualActivity(input: PunctualActivityInput) {
  const user = await requireUser();
  const data = punctualActivitySchema.parse(input);
  assertCanManage(user, data.departmentId ?? null);
  await assertTeamUsable(data.equipeId);
  const debut = parseLomeLocal(data.debut);
  const echeance = parseLomeLocal(data.echeance);

  const { template, instance } = await prisma.$transaction(async (tx) => {
    const code = await nextActivityCode(tx);
    const template = await tx.activityTemplate.create({
      data: {
        code,
        nature: "PONCTUELLE",
        statut: "ACTIF",
        intitule: data.intitule,
        description: data.description,
        categorie: data.categorie,
        departmentId: data.departmentId,
        prioriteDefaut: data.priorite,
        responsableId: data.responsableId,
        equipeId: data.equipeId,
        superviseurId: data.superviseurId,
        livrables: data.livrables,
        createdById: user.id,
      },
    });
    const instance = await tx.activityInstance.create({
      data: {
        nature: "PONCTUELLE",
        templateId: template.id,
        datePrevue: debut.day,
        debutLe: debut.instant,
        echeanceLe: echeance.instant,
        priorite: data.priorite,
        responsableId: data.responsableId,
        equipeId: data.equipeId,
        superviseurId: data.superviseurId,
      },
    });
    return { template, instance };
  });

  await logAudit({
    userId: user.id,
    action: "activity_template.created",
    entityType: "ActivityTemplate",
    entityId: template.id,
    changes: { code: template.code, intitule: template.intitule, nature: "PONCTUELLE" },
  });
  await logAudit({
    userId: user.id,
    action: "activity_instance.punctual_created",
    entityType: "ActivityInstance",
    entityId: instance.id,
    changes: { debut: data.debut, echeance: data.echeance },
  });
  await notifyInstanceAssigned(instance.id);
  revalidatePath("/activites", "layout");
  return { templateId: template.id, instanceId: instance.id, code: template.code };
}

/** Ajoute une occurrence exceptionnelle à un modèle récurrent actif, hors programmation. */
export async function addExceptionalOccurrence(input: ExceptionalOccurrenceInput) {
  const user = await requireUser();
  const data = exceptionalOccurrenceSchema.parse(input);
  await assertTeamUsable(data.equipeId);
  const template = await prisma.activityTemplate.findUniqueOrThrow({
    where: { id: data.templateId },
    select: { id: true, statut: true, nature: true, departmentId: true },
  });
  assertCanManage(user, template.departmentId);
  if (template.statut !== "ACTIF") throw new Error("Le modèle doit être actif pour recevoir une occurrence.");
  if (template.nature !== "RECURRENTE") throw new Error("Une activité ponctuelle n'a qu'une seule occurrence.");
  const debut = parseLomeLocal(data.debut);
  const echeance = parseLomeLocal(data.echeance);

  const instance = await prisma.activityInstance.create({
    data: {
      nature: "PONCTUELLE",
      templateId: template.id,
      datePrevue: debut.day,
      debutLe: debut.instant,
      echeanceLe: echeance.instant,
      priorite: data.priorite,
      responsableId: data.responsableId,
      equipeId: data.equipeId,
      superviseurId: data.superviseurId,
    },
  });

  await logAudit({
    userId: user.id,
    action: "activity_instance.exceptional_created",
    entityType: "ActivityInstance",
    entityId: instance.id,
    changes: { motif: data.motif, debut: data.debut, echeance: data.echeance },
  });
  await notifyInstanceAssigned(instance.id);
  revalidatePath("/activites", "layout");
  return { instanceId: instance.id };
}
