import type { NextRequest } from "next/server";
import { getPortalSession } from "@/lib/portal-auth";
import { findPortalDocument } from "@/lib/portal-document-access";
import { streamStoredFile } from "@/lib/file-proxy";

// Sert un document au portail externe (session portail, pas NextAuth) selon
// les regles de src/lib/portal-document-access.ts : affichage seul, sauf pour
// les fichiers deposes par le contact lui-meme.

export async function GET(req: NextRequest, ctx: RouteContext<"/api/portail/documents/[documentId]/fichier">) {
  const session = await getPortalSession();
  if (!session) {
    return new Response("Non authentifié", { status: 401 });
  }

  const { documentId } = await ctx.params;
  const doc = await findPortalDocument(session.contactId, documentId);
  if (!doc) {
    return new Response("Document introuvable", { status: 404 });
  }

  const wantsDownload = req.nextUrl.searchParams.get("telecharger") === "1";
  if (wantsDownload && !doc.canDownload) {
    return new Response("Téléchargement non autorisé", { status: 403 });
  }

  return streamStoredFile({ url: doc.url, nom: doc.nom, mimeType: doc.mimeType, download: wantsDownload });
}
