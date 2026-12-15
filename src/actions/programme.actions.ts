"use server";

import { revalidatePath } from "next/cache";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { PERMISSIONS, requirePermission } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { withTenantScopedSession } from "@/lib/tenant-scoped-prisma";
import {
  createProgrammeSchema,
  updateProgrammeSchema,
  linkProjectToProgrammeSchema,   
  updateProgrammeCoutReelSchema,
  createProgrammeRiskSchema,
  updateProgrammeRiskStatusSchema,
  deleteProgrammeRiskSchema,
  type CreateProgrammeInput,
  type UpdateProgrammeInput,
  type LinkProjectToProgrammeInput,
  type UpdateProgrammeCoutReelInput,
  type CreateProgrammeRiskInput,
  type UpdateProgrammeRiskStatusInput,
  type DeleteProgrammeRiskInput,
} from "@/lib/validations/programme.schema";

async function requireSession() {
  const session = await getServerSession(authOptions);
  if (!session) throw new Error("Non authentifié");
  return session;
}

export async function createProgramme(input: CreateProgrammeInput) {
  const session = await requireSession();
  requirePermission(session.user.permissions, PERMISSIONS.PROGRAM_MANAGE);
  const data = createProgrammeSchema.parse(input);

  const programme = await withTenantScopedSession(session.user.organizationId, (tx) =>
    tx.programme.create({
      data: {
        nom: data.nom,
        description: data.description || undefined,
        objectif: data.objectif || undefined,
        responsableId: data.responsableId,
        statut: data.statut,
        budget: data.budget ? Number(data.budget) : undefined,
        dateDebut: data.dateDebut ? new Date(data.dateDebut) : undefined,
        dateFin: data.dateFin ? new Date(data.dateFin) : undefined,
        createdById: session.user.id,
        organizationId: session.user.organizationId,
      },
    })
  );

  await logAudit({
    userId: session.user.id,
    action: "programme.created",
    entityType: "Programme",
    entityId: programme.id,
    changes: { nom: programme.nom },
  });

  revalidatePath("/programmes");
  return { ...programme, budget: programme.budget ? Number(programme.budget) : null, coutReel: programme.coutReel ? Number(programme.coutReel) : null };
}

export async function updateProgramme(input: UpdateProgrammeInput) {
  const session = await requireSession();
  requirePermission(session.user.permissions, PERMISSIONS.PROGRAM_MANAGE);
  const data = updateProgrammeSchema.parse(input);

  const programme = await withTenantScopedSession(session.user.organizationId, (tx) =>
    tx.programme.update({
      where: { id: data.id },
      data: {
        nom: data.nom,
        description: data.description || undefined,
        objectif: data.objectif || undefined,
        responsableId: data.responsableId,
        statut: data.statut,
        budget: data.budget ? Number(data.budget) : undefined,
        dateDebut: data.dateDebut ? new Date(data.dateDebut) : undefined,
        dateFin: data.dateFin ? new Date(data.dateFin) : undefined,
      },
    })
  );

  await logAudit({
    userId: session.user.id,
    action: "programme.updated",
    entityType: "Programme",
    entityId: programme.id,
    changes: { nom: programme.nom },
  });

  revalidatePath(`/programmes/${data.id}`);
  revalidatePath("/programmes");
  return { ...programme, budget: programme.budget ? Number(programme.budget) : null, coutReel: programme.coutReel ? Number(programme.coutReel) : null };
}

/** Rattache (ou detache si programmeId absent) un projet existant a un programme. */
export async function linkProjectToProgramme(input: LinkProjectToProgrammeInput) {
  const session = await requireSession();
  requirePermission(session.user.permissions, PERMISSIONS.PROGRAM_MANAGE);
  const data = linkProjectToProgrammeSchema.parse(input);

  const project = await withTenantScopedSession(session.user.organizationId, async (tx) => {
    // Une contrainte FK n'est pas filtrée par la RLS (elle s'exécute avec les
    // privilèges du propriétaire de la table) — sans cette vérification
    // explicite, rattacher un projet à un programme d'une autre organisation
    // pourrait réussir même sous la connexion cloisonnée par tenant.
    if (data.programmeId) {
      await tx.programme.findUniqueOrThrow({ where: { id: data.programmeId } });
    }
    return tx.project.update({
      where: { id: data.projectId },
      data: { programmeId: data.programmeId || null },
    });
  });

  await logAudit({
    userId: session.user.id,
    action: data.programmeId ? "programme.project_linked" : "programme.project_unlinked",
    entityType: "Project",
    entityId: project.id,
    changes: { programmeId: data.programmeId ?? null },
  });

  if (data.programmeId) revalidatePath(`/programmes/${data.programmeId}`);
  revalidatePath("/programmes");
  revalidatePath(`/projets/${data.projectId}`);
  return { ...project, budget: project.budget ? Number(project.budget) : null, coutReel: project.coutReel ? Number(project.coutReel) : null };
}

export async function updateProgrammeCoutReel(input: UpdateProgrammeCoutReelInput) {
  const session = await requireSession();
  requirePermission(session.user.permissions, PERMISSIONS.PROGRAM_MANAGE);
  const data = updateProgrammeCoutReelSchema.parse(input);

  const programme = await withTenantScopedSession(session.user.organizationId, (tx) =>
    tx.programme.update({
      where: { id: data.programmeId },
      data: { coutReel: Number(data.coutReel) },
    })
  );

  await logAudit({
    userId: session.user.id,
    action: "programme.cout_reel_updated",
    entityType: "Programme",
    entityId: programme.id,
    changes: { coutReel: data.coutReel },
  });

  revalidatePath(`/programmes/${data.programmeId}`);
  return { ...programme, budget: programme.budget ? Number(programme.budget) : null, coutReel: programme.coutReel ? Number(programme.coutReel) : null };
}

// ---- Risques (cahier des charges §V) ----

export async function createProgrammeRisk(input: CreateProgrammeRiskInput) {
  const session = await requireSession();
  requirePermission(session.user.permissions, PERMISSIONS.PROGRAM_MANAGE);
  const data = createProgrammeRiskSchema.parse(input);

  const risk = await withTenantScopedSession(session.user.organizationId, async (tx) => {
    // Une contrainte FK n'est pas filtrée par la RLS — voir linkProjectToProgramme ci-dessus.
    await tx.programme.findUniqueOrThrow({ where: { id: data.programmeId } });
    return tx.programmeRisk.create({
      data: {
        programmeId: data.programmeId,
        titre: data.titre,
        description: data.description,
        probabilite: data.probabilite,
        impact: data.impact,
        planMitigation: data.planMitigation,
        responsableId: data.responsableId || undefined,
        createdById: session.user.id,
        organizationId: session.user.organizationId,
      },
    });
  });

  await logAudit({
    userId: session.user.id,
    action: "programme.risk_created",
    entityType: "ProgrammeRisk",
    entityId: risk.id,
    changes: { titre: risk.titre, programmeId: data.programmeId },
  });

  revalidatePath(`/programmes/${data.programmeId}`);
  return risk;
}

export async function updateProgrammeRiskStatus(input: UpdateProgrammeRiskStatusInput) {
  const session = await requireSession();
  requirePermission(session.user.permissions, PERMISSIONS.PROGRAM_MANAGE);
  const data = updateProgrammeRiskStatusSchema.parse(input);

  const risk = await withTenantScopedSession(session.user.organizationId, (tx) =>
    tx.programmeRisk.update({
      where: { id: data.riskId },
      data: { statut: data.statut },
    })
  );

  await logAudit({
    userId: session.user.id,
    action: "programme.risk_status_updated",
    entityType: "ProgrammeRisk",
    entityId: risk.id,
    changes: { statut: data.statut },
  });

  revalidatePath(`/programmes/${risk.programmeId}`);
  return risk;
}

export async function deleteProgrammeRisk(input: DeleteProgrammeRiskInput) {
  const session = await requireSession();
  requirePermission(session.user.permissions, PERMISSIONS.PROGRAM_MANAGE);
  const data = deleteProgrammeRiskSchema.parse(input);

  const risk = await withTenantScopedSession(session.user.organizationId, (tx) =>
    tx.programmeRisk.delete({ where: { id: data.riskId } })
  );

  await logAudit({
    userId: session.user.id,
    action: "programme.risk_deleted",
    entityType: "ProgrammeRisk",
    entityId: risk.id,
    changes: { titre: risk.titre },
  });

  revalidatePath(`/programmes/${risk.programmeId}`);
  return risk;
}


export async function deleteProgramme(input: { programmeId: string }) {
  const session = await requireSession();
  requirePermission(session.user.permissions, PERMISSIONS.PROGRAM_MANAGE);

  // Vérification de l'identifiant reçu
  if (!input || typeof input.programmeId !== "string" || !input.programmeId.trim()) {
    throw new Error("Identifiant du programme invalide");
  }

  const programmeId = input.programmeId.trim();

  // Toutes les opérations sont exécutées dans une seule transaction.
  const programme = await withTenantScopedSession(
    session.user.organizationId,
    async (tx) => {
      // Vérifie que le programme appartient bien à l'organisation courante.
      const existingProgramme = await tx.programme.findUniqueOrThrow({
        where: { id: programmeId },
      });

      // On ne supprime jamais automatiquement les objectifs.
      const nombreObjectifs = await tx.objective.count({
        where: { programmeId },
      });

      if (nombreObjectifs > 0) {
        throw new Error(
          `PROGRAMME_HAS_OBJECTIVES:${nombreObjectifs}`
        );
      }

      // Détache les projets du programme.
      await tx.project.updateMany({
        where: { programmeId },
        data: { programmeId: null },
      });

      // Détache les bénéficiaires du programme.
      await tx.beneficiaire.updateMany({
        where: { programmeId },
        data: { programmeId: null },
      });

      // Les risques ont un rattachement obligatoire au programme.
      await tx.programmeRisk.deleteMany({
        where: { programmeId },
      });

      // Suppression du programme.
      await tx.programme.delete({
        where: { id: programmeId },
      });

      return existingProgramme;
    }
  );

  // Journalisation de la suppression.
  await logAudit({
    userId: session.user.id,
    action: "programme.deleted",
    entityType: "Programme",
    entityId: programme.id,
    changes: { nom: programme.nom },
  });

  revalidatePath("/programmes");
  revalidatePath(`/programmes/${programmeId}`);

  return { success: true, programmeId };
}

