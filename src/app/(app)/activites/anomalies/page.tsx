import Link from "next/link";
import { redirect } from "next/navigation";
import { getAppSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { assigneeLabel, canReadAllActivities, visibleInstancesWhere } from "@/lib/activities/access";
import { ANOMALY_STATUT_LABELS, GRAVITE_LABELS } from "@/lib/activities/status";
import { formatLomeDateTime } from "@/lib/activities/time";

// Anomalies signalées par les contrôleurs / auditeurs sur les occurrences
// (cahier des charges §12), avec leur suite. Le traitement se fait depuis la
// fiche de l'occurrence.

const VUES = [
  { key: "ouvertes", label: "À traiter", statuts: ["OUVERTE", "EN_TRAITEMENT"] as const },
  { key: "cloturees", label: "Clôturées", statuts: ["RESOLUE", "CLASSEE"] as const },
];

export default async function ActivityAnomaliesPage({ searchParams }: { searchParams: Promise<{ vue?: string }> }) {
  const { vue } = await searchParams;
  const session = await getAppSession();
  const user = session!.user;
  if (!canReadAllActivities(user)) redirect("/activites/mes-activites");

  const current = VUES.find((v) => v.key === vue) ?? VUES[0];
  const visible: Prisma.ActivityAnomalyWhereInput = { instance: visibleInstancesWhere(user) };
  const [counts, anomalies] = await Promise.all([
    Promise.all(VUES.map((v) => prisma.activityAnomaly.count({ where: { ...visible, statut: { in: [...v.statuts] } } }))),
    prisma.activityAnomaly.findMany({
      where: { ...visible, statut: { in: [...current.statuts] } },
      include: {
        signalePar: { select: { name: true } },
        traitePar: { select: { name: true } },
        instance: {
          select: {
            id: true,
            echeanceLe: true,
            responsable: { select: { name: true } },
            equipe: { select: { nom: true } },
            template: { select: { code: true, intitule: true } },
          },
        },
      },
      orderBy: [{ createdAt: "desc" }],
      take: 200,
    }),
  ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {VUES.map((v, i) => (
          <Link
            key={v.key}
            href={`/activites/anomalies?vue=${v.key}`}
            className={cn(
              "rounded-full border px-3 py-1 text-sm transition-colors",
              v.key === current.key ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
            )}
          >
            {v.label} <span className="ml-1 tabular-nums opacity-80">{counts[i]}</span>
          </Link>
        ))}
      </div>
      {anomalies.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucune anomalie dans cette catégorie.</p>
      ) : (
        <ul className="divide-y rounded-md border">
          {anomalies.map((a) => (
            <li key={a.id}>
              <Link href={`/activites/occurrences/${a.instance.id}`} className="block space-y-1 px-3 py-2.5 hover:bg-muted/50">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="truncate text-sm font-medium">
                    <span className="mr-2 font-mono text-xs text-muted-foreground">{a.instance.template.code}</span>
                    {a.instance.template.intitule}
                  </p>
                  <div className="flex gap-1.5">
                    <Badge variant={a.gravite === "CRITIQUE" ? "destructive" : a.gravite === "MAJEURE" ? "warning" : "secondary"}>
                      {GRAVITE_LABELS[a.gravite]}
                    </Badge>
                    <Badge variant={a.statut === "RESOLUE" ? "success" : a.statut === "CLASSEE" ? "outline" : "info"}>
                      {ANOMALY_STATUT_LABELS[a.statut]}
                    </Badge>
                  </div>
                </div>
                <p className="line-clamp-2 text-sm">{a.description}</p>
                <p className="text-xs text-muted-foreground">
                  Signalée par {a.signalePar.name} le {formatLomeDateTime(a.createdAt)} · {assigneeLabel(a.instance)} · échéance{" "}
                  {formatLomeDateTime(a.instance.echeanceLe)}
                  {a.reponse ? ` · suite : ${a.reponse}` : ""}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
