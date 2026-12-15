import type { NextRequest } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { canDownloadDocument, canReadDocument } from "@/lib/document-access";
import { streamStoredFile } from "@/lib/file-proxy";

// Sert le fichier d'un document (ou d'une de ses versions) a un utilisateur
// connecte qui y a acces, sans jamais exposer l'adresse de stockage.
// - par defaut : affichage dans le navigateur ;
// - ?telecharger=1 : telechargement, reserve au deposant et aux gestionnaires.

export async function GET(req: NextRequest, ctx: RouteContext<"/api/documents/[documentId]/fichier">) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return new Response("Non authentifié", { status: 401 });
  }

  const { documentId } = await ctx.params;
  const versionId = req.nextUrl.searchParams.get("version");
  const wantsDownload = req.nextUrl.searchParams.get("telecharger") === "1";

  const document = await prisma.document.findUnique({
    where: { id: documentId },
    select: {
      id: true,
      nom: true,
      url: true,
      mimeType: true,
      uploadedById: true,
      accessGrants: { select: { userId: true } },
      versions: versionId
        ? { where: { id: versionId }, select: { url: true, mimeType: true } }
        : false,
    },
  });

  if (!document || !canReadDocument(document, session.user)) {
    return new Response("Document introuvable", { status: 404 });
  }
  if (wantsDownload && !canDownloadDocument(document, session.user)) {
    return new Response("Téléchargement non autorisé", { status: 403 });
  }

  const version = versionId ? document.versions?.[0] : null;
  if (versionId && !version) {
    return new Response("Version introuvable", { status: 404 });
  }

  const response = await streamStoredFile({
    url: version?.url ?? document.url,
    nom: document.nom,
    mimeType: version ? version.mimeType : document.mimeType,
    download: wantsDownload,
  });

  if (wantsDownload && response.ok) {
    await logAudit({
      userId: session.user.id,
      action: "document.downloaded",
      entityType: "Document",
      entityId: document.id,
      changes: versionId ? { versionId } : undefined,
    });
  }

  return response;
}
