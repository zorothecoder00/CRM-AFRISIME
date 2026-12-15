"use server";

import { revalidatePath } from "next/cache";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import {
  reassignInstanceSchema,
  reportAnomalySchema,
  reviewMotifSchema,
  treatAnomalySchema,
  type ReassignInstanceInput,
  type ReportAnomalyInput,
  type ReviewMotifInput,
  type TreatAnomalyInput,
} from "@/lib/validations/activity.schema";
import {
  canReassignInstance,
  canReportAnomaly,
  canReviewInstance,
  visibleInstancesWhere,
  type ActivityUser,
} from "@/lib/activities/access";
import {
  notifyAnomalyClosed,
  notifyAnomalyReported,
  notifyInstanceAssigned,
  notifyMotifDecision,
} from "@/lib/activities/notifications";
import { assertTeamUsable } from "@/lib/activities/teams";

// Contrôle des activités récurrentes (cahier des charges §7 et §12) :
// - examen du motif de non-réalisation (accepter, refuser, rouvrir) ;
// - anomalies signalées par un contrôleur / auditeur, sans modifier les
//   résultats, puis traitées par le superviseur ou un responsable ;
// - réaffectation d'une occurrence (droit « affecter »).

async function requireUser(): Promise<ActivityUser> {
  const session = await getServerSession(authOptions);
  if (!session) throw new Error("Non authentifié");
  return { id: session.user.id, permissions: session.user.permissions, departmentId: session.user.departmentId };
}

async function loadAccess(instanceId: string) {
  const i = await prisma.activityInstance.findUniqueOrThrow({
    where: { id: instanceId },
    include: { template: { select: { departmentId: true } } },
  });
  return { instance: i, access: { responsableId: i.responsableId, superviseurId: i.superviseurId, departmentId: i.template.departmentId } };
}

function revalidateInstance(instanceId: string) {
  revalidatePath(`/activites/occurrences/${instanceId}`);
  revalidatePath("/activites", "layout");
}

// ---------- Motif de non-réalisation ----------

export async function reviewNotRealizedMotif(input: ReviewMotifInput) {
  const user = await requireUser();
  const data = reviewMotifSchema.parse(input);
  const { instance, access } = await loadAccess(data.instanceId);
  if (instance.responsableId === user.id) throw new Error("Vous ne pouvez pas examiner votre propre motif.");
  if (!canReviewInstance(user, access)) throw new Error("Seul le superviseur ou un responsable du département peut examiner ce motif.");
  if (instance.statut !== "NON_REALISEE" || instance.motifStatut !== "EN_ATTENTE") {
    throw new Error("Aucun motif en attente d'examen sur cette activité.");
  }

  const now = new Date();
  const data_ =
    data.decision === "ROUVRIR"
      ? {
          // Retour à l'état d'avant la déclaration : à refaire (en retard si l'échéance est passée).
          statut: instance.demarreLe ? ("EN_COURS" as const) : ("PLANIFIEE" as const),
          clotureLe: null,
          motifStatut: null,
          motifDecisionParId: user.id,
          motifDecisionLe: now,
          motifDecisionCommentaire: data.commentaire,
        }
      : {
          motifStatut: data.decision,
          motifDecisionParId: user.id,
          motifDecisionLe: now,
          motifDecisionCommentaire: data.commentaire ?? null,
        };
  const { count } = await prisma.activityInstance.updateMany({
    where: { id: instance.id, statut: "NON_REALISEE", motifStatut: "EN_ATTENTE" },
    data: data_,
  });
  if (count === 0) throw new Error("Ce motif vient d'être examiné, rechargez la page.");

  await logAudit({
    userId: user.id,
    action:
      data.decision === "ACCEPTE"
        ? "activity_instance.motif_accepted"
        : data.decision === "REFUSE"
          ? "activity_instance.motif_refused"
          : "activity_instance.reopened",
    entityType: "ActivityInstance",
    entityId: instance.id,
    changes: { motif: instance.motifNonRealisation, commentaire: data.commentaire ?? null },
  });
  await notifyMotifDecision(instance.id, data.decision, String(now.getTime()));
  revalidateInstance(instance.id);
}

// ---------- Anomalies ----------

export async function reportActivityAnomaly(input: ReportAnomalyInput) {
  const user = await requireUser();
  const data = reportAnomalySchema.parse(input);
  if (!canReportAnomaly(user)) throw new Error("Vous n'avez pas le droit de signaler des anomalies.");
  const visible = await prisma.activityInstance.count({ where: { AND: [{ id: data.instanceId }, visibleInstancesWhere(user)] } });
  if (!visible) throw new Error("Activité introuvable.");

  const anomaly = await prisma.activityAnomaly.create({
    data: { instanceId: data.instanceId, gravite: data.gravite, description: data.description, signaleParId: user.id },
  });
  await logAudit({
    userId: user.id,
    action: "activity_instance.anomaly_reported",
    entityType: "ActivityInstance",
    entityId: data.instanceId,
    changes: { gravite: data.gravite, description: data.description },
  });
  await notifyAnomalyReported(anomaly.id);
  revalidateInstance(data.instanceId);
  return { id: anomaly.id };
}

export async function treatActivityAnomaly(input: TreatAnomalyInput) {
  const user = await requireUser();
  const data = treatAnomalySchema.parse(input);
  const anomaly = await prisma.activityAnomaly.findUniqueOrThrow({ where: { id: data.anomalyId } });
  const { access } = await loadAccess(anomaly.instanceId);
  if (!canReviewInstance(user, access)) {
    throw new Error("Seul le superviseur ou un responsable du département peut traiter cette anomalie.");
  }
  if (anomaly.statut === "RESOLUE" || anomaly.statut === "CLASSEE") throw new Error("Cette anomalie est déjà clôturée.");

  await prisma.activityAnomaly.update({
    where: { id: anomaly.id },
    data: { statut: data.statut, reponse: data.reponse ?? anomaly.reponse, traiteParId: user.id, traiteLe: new Date() },
  });
  await logAudit({
    userId: user.id,
    action: `activity_instance.anomaly_${data.statut === "EN_TRAITEMENT" ? "in_progress" : data.statut === "RESOLUE" ? "resolved" : "dismissed"}`,
    entityType: "ActivityInstance",
    entityId: anomaly.instanceId,
    changes: { reponse: data.reponse ?? null },
  });
  if (data.statut !== "EN_TRAITEMENT") await notifyAnomalyClosed(anomaly.id);
  revalidateInstance(anomaly.instanceId);
}

// ---------- Réaffectation ----------

/**
 * Change la personne ou l'équipe en charge (et le superviseur) d'une
 * occurrence pas encore soumise. Les réponses déjà saisies restent ; le
 * nouveau responsable reprend là où en était l'activité.
 */
export async function reassignActivityInstance(input: ReassignInstanceInput) {
  const user = await requireUser();
  const data = reassignInstanceSchema.parse(input);
  const { instance, access } = await loadAccess(data.instanceId);
  if (!canReassignInstance(user, access)) throw new Error("Vous n'avez pas le droit de réaffecter cette activité.");
  if (!["PLANIFIEE", "EN_COURS", "A_CORRIGER"].includes(instance.statut)) {
    throw new Error("Seule une activité pas encore soumise ni clôturée peut être réaffectée.");
  }
  if (data.equipeId && instance.statut === "A_CORRIGER") {
    throw new Error("Une activité à corriger doit être réaffectée à une personne, qui reprend la correction.");
  }
  await assertTeamUsable(data.equipeId);

  await prisma.activityInstance.update({
    where: { id: instance.id },
    data: {
      responsableId: data.responsableId ?? null,
      equipeId: data.equipeId ?? null,
      superviseurId: data.superviseurId ?? null,
      // Confiée à une équipe : elle redevient « à prendre en charge ».
      ...(data.equipeId && instance.statut === "EN_COURS" ? { statut: "PLANIFIEE" as const, demarreLe: null } : {}),
    },
  });
  await logAudit({
    userId: user.id,
    action: "activity_instance.reassigned",
    entityType: "ActivityInstance",
    entityId: instance.id,
    changes: {
      motif: data.motif,
      avant: { responsableId: instance.responsableId, equipeId: instance.equipeId, superviseurId: instance.superviseurId },
      apres: { responsableId: data.responsableId ?? null, equipeId: data.equipeId ?? null, superviseurId: data.superviseurId ?? null },
    },
  });
  await notifyInstanceAssigned(instance.id, String(Date.now()));
  revalidateInstance(instance.id);
}
