import Link from "next/link";
import { notFound } from "next/navigation";
import { getAppSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BackLink } from "@/components/ui/back-link";
import { canReadAllActivities, visibleInstancesWhere } from "@/lib/activities/access";
import {
  CATEGORIE_LABELS,
  DISPLAY_STATUS_LABELS,
  DISPLAY_STATUS_TONES,
  PRIORITE_LABELS,
  PRIORITE_TONES,
  describeSchedule,
  displayStatus,
} from "@/lib/activities/status";
import { formatCivilDate, formatLomeDateTime } from "@/lib/activities/time";

export default async function ActivityInstancePage({ params }: { params: Promise<{ instanceId: string }> }) {
  const { instanceId } = await params;
  const session = await getAppSession();
  const user = session!.user;

  const instance = await prisma.activityInstance.findFirst({
    where: { AND: [{ id: instanceId }, visibleInstancesWhere(user)] },
    include: {
      template: { include: { department: { select: { name: true } } } },
      schedule: true,
      responsable: { select: { name: true } },
      superviseur: { select: { name: true } },
    },
  });
  if (!instance) notFound();

  const status = displayStatus(instance);
  const t = instance.template;

  return (
    <div className="space-y-6">
      <BackLink href="/activites/mes-activites" label="Retour à mes activités" />
      <div className="space-y-2">
        <p className="font-mono text-xs text-muted-foreground">{t.code}</p>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-semibold">{t.intitule}</h2>
          <Badge variant={DISPLAY_STATUS_TONES[status]}>{DISPLAY_STATUS_LABELS[status]}</Badge>
          <Badge variant={PRIORITE_TONES[instance.priorite]}>{PRIORITE_LABELS[instance.priorite]}</Badge>
        </div>
        {canReadAllActivities(user) && (
          <Link href={`/activites/bibliotheque/${t.id}`} className="text-sm text-primary hover:underline">
            Voir le modèle et ses programmations
          </Link>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Procédure</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <p className="whitespace-pre-wrap">{t.description || "Aucune procédure renseignée."}</p>
              {t.livrables && (
                <div>
                  <p className="font-medium">Livrables attendus</p>
                  <p className="whitespace-pre-wrap text-muted-foreground">{t.livrables}</p>
                </div>
              )}
              {t.indicateurs && (
                <div>
                  <p className="font-medium">Indicateurs / critères de réussite</p>
                  <p className="whitespace-pre-wrap text-muted-foreground">{t.indicateurs}</p>
                </div>
              )}
              {t.circuitValidation && (
                <div>
                  <p className="font-medium">Contrôle</p>
                  <p className="whitespace-pre-wrap text-muted-foreground">{t.circuitValidation}</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Détails</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <Info label="Date prévue" value={formatCivilDate(instance.datePrevue, { dateStyle: "full" })} />
            {instance.reportee && <p className="text-xs text-muted-foreground">Reportée au prochain jour ouvré.</p>}
            <Info label="Début" value={formatLomeDateTime(instance.debutLe)} />
            <Info label="Échéance" value={formatLomeDateTime(instance.echeanceLe)} />
            <Info label="Responsable" value={instance.responsable.name} />
            <Info label="Superviseur" value={instance.superviseur?.name ?? "—"} />
            <Info label="Catégorie" value={CATEGORIE_LABELS[t.categorie]} />
            <Info label="Département" value={t.department?.name ?? "—"} />
            {instance.schedule && <Info label="Programmation" value={describeSchedule(instance.schedule)} />}
            {instance.motifAnnulation && <Info label="Motif d'annulation" value={instance.motifAnnulation} />}
            <p className="text-xs text-muted-foreground">Heures affichées à l&apos;heure de Lomé.</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p>{value}</p>
    </div>
  );
}
