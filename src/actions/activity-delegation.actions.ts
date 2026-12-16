"use server";

import { revalidatePath } from "next/cache";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import type { ActivityUser } from "@/lib/activities/access";
import { canGrantDelegation } from "@/lib/activities/validation-circuit";
import { addCivilDays, civilDate, lomeInstant } from "@/lib/activities/time";
import { notifyDelegationGranted } from "@/lib/activities/notifications";
import {
  activityDelegationSchema,
  revokeDelegationSchema,
  type ActivityDelegationInput,
} from "@/lib/validations/activity.schema";

// Délégations d'auto-validation (cahier des charges §16, scénario 15) :
// accorder et révoquer. Règles dans src/lib/activities/validation-circuit.ts.

async function requireUser(): Promise<ActivityUser> {
  const session = await getServerSession(authOptions);
  if (!session) throw new Error("Non authentifié");
  return { id: session.user.id, permissions: session.user.permissions, departmentId: session.user.departmentId };
}

export async function createActivityDelegation(input: ActivityDelegationInput) {
  const user = await requireUser();
  const data = activityDelegationSchema.parse(input);
  if (data.beneficiaireId === user.id) throw new Error("On ne s'accorde pas à soi-même une délégation d'auto-validation.");

  // Département du périmètre : celui du modèle, ou le département choisi.
  let scopeDepartmentId: string | null;
  if (data.portee === "MODELE") {
    const template = await prisma.activityTemplate.findUniqueOrThrow({
      where: { id: data.templateId! },
      select: { departmentId: true, statut: true },
    });
    if (template.statut === "ARCHIVE") throw new Error("Cette activité est archivée.");
    scopeDepartmentId = template.departmentId;
  } else {
    scopeDepartmentId = data.departmentId!;
  }
  if (!canGrantDelegation(user, scopeDepartmentId)) {
    throw new Error("Vous ne pouvez accorder une délégation que là où vous avez vous-même le droit de valider.");
  }
  const beneficiaire = await prisma.user.findUnique({ where: { id: data.beneficiaireId }, select: { isActive: true } });
  if (!beneficiaire?.isActive) throw new Error("Bénéficiaire introuvable ou inactif.");

  const delegation = await prisma.activityDelegation.create({
    data: {
      beneficiaireId: data.beneficiaireId,
      templateId: data.portee === "MODELE" ? data.templateId : null,
      departmentId: data.portee === "DEPARTEMENT" ? data.departmentId : null,
      // Jours civils entiers, heure de Lomé : du début du premier jour à la fin du dernier.
      debut: lomeInstant(civilDate(data.debut), "00:00"),
      fin: new Date(lomeInstant(addCivilDays(civilDate(data.fin), 1), "00:00").getTime() - 1),
      motif: data.motif,
      accordeeParId: user.id,
    },
  });
  await logAudit({
    userId: user.id,
    action: "activity_delegation.granted",
    entityType: "ActivityDelegation",
    entityId: delegation.id,
    changes: {
      beneficiaireId: data.beneficiaireId,
      templateId: delegation.templateId,
      departmentId: delegation.departmentId,
      debut: data.debut,
      fin: data.fin,
      motif: data.motif,
    },
  });
  await notifyDelegationGranted(delegation.id);
  revalidatePath("/activites", "layout");
  return { id: delegation.id };
}

/** Révoquer : par la personne qui l'a accordée, ou par qui peut valider sur le périmètre. */
export async function revokeActivityDelegation(input: { delegationId: string; motif: string }) {
  const user = await requireUser();
  const data = revokeDelegationSchema.parse(input);
  const delegation = await prisma.activityDelegation.findUniqueOrThrow({
    where: { id: data.delegationId },
    include: { template: { select: { departmentId: true } } },
  });
  if (delegation.revoqueeLe) throw new Error("Cette délégation est déjà révoquée.");
  const scopeDepartmentId = delegation.templateId ? (delegation.template?.departmentId ?? null) : delegation.departmentId;
  if (delegation.accordeeParId !== user.id && !canGrantDelegation(user, scopeDepartmentId)) {
    throw new Error("Permission refusée.");
  }
  await prisma.activityDelegation.update({
    where: { id: delegation.id },
    data: { revoqueeLe: new Date(), revoqueeParId: user.id, motifRevocation: data.motif },
  });
  await logAudit({
    userId: user.id,
    action: "activity_delegation.revoked",
    entityType: "ActivityDelegation",
    entityId: delegation.id,
    changes: { motif: data.motif },
  });
  revalidatePath("/activites", "layout");
}
