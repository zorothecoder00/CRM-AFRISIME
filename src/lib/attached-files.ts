import { prisma } from "@/lib/prisma";
import { PERMISSIONS } from "@/lib/permissions";
import { canManageActivityDepartment } from "@/lib/activities/access";

// Pieces jointes des modules qui ont leur propre table de documents (hors
// module Documents) : plans d'audit, reunions de gouvernance, processus, et
// preuves des activites recurrentes. Une seule definition des droits par
// type, partagee par la route qui sert le fichier (/api/fichiers/[type]/[id])
// et la page de consultation (/fichiers/[type]/[id]) :
// - audit/gouvernance/processus : lecture = permission de consultation du
//   module ; telechargement = deposant ou permission de gestion du module ;
// - activite : lecture = qui voit l'occurrence (responsable, superviseur,
//   gestionnaire du departement, consultation globale) ; telechargement =
//   deposant, superviseur ou gestionnaire du departement.

export const ATTACHED_FILE_TYPES = ["audit", "gouvernance", "processus", "activite"] as const;
export type AttachedFileType = (typeof ATTACHED_FILE_TYPES)[number];

export function isAttachedFileType(value: string): value is AttachedFileType {
  return (ATTACHED_FILE_TYPES as readonly string[]).includes(value);
}

export type AttachedFile = {
  id: string;
  nom: string;
  url: string;
  mimeType: string | null;
  uploadedById: string;
  uploadedByName: string;
  createdAt: Date;
  backHref: string;
  backLabel: string;
  /** Contexte d'acces des preuves d'activite. */
  activity?: { responsableId: string | null; superviseurId: string | null; departmentId: string | null };
};

const RULES: Record<Exclude<AttachedFileType, "activite">, { read: string; manage: string }> = {
  // Lecture du module : une permission de gestion implique la consultation.
  audit: { read: PERMISSIONS.AUDIT_READ, manage: PERMISSIONS.AUDIT_MANAGE },
  gouvernance: { read: PERMISSIONS.GOVERNANCE_READ, manage: PERMISSIONS.GOVERNANCE_MANAGE },
  processus: { read: PERMISSIONS.PROCESS_READ, manage: PERMISSIONS.PROCESS_MANAGE },
};

const select = {
  id: true,
  nom: true,
  url: true,
  mimeType: true,
  uploadedById: true,
  createdAt: true,
  uploadedBy: { select: { name: true } },
} as const;

export async function findAttachedFile(type: AttachedFileType, id: string): Promise<AttachedFile | null> {
  if (type === "audit") {
    const f = await prisma.auditPlanDocument.findUnique({ where: { id }, select: { ...select, planId: true } });
    return f && { ...f, uploadedByName: f.uploadedBy.name, backHref: `/audit/${f.planId}`, backLabel: "Retour au plan d'audit" };
  }
  if (type === "gouvernance") {
    const f = await prisma.governanceMeetingDocument.findUnique({ where: { id }, select: { ...select, meetingId: true } });
    return f && { ...f, uploadedByName: f.uploadedBy.name, backHref: `/gouvernance/reunions/${f.meetingId}`, backLabel: "Retour à la réunion" };
  }
  if (type === "activite") {
    const f = await prisma.activityAttachment.findUnique({
      where: { id },
      select: {
        ...select,
        instance: {
          select: { id: true, responsableId: true, superviseurId: true, template: { select: { departmentId: true } } },
        },
      },
    });
    return (
      f && {
        ...f,
        uploadedByName: f.uploadedBy.name,
        backHref: `/activites/occurrences/${f.instance.id}`,
        backLabel: "Retour à l'activité",
        activity: {
          responsableId: f.instance.responsableId,
          superviseurId: f.instance.superviseurId,
          departmentId: f.instance.template.departmentId,
        },
      }
    );
  }
  const f = await prisma.processusDocument.findUnique({ where: { id }, select: { ...select, processusId: true } });
  return f && { ...f, uploadedByName: f.uploadedBy.name, backHref: `/processus/${f.processusId}`, backLabel: "Retour au processus" };
}

type SessionUser = { id: string; permissions: string[]; departmentId: string | null };

export function canReadAttachedFile(type: AttachedFileType, file: AttachedFile, user: SessionUser): boolean {
  if (type === "activite") {
    const a = file.activity;
    if (!a) return false;
    return (
      user.permissions.includes(PERMISSIONS.ACTIVITY_READ) ||
      a.responsableId === user.id ||
      a.superviseurId === user.id ||
      canManageActivityDepartment(user, a.departmentId)
    );
  }
  const { read, manage } = RULES[type];
  return user.permissions.includes(read) || user.permissions.includes(manage);
}

export function canDownloadAttachedFile(type: AttachedFileType, file: AttachedFile, user: SessionUser): boolean {
  if (!canReadAttachedFile(type, file, user)) return false;
  if (file.uploadedById === user.id) return true;
  if (type === "activite") {
    const a = file.activity!;
    return a.superviseurId === user.id || canManageActivityDepartment(user, a.departmentId);
  }
  return user.permissions.includes(RULES[type].manage);
}
