import { prisma } from "@/lib/prisma";
import { isProjectAuthorized } from "@/lib/portal-authorization";

// Acces d'un contact externe (portail) a un Document — memes regles que les
// listes affichees par le portail :
// - document de sa mission (tache dont il est le contact externe) ;
// - document d'un projet autorise, explicitement marque partageExterne ;
// - document qu'il a lui-meme depose.
// Telechargement : uniquement ses propres depots ; le reste se consulte dans
// la visionneuse du portail.

export type PortalDocument = {
  id: string;
  nom: string;
  url: string;
  mimeType: string | null;
  createdAt: Date;
  canDownload: boolean;
  backHref: string;
  backLabel: string;
};

export async function findPortalDocument(contactId: string, documentId: string): Promise<PortalDocument | null> {
  const doc = await prisma.document.findUnique({
    where: { id: documentId },
    select: {
      id: true,
      nom: true,
      url: true,
      mimeType: true,
      createdAt: true,
      deletedAt: true,
      projectId: true,
      partageExterne: true,
      uploadedByContactId: true,
      task: { select: { id: true, externalContactId: true } },
    },
  });
  if (!doc || doc.deletedAt) return null;

  const base = { id: doc.id, nom: doc.nom, url: doc.url, mimeType: doc.mimeType, createdAt: doc.createdAt };
  const ownUpload = doc.uploadedByContactId === contactId;

  if (doc.task && doc.task.externalContactId === contactId) {
    return { ...base, canDownload: ownUpload, backHref: `/portail/missions/${doc.task.id}`, backLabel: "Retour à la mission" };
  }
  if (doc.projectId && (await isProjectAuthorized(contactId, doc.projectId)) && (doc.partageExterne || ownUpload)) {
    return { ...base, canDownload: ownUpload, backHref: `/portail/projets/${doc.projectId}`, backLabel: "Retour au projet" };
  }
  if (ownUpload) {
    return { ...base, canDownload: true, backHref: "/portail", backLabel: "Retour au portail" };
  }
  return null;
}
