import { notFound } from "next/navigation";
import Link from "next/link";
import { getAppSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PERMISSIONS } from "@/lib/permissions";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AddVersionForm } from "@/components/documents/add-version-form";
import { DocumentAccessManager } from "@/components/documents/document-access-manager";
import { DocumentSignatureForm } from "@/components/documents/document-signature-form";
import { DocumentArchiveButton } from "@/components/documents/document-archive-button";
import { DocumentFolderSelect } from "@/components/documents/document-folder-select";
import { folderPathOptions } from "@/lib/document-folders";
import { DocumentPartageExterneToggle } from "@/components/documents/document-partage-externe-toggle";
import { RequestExternalValidationButton } from "@/components/documents/request-external-validation-button";
import { DocumentVersionValidationToggle } from "@/components/documents/document-version-validation-toggle";
import { documentUploaderName } from "@/lib/document-uploader";
import { getTagsFor } from "@/lib/tags";
import { EntityTagsEditor } from "@/components/tags/entity-tags-editor";
import { DeleteToTrashButton } from "@/components/trash/delete-to-trash-button";
import { TrashItemActions } from "@/components/trash/trash-item-actions";
import { BackLink } from "@/components/ui/back-link";
import { DocumentViewer } from "@/components/documents/document-viewer";
import { canDownloadDocument, canReadDocument } from "@/lib/document-access";

const VALIDATION_LABELS: Record<string, string> = {
  NON_REQUISE: "Non requise",
  EN_ATTENTE: "En attente de validation client",
  VALIDE: "Validé par le client",
  REJETE: "Rejeté par le client",
};

const TYPE_LABELS: Record<string, string> = {
  CONTRAT: "Contrat",
  RAPPORT: "Rapport",
  FACTURE: "Facture",
  PROCES_VERBAL: "Procès-verbal",
  LIVRABLE: "Livrable",
  MODELE: "Modèle",
  AUTRE: "Autre",
};

export default async function DocumentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ documentId: string }>;
  searchParams: Promise<{ version?: string }>;
}) {
  const { documentId } = await params;
  const { version: requestedVersionId } = await searchParams;
  const session = await getAppSession();

  const document = await prisma.document.findUnique({
    where: { id: documentId },
    include: {
      project: true,
      folder: true,
      department: { select: { name: true } },
      task: true,
      meeting: true,
      uploadedBy: true,
      uploadedByContact: true,
      archivedBy: true,
      versions: { include: { createdBy: true, valideur: true }, orderBy: { createdAt: "desc" } },
      accessGrants: { include: { user: true } },
    },
  });

  if (!document) {
    notFound();
  }

  // Controle d'acces par document (cahier des charges §10) — memes regles que
  // la route qui sert le fichier (src/lib/document-access.ts).
  if (!canReadDocument(document, session!.user)) {
    notFound();
  }
  const canDownload = canDownloadDocument(document, session!.user);
  // Version consultee : la version demandee si elle existe, sinon la courante.
  const viewedVersionIndex = requestedVersionId
    ? document.versions.findIndex((v) => v.id === requestedVersionId)
    : -1;
  const viewedVersion = viewedVersionIndex > 0 ? document.versions[viewedVersionIndex] : null;

  const canManageAccess = session!.user.permissions.includes(PERMISSIONS.DOCUMENT_UPDATE);
  const canDeleteDocument = session!.user.permissions.includes(PERMISSIONS.DOCUMENT_DELETE);
  const allUsers = canManageAccess
    ? await prisma.user.findMany({ where: { isActive: true }, orderBy: { name: "asc" } })
    : [];
  const tags = await getTagsFor("Document", document.id);
  // Dossiers du meme espace que le document (son projet, ou les dossiers
  // libres pour un document libre) — proposes pour l'y ranger ou l'en retirer.
  const folderOptions = canManageAccess
    ? folderPathOptions(
        await prisma.documentFolder.findMany({
          where: { projectId: document.projectId },
          select: { id: true, nom: true, parentId: true },
        })
      )
    : [];

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <BackLink href="/documents" label="Retour aux documents" />
        {document.deletedAt && (
          <div className="flex items-center justify-between rounded-md border border-destructive/40 bg-destructive/5 p-3">
            <p className="text-sm text-destructive">Ce document a été supprimé et se trouve dans la corbeille.</p>
            {canDeleteDocument && <TrashItemActions entityType="Document" id={document.id} canPurge={false} />}
          </div>
        )}
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold">{document.nom}</h1>
            <Badge variant="secondary">{TYPE_LABELS[document.type]}</Badge>
            {canDeleteDocument && !document.deletedAt && <DeleteToTrashButton entityType="Document" id={document.id} />}
            {document.validationExterne !== "NON_REQUISE" && (
              <Badge
                variant={
                  document.validationExterne === "VALIDE"
                    ? "success"
                    : document.validationExterne === "REJETE"
                      ? "destructive"
                      : "warning"
                }
              >
                {VALIDATION_LABELS[document.validationExterne]}
              </Badge>
            )}
            {document.estArchive && <Badge variant="outline">Archivé</Badge>}
          </div>
          {document.project ? (
            <Link href={`/projets/${document.project.id}`} className="text-sm text-muted-foreground hover:underline">
              {document.project.nom}
            </Link>
          ) : (
            <Link href="/documents?libres=1" className="text-sm text-muted-foreground hover:underline">
              Document libre (sans projet)
            </Link>
          )}
          {document.folder && (
            <span className="text-sm text-muted-foreground"> · {document.folder.nom}</span>
          )}
          {document.department && (
            <span className="text-sm text-muted-foreground"> · Envoyé au département {document.department.name}</span>
          )}
          <div className="mt-2">
            <EntityTagsEditor entityType="Document" entityId={document.id} initialTags={tags} canManage={canManageAccess} />
          </div>
        </div>

        {document.description && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Description</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm">{document.description}</p>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Aperçu</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {viewedVersion && (
              <p className="text-sm text-muted-foreground">
                Version {document.versions.length - viewedVersionIndex} du{" "}
                {new Date(viewedVersion.createdAt).toLocaleString("fr-FR")} —{" "}
                <Link href={`/documents/${document.id}`} className="text-primary hover:underline">
                  revenir à la version actuelle
                </Link>
              </p>
            )}
            <DocumentViewer
              fileHref={
                viewedVersion
                  ? `/api/documents/${document.id}/fichier?version=${encodeURIComponent(viewedVersion.id)}`
                  : `/api/documents/${document.id}/fichier`
              }
              nom={document.nom}
              url={viewedVersion?.url ?? document.url}
              mimeType={viewedVersion ? viewedVersion.mimeType : document.mimeType}
              canDownload={canDownload}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Historique des modifications</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <ul className="space-y-2">
              {document.versions.map((v, i) => (
                <li key={v.id} className="rounded-md border p-2 text-sm">
                  <div className="flex items-center justify-between">
                    <Badge variant={i === 0 ? "secondary" : "outline"}>
                      {i === 0 ? "Version actuelle" : `Version ${document.versions.length - i}`}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {v.createdBy.name} · {new Date(v.createdAt).toLocaleString("fr-FR")}
                    </span>
                  </div>
                  {i === viewedVersionIndex || (i === 0 && !viewedVersion) ? (
                    <span className="text-muted-foreground">Affichée ci-dessus</span>
                  ) : (
                    <Link
                      href={i === 0 ? `/documents/${document.id}` : `/documents/${document.id}?version=${v.id}`}
                      className="text-primary hover:underline"
                    >
                      Consulter cette version
                    </Link>
                  )}
                  {v.note && <p className="mt-1 text-muted-foreground">{v.note}</p>}
                  <div className="mt-1.5">
                    <DocumentVersionValidationToggle
                      versionId={v.id}
                      validation={{
                        valide: v.valide,
                        valideurName: v.valideur?.name ?? null,
                        valideLe: v.valideLe ? v.valideLe.toISOString() : null,
                      }}
                      canManage={canManageAccess}
                    />
                  </div>
                </li>
              ))}
            </ul>
            <AddVersionForm documentId={document.id} />
          </CardContent>
        </Card>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Détails</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <Info label="Ajouté par" value={documentUploaderName(document)} />
            <Info label="Ajouté le" value={new Date(document.createdAt).toLocaleDateString("fr-FR")} />
            {canManageAccess ? (
              <div className="space-y-1">
                <div className="text-xs text-muted-foreground">Dossier</div>
                {folderOptions.length > 0 ? (
                  <DocumentFolderSelect documentId={document.id} folderId={document.folderId} folders={folderOptions} />
                ) : (
                  <p className="text-muted-foreground">
                    Aucun dossier {document.projectId ? "dans ce projet" : "de documents libres"} pour le moment.
                  </p>
                )}
              </div>
            ) : (
              document.folder && <Info label="Dossier" value={document.folder.nom} />
            )}
            {document.task && (
              <div>
                <div className="text-xs text-muted-foreground">Tâche liée</div>
                <Link href={`/taches/${document.task.id}`} className="font-medium text-primary hover:underline">
                  {document.task.titre}
                </Link>
              </div>
            )}
            {document.meeting && (
              <div>
                <div className="text-xs text-muted-foreground">Réunion liée</div>
                <Link href={`/reunions/${document.meeting.id}`} className="font-medium text-primary hover:underline">
                  {document.meeting.titre}
                </Link>
              </div>
            )}
          </CardContent>
        </Card>

        {canManageAccess && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Suivi documentaire</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {document.type === "CONTRAT" && (
                <DocumentSignatureForm
                  documentId={document.id}
                  initialStatut={document.statutSignature}
                  initialDateSignature={document.dateSignature ? document.dateSignature.toISOString().slice(0, 10) : null}
                />
              )}
              <div>
                {document.estArchive && (
                  <p className="mb-2 text-xs text-muted-foreground">
                    Archivé le {document.dateArchivage?.toLocaleDateString("fr-FR")}
                    {document.archivedBy && ` par ${document.archivedBy.name}`}
                  </p>
                )}
                <DocumentArchiveButton documentId={document.id} isArchived={document.estArchive} />
              </div>
              <div className="border-t pt-3">
                <p className="mb-2 text-xs text-muted-foreground">
                  Visibilité dans le portail externe — non partagé par défaut.
                </p>
                <DocumentPartageExterneToggle documentId={document.id} partageExterne={document.partageExterne} />
              </div>
              {document.task?.externalContactId && (
                <div className="space-y-1 border-t pt-3">
                  <div className="text-xs text-muted-foreground">Validation par le partenaire externe</div>
                  <p className="text-sm font-medium">{VALIDATION_LABELS[document.validationExterne]}</p>
                  {document.commentaireValidationExterne && (
                    <p className="text-sm text-muted-foreground">
                      « {document.commentaireValidationExterne} »
                    </p>
                  )}
                  {document.validationExterne === "NON_REQUISE" && (
                    <RequestExternalValidationButton documentId={document.id} />
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {canManageAccess && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Contrôle d&apos;accès</CardTitle>
            </CardHeader>
            <CardContent>
              <DocumentAccessManager
                documentId={document.id}
                users={allUsers.map((u) => ({ id: u.id, label: u.name }))}
                grantedUsers={document.accessGrants.map((g) => ({ id: g.user.id, label: g.user.name }))}
              />
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-medium">{value}</div>
    </div>
  );
}
