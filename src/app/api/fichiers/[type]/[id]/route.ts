import type { NextRequest } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import {
  canDownloadAttachedFile,
  canReadAttachedFile,
  findAttachedFile,
  isAttachedFileType,
} from "@/lib/attached-files";
import { streamStoredFile } from "@/lib/file-proxy";

// Sert une piece jointe audit/gouvernance/processus (voir src/lib/attached-files.ts)
// en affichage, ou en telechargement (?telecharger=1) pour les ayants droit.

export async function GET(req: NextRequest, ctx: RouteContext<"/api/fichiers/[type]/[id]">) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return new Response("Non authentifié", { status: 401 });
  }

  const { type, id } = await ctx.params;
  if (!isAttachedFileType(type)) {
    return new Response("Fichier introuvable", { status: 404 });
  }
  const file = await findAttachedFile(type, id);
  if (!file || !canReadAttachedFile(type, file, session.user)) {
    return new Response("Fichier introuvable", { status: 404 });
  }

  const wantsDownload = req.nextUrl.searchParams.get("telecharger") === "1";
  if (wantsDownload && !canDownloadAttachedFile(type, file, session.user)) {
    return new Response("Téléchargement non autorisé", { status: 403 });
  }

  const response = await streamStoredFile({
    url: file.url,
    nom: file.nom,
    mimeType: file.mimeType,
    download: wantsDownload,
  });

  if (wantsDownload && response.ok) {
    await logAudit({
      userId: session.user.id,
      action: "attached_file.downloaded",
      entityType: type,
      entityId: file.id,
    });
  }

  return response;
}
