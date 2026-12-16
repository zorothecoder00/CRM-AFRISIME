import { notFound } from "next/navigation";
import Link from "next/link";
import { getAppSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toneForAdminRequestStatus } from "@/lib/status-tone";
import { AdminRequestDecisionActions } from "@/components/admin-requests/admin-request-decision-actions";
import { getOrganizationDevise } from "@/lib/currency";
import { BackLink } from "@/components/ui/back-link";

const TYPE_LABELS: Record<string, string> = {
  ACHAT: "Achat",
  MISSION: "Mission",
  DECAISSEMENT: "Décaissement",
  MATERIEL: "Matériel",
  AUTORISATION: "Autorisation",
  RECRUTEMENT: "Recrutement",
  AUTRE: "Autre",
};

const STATUS_LABELS: Record<string, string> = {
  EN_ATTENTE: "En attente",
  APPROUVEE: "Approuvée",
  REJETEE: "Rejetée",
};

export default async function AdminRequestDetailPage({
  params,
}: {
  params: Promise<{ requestId: string }>;
}) {
  const { requestId } = await params;
  const session = await getAppSession();
  const devise = await getOrganizationDevise();
  // Une etape sans libelle (chaine vide saisie dans le circuit) doit
  // retomber sur le libelle du role approbateur, pas s'afficher vide.
  const roleLabels = new Map((await prisma.role.findMany({ select: { key: true, label: true } })).map((r) => [r.key as string, r.label]));

  const request = await prisma.adminRequest.findUnique({
    where: { id: requestId },
    include: {
      demandeur: true,
      department: true,
      task: true,
      activityInstance: { select: { id: true, template: { select: { code: true, intitule: true } } } },
      validationRun: {
        include: {
          workflow: { include: { steps: { orderBy: { ordre: "asc" } } } },
          approvals: { include: { approver: true, step: true } },
        },
      },
    },
  });

  if (!request) {
    notFound();
  }

  const isCurrentApprover =
    request.validationRun?.statut === "EN_COURS" &&
    request.validationRun.workflow.steps.find((s) => s.ordre === request.validationRun!.currentOrdre)
      ?.approverRole === session!.user.roleKey;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <BackLink href="/demandes" label="Retour aux demandes" />
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold">{request.titre}</h1>
            <Badge variant={toneForAdminRequestStatus(request.statut)}>{STATUS_LABELS[request.statut]}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {TYPE_LABELS[request.type]} · Demandé par {request.demandeur.name}
          </p>
          {request.activityInstance && (
            <p className="text-sm text-muted-foreground">
              Créée depuis l&apos;activité{" "}
              <Link href={`/activites/occurrences/${request.activityInstance.id}`} className="text-primary hover:underline">
                {request.activityInstance.template.code} — {request.activityInstance.template.intitule}
              </Link>
            </p>
          )}
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Informations</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 text-sm md:grid-cols-2">
            <Info label="Montant estimé" value={request.montant ? `${Number(request.montant).toLocaleString("fr-FR")} ${devise}` : "—"} />
            <Info label="Département" value={request.department?.name ?? "—"} />
            <Info label="Date de début" value={request.dateDebut ? request.dateDebut.toLocaleDateString("fr-FR") : "—"} />
            <Info label="Date de fin" value={request.dateFin ? request.dateFin.toLocaleDateString("fr-FR") : "—"} />
          </CardContent>
          {request.description && (
            <CardContent className="pt-0 text-sm text-muted-foreground">{request.description}</CardContent>
          )}
          {request.task && (
            <CardContent className="pt-0 text-sm">
              <Link href={`/taches/${request.task.id}`} className="text-primary hover:underline">
                Mission créée : {request.task.titre}
              </Link>
            </CardContent>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Circuit de validation</CardTitle>
          </CardHeader>
          <CardContent>
            <AdminRequestDecisionActions
              requestId={request.id}
              statut={request.statut}
              isCurrentApprover={!!isCurrentApprover}
              steps={
                request.validationRun?.workflow.steps.map((step) => {
                  const approval = request.validationRun!.approvals.find((a) => a.stepId === step.id);
                  return {
                    ordre: step.ordre,
                    label: step.label || roleLabels.get(step.approverRole) || step.approverRole,
                    statut: approval?.statut ?? "EN_ATTENTE",
                    approverName: approval?.approver?.name ?? null,
                    isCurrent: step.ordre === request.validationRun!.currentOrdre,
                  };
                }) ?? []
              }
            />
          </CardContent>
        </Card>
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
