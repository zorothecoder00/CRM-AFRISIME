import { notFound } from "next/navigation";
import { getAppSession } from "@/lib/auth";
import {
  canDownloadAttachedFile,
  canReadAttachedFile,
  findAttachedFile,
  isAttachedFileType,
} from "@/lib/attached-files";
import { Card, CardContent } from "@/components/ui/card";
import { BackLink } from "@/components/ui/back-link";
import { DocumentViewer } from "@/components/documents/document-viewer";

// Consultation d'une piece jointe audit/gouvernance/processus dans
// l'application, avec les memes droits que la route qui sert le fichier.

export default async function AttachedFilePage({ params }: { params: Promise<{ type: string; id: string }> }) {
  const { type, id } = await params;
  const session = await getAppSession();

  if (!isAttachedFileType(type)) {
    notFound();
  }
  const file = await findAttachedFile(type, id);
  if (!file || !canReadAttachedFile(type, file, session!.user)) {
    notFound();
  }

  return (
    <div className="space-y-6">
      <BackLink href={file.backHref} label={file.backLabel} />
      <div>
        <h1 className="text-2xl font-semibold break-words">{file.nom}</h1>
        <p className="text-sm text-muted-foreground">
          Déposé par {file.uploadedByName} le {file.createdAt.toLocaleDateString("fr-FR")}
        </p>
      </div>
      <Card>
        <CardContent className="pt-6">
          <DocumentViewer
            fileHref={`/api/fichiers/${type}/${file.id}`}
            nom={file.nom}
            url={file.url}
            mimeType={file.mimeType}
            canDownload={canDownloadAttachedFile(type, file, session!.user)}
          />
        </CardContent>
      </Card>
    </div>
  );
}
