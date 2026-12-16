import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ProgressBar } from "@/components/objectives/progress-bar";
import { formatRate } from "@/lib/activities/kpi";
import type { ActivitiesWidgetData } from "@/lib/activities/dashboard-summary";

const MAX_DEPARTMENTS = 5;

/** Indicateurs des activités récurrentes du mois (module Activités récurrentes). */
export function ActivitiesWidget({ data }: { data: ActivitiesWidgetData }) {
  const k = data.kpis;
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-base">Activités récurrentes</CardTitle>
        <span className="text-xs text-muted-foreground first-letter:uppercase">{data.periodLabel}</span>
      </CardHeader>
      <CardContent className="space-y-4">
        {k.prevues === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune activité prévue ce mois-ci.</p>
        ) : (
          <>
            <div className="space-y-1.5">
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-semibold">{formatRate(k.tauxRealisation)}</span>
                <span className="text-sm text-muted-foreground">
                  réalisées ({k.valideesEchues} validées sur {k.echues} échues)
                </span>
              </div>
              <ProgressBar value={k.tauxRealisation ?? 0} />
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
              <Figure label="Dans les délais" value={formatRate(k.tauxSoumissionDansLesDelais)} />
              <Figure label="En retard" value={String(k.enRetard)} warn={k.enRetard > 0} />
              <Figure label="Non réalisées" value={String(k.nonRealisees)} warn={k.nonRealisees > 0} />
              <Figure
                label="À valider"
                value={String(k.enAttenteValidation)}
                detail={k.retardsValidation > 0 ? `${k.retardsValidation} en retard` : undefined}
                warn={k.retardsValidation > 0}
              />
              <Figure label="Anomalies ouvertes" value={String(data.anomaliesOuvertes)} warn={data.anomaliesOuvertes > 0} />
              <Figure label="À faire / en cours" value={`${k.aFaire} / ${k.enCours}`} />
            </div>
            {data.parDepartement.length > 1 && (
              <ul className="space-y-1 border-t pt-3 text-sm">
                {data.parDepartement.slice(0, MAX_DEPARTMENTS).map((g) => (
                  <li key={g.key} className="flex justify-between gap-2">
                    <span className="truncate">{g.label}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {formatRate(g.kpis.tauxRealisation)} · {g.kpis.enRetard} en retard
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        <Link href="/activites/tableau-de-bord" className="inline-block text-sm text-primary hover:underline">
          Tableau de bord des activités
        </Link>
      </CardContent>
    </Card>
  );
}

function Figure({ label, value, detail, warn = false }: { label: string; value: string; detail?: string; warn?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={warn ? "text-lg font-semibold tabular-nums text-destructive" : "text-lg font-semibold tabular-nums"}>{value}</p>
      {detail && <p className="text-xs text-destructive">{detail}</p>}
    </div>
  );
}
