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
