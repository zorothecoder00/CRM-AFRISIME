import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getPortalSession } from "@/lib/portal-auth";
import { findPortalDocument } from "@/lib/portal-document-access";
import { portalLabelForContactType } from "@/lib/contact-portal-label";
import { computePortalNavVisibility } from "@/lib/portal-nav-visibility";
import { PortalShell } from "@/components/portal/portal-shell";
import { Card, CardContent } from "@/components/ui/card";
import { BackLink } from "@/components/ui/back-link";
import { DocumentViewer } from "@/components/documents/document-viewer";

// Consultation d'un document depuis le portail externe, dans le portail, avec
// les memes droits que la route qui sert le fichier.

export default async function PortalDocumentPage({ params }: { params: Promise<{ documentId: string }> }) {
  const { documentId } = await params;
  const session = await getPortalSession();
  if (!session) redirect("/portail/connexion");

  const contact = await prisma.crmContact.findUnique({
    where: { id: session.contactId },
    include: { organization: true },
  });
  if (!contact) redirect("/portail/connexion");

  const doc = await findPortalDocument(contact.id, documentId);
  if (!doc) notFound();

  const visibility = await computePortalNavVisibility(contact.id);

  return (
    <PortalShell
      name={`${contact.prenom} ${contact.nom}`}
      email={session.email}
      label={portalLabelForContactType(contact.type, contact.organization?.type)}
      visibility={visibility}
    >
      <BackLink href={doc.backHref} label={doc.backLabel} />
      <div>
        <h1 className="text-2xl font-semibold break-words">{doc.nom}</h1>
        <p className="text-sm text-muted-foreground">Ajouté le {doc.createdAt.toLocaleDateString("fr-FR")}</p>
      </div>
      <Card>
        <CardContent className="pt-6">
          <DocumentViewer
            fileHref={`/api/portail/documents/${doc.id}/fichier`}
            nom={doc.nom}
            url={doc.url}
            mimeType={doc.mimeType}
            canDownload={doc.canDownload}
          />
        </CardContent>
      </Card>
    </PortalShell>
  );
}
