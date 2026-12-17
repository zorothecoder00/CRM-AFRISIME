"use server";

import { revalidatePath } from "next/cache";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { PERMISSIONS, requirePermission } from "@/lib/permissions";
import { canExecuteInstance } from "@/lib/activities/access";
import { assertActiveAdminRequestWorkflow, startAdminRequestValidationRun } from "@/lib/admin-request-workflow";
import { AfrigesError, createAfrigesPurchaseRequest } from "@/lib/activities/afriges";

// Lien Activités récurrentes → Demandes (cahier des charges §10,
// « Réapprovisionnement : proposer une demande d'achat ») : le responsable
// crée, depuis l'occurrence qu'il exécute, une demande qui suit le circuit
// habituel du module Demandes et reste rattachée à l'activité.

const requestFromActivitySchema = z.object({
  instanceId: z.string().min(1),
  type: z.enum(["ACHAT", "MISSION", "DECAISSEMENT", "MATERIEL", "AUTORISATION", "RECRUTEMENT", "AUTRE"]),
  titre: z.string().trim().min(2, "Le titre est requis.").max(200),
  description: z.string().trim().max(5000).optional(),
  montant: z.number().nonnegative().optional(),
});
export type RequestFromActivityInput = z.input<typeof requestFromActivitySchema>;

export async function createRequestFromActivity(input: RequestFromActivityInput) {
  const session = await getServerSession(authOptions);
  if (!session) throw new Error("Non authentifié");
  requirePermission(session.user.permissions, PERMISSIONS.ADMIN_REQUEST_CREATE);
  const data = requestFromActivitySchema.parse(input);

  const instance = await prisma.activityInstance.findUniqueOrThrow({
    where: { id: data.instanceId },
    include: { template: { select: { code: true, intitule: true, departmentId: true } } },
  });
  const user = { id: session.user.id, permissions: session.user.permissions, departmentId: session.user.departmentId };
  if (!canExecuteInstance(user, { responsableId: instance.responsableId, superviseurId: instance.superviseurId, departmentId: instance.template.departmentId })) {
    throw new Error("Seul le responsable de l'activité peut créer une demande depuis celle-ci.");
  }
  if (instance.statut !== "EN_COURS" && instance.statut !== "A_CORRIGER") {
    throw new Error("Démarrez l'activité pour créer une demande depuis celle-ci.");
  }

  const montant = data.montant ?? null;
  const canManageWorkflows = session.user.permissions.includes(PERMISSIONS.WORKFLOW_MANAGE);
  // Même garde que le module Demandes : pas de demande sans circuit actif.
  await assertActiveAdminRequestWorkflow(data.type, montant, {
    submittedById: session.user.id,
    submitterCanManageWorkflows: canManageWorkflows,
  });
  const origine = `Créée depuis l'activité ${instance.template.code} — ${instance.template.intitule}.`;
  const request = await prisma.adminRequest.create({
    data: {
      type: data.type,
      titre: data.titre,
      description: data.description ? `${data.description}\n\n${origine}` : origine,
      montant: montant ?? undefined,
      departmentId: instance.template.departmentId ?? undefined,
      demandeurId: session.user.id,
      activityInstanceId: instance.id,
    },
  });
  await startAdminRequestValidationRun({
    adminRequestId: request.id,
    titre: request.titre,
    submittedById: session.user.id,
    type: request.type,
    montant,
    submitterCanManageWorkflows: canManageWorkflows,
  });
  await logAudit({
    userId: session.user.id,
    action: "activity_instance.request_created",
    entityType: "ActivityInstance",
    entityId: instance.id,
    changes: { demandeId: request.id, type: data.type, titre: data.titre, montant },
  });
  revalidatePath(`/activites/occurrences/${instance.id}`);
  revalidatePath("/demandes");
  return { id: request.id };
}

/**
 * Réapprovisionnement (§10 « proposer une demande d'achat ») : crée dans
 * AfriGes la demande d'achat interne proposée par son MRP, sur clic du
 * responsable de l'occurrence. AfriGes recalcule les quantités, la met en
 * validation (visa du circuit achats d'AfriGes) et n'en crée qu'une par
 * occurrence. Le demandeur AfriGes est le compte de même e-mail. Les erreurs
 * sont renvoyées comme valeur (Next masque les messages levés en production).
 */
export async function createAfrigesPurchaseRequestFromActivity(
  instanceId: string
): Promise<{ ok: true; reference: string; creee: boolean; lignes: number; montantEstimatif: number } | { ok: false; erreur: string }> {
  const session = await getServerSession(authOptions);
  if (!session) return { ok: false, erreur: "Non authentifié." };
  const instance = await prisma.activityInstance.findUnique({
    where: { id: z.string().min(1).parse(instanceId) },
    include: { template: { select: { code: true, intitule: true, departmentId: true, donneesLiees: true, afrigesPointDeVente: true } } },
  });
  if (!instance) return { ok: false, erreur: "Activité introuvable." };
  if (instance.template.donneesLiees !== "AFRIGES_REAPPRO") return { ok: false, erreur: "Cette activité n'est pas liée au réapprovisionnement AfriGes." };
  const user = { id: session.user.id, permissions: session.user.permissions, departmentId: session.user.departmentId };
  if (!canExecuteInstance(user, { responsableId: instance.responsableId, superviseurId: instance.superviseurId, departmentId: instance.template.departmentId })) {
    return { ok: false, erreur: "Seul le responsable de l'activité peut créer la demande d'achat." };
  }
  if (instance.statut !== "EN_COURS" && instance.statut !== "A_CORRIGER") {
    return { ok: false, erreur: "Démarrez l'activité pour créer la demande d'achat." };
  }
  if (!session.user.email) return { ok: false, erreur: "Votre compte n'a pas d'adresse e-mail." };

  try {
    const result = await createAfrigesPurchaseRequest({
      occurrence: instance.id,
      libelleActivite: `${instance.template.code} — ${instance.template.intitule}`,
      demandeurEmail: session.user.email,
      pointDeVente: instance.template.afrigesPointDeVente,
    });
    await logAudit({
      userId: session.user.id,
      action: "activity_instance.afriges_purchase_request",
      entityType: "ActivityInstance",
      entityId: instance.id,
      changes: { reference: result.reference, creee: result.creee, lignes: result.lignes, montantEstimatif: result.montantEstimatif },
    });
    revalidatePath(`/activites/occurrences/${instance.id}`);
    return { ok: true, reference: result.reference, creee: result.creee, lignes: result.lignes, montantEstimatif: result.montantEstimatif };
  } catch (error) {
    if (error instanceof AfrigesError) return { ok: false, erreur: error.message };
    console.error("[afriges] demande d'achat", error);
    return { ok: false, erreur: "La demande d'achat n'a pas pu être créée dans AfriGes." };
  }
}
