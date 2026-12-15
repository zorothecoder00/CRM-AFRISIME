import { PERMISSIONS } from "@/lib/permissions";

// Regles d'acces a un Document, partagees par la fiche document et la route
// qui sert le fichier (/api/documents/[documentId]/fichier) — une seule
// source de verite pour que la route ne soit jamais plus permissive que la page.

type DocumentAccessInput = {
  uploadedById: string | null;
  accessGrants: { userId: string }[];
};

type SessionUser = { id: string; permissions: string[] };

/** Lecture : document non restreint, ou deposant, ou utilisateur explicitement autorise. */
export function canReadDocument(doc: DocumentAccessInput, user: SessionUser): boolean {
  if (doc.accessGrants.length === 0) return true;
  return doc.uploadedById === user.id || doc.accessGrants.some((g) => g.userId === user.id);
}

/**
 * Telechargement : reserve au deposant et aux gestionnaires de documents.
 * Les autres lecteurs consultent le fichier dans la visionneuse integree.
 */
export function canDownloadDocument(doc: DocumentAccessInput, user: SessionUser): boolean {
  if (!canReadDocument(doc, user)) return false;
  return doc.uploadedById === user.id || user.permissions.includes(PERMISSIONS.DOCUMENT_UPDATE);
}

/**
 * Fichier stocke par l'application (UploadThing), donc servi via la route
 * protegee. Un document peut aussi n'etre qu'un lien externe saisi a la main
 * (Drive, SharePoint...) : celui-ci n'est pas relaye par le serveur.
 */
export function isStoredFileUrl(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return (
      protocol === "https:" &&
      (hostname === "utfs.io" || hostname.endsWith(".ufs.sh") || hostname.endsWith(".utfs.io"))
    );
  } catch {
    return false;
  }
}

const EXTENSION_MIME: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  txt: "text/plain",
  csv: "text/csv",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

/** Type MIME connu, sinon deduit de l'extension du nom ou de l'URL. */
export function resolveMimeType(mimeType: string | null, ...names: string[]): string | null {
  if (mimeType) return mimeType;
  for (const name of names) {
    const ext = name.split("?")[0].split(".").pop()?.toLowerCase();
    if (ext && EXTENSION_MIME[ext]) return EXTENSION_MIME[ext];
  }
  return null;
}

export type PreviewKind = "pdf" | "image" | "text" | "docx" | "xlsx" | "none";

export function previewKind(mimeType: string | null): PreviewKind {
  if (!mimeType) return "none";
  if (mimeType === "application/pdf") return "pdf";
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType === "text/plain" || mimeType === "text/csv") return "text";
  if (mimeType === EXTENSION_MIME.docx) return "docx";
  if (mimeType === EXTENSION_MIME.xlsx) return "xlsx";
  return "none";
}
