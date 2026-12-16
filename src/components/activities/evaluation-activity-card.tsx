import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatHours, formatRate } from "@/lib/activities/kpi";
import { objectiveRate } from "@/lib/activities/objectives";
import { formatLomeDate } from "@/lib/activities/time";
import type { EvaluationActivitySummary } from "@/lib/activities/evaluation-summary";

const MOTIF_LABELS: Record<string, string> = {
  EN_ATTENTE: "motif à examiner",
  ACCEPTE: "motif accepté",
  REFUSE: "motif refusé",
};

const MAX_ISSUES = 8;

/**
 * Activités récurrentes de la personne évaluée sur la période de l'évaluation.
 * À titre d'information pour l'évaluateur : n'entre dans aucune note.
 */
export function EvaluationActivityCard({
  summary,
  personName,
  reportHref,
  canOpenOccurrences,
}: {
  summary: EvaluationActivitySummary | null;
  personName: string;
  /** Lien vers les rapports filtrés (null si l'utilisateur n'y a pas accès). */
  reportHref: string | null;
  /** Les liens vers les occurrences ne sont proposés qu'à qui peut les ouvrir. */
  canOpenOccurrences: boolean;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Activités récurrentes de la période</CardTitle>
        <CardDescription>
          Pour information : ces chiffres n&apos;entrent pas dans le score. L&apos;évaluateur en tient compte s&apos;il le juge utile, en
          tenant compte des motifs acceptés.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {!summary ? (
          <p className="text-muted-foreground">Aucune activité récurrente confiée à {personName} sur cette période.</p>
        ) : (
          <>
            {summary.kpis.prevues > 0 && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Figure label="Échues sur la période" value={String(summary.kpis.echues)} detail={`${summary.kpis.prevues} prévue(s) au total`} />
                <Figure
                  label="Validées"
                  value={formatRate(summary.kpis.tauxRealisation)}
                  detail={`${summary.kpis.valideesEchues} sur ${summary.kpis.echues} échue(s)`}
                />
                <Figure
                  label="Soumises dans les délais"
                  value={formatRate(summary.kpis.tauxSoumissionDansLesDelais)}
                  detail={`${summary.kpis.soumisesDansLesDelais} sur ${summary.kpis.echues}`}
                />
                <Figure
                  label="En retard / non réalisées"
                  value={`${summary.kpis.enRetard} / ${summary.kpis.nonRealisees}`}
                  detail={summary.motifsAcceptes > 0 ? `dont ${summary.motifsAcceptes} motif(s) accepté(s)` : "aucun motif accepté"}
                  warn={summary.kpis.enRetard + summary.kpis.nonRealisees > 0}
                />
                <Figure label="Corrections demandées" value={String(summary.correctionsDemandees)} detail="par le superviseur" />
                <Figure label="Anomalies signalées" value={String(summary.anomalies)} detail="hors anomalies classées" warn={summary.anomalies > 0} />
                {summary.objectifs.evalues > 0 && (
                  <Figure
                    label="Objectifs mesurables atteints"
                    value={formatRate(objectiveRate(summary.objectifs))}
                    detail={`${summary.objectifs.atteints} sur ${summary.objectifs.evalues}, activités validées`}
                    warn={summary.objectifs.atteints < summary.objectifs.evalues}
                  />
                )}
              </div>
            )}

            {summary.issues.length > 0 && (
              <div className="space-y-1.5">
                <p className="font-medium">Retards et non-réalisations</p>
                <ul className="divide-y rounded-md border">
                  {summary.issues.slice(0, MAX_ISSUES).map((i) => (
                    <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                      <span className="min-w-0">
                        <span className="font-mono text-xs text-muted-foreground">{i.code}</span>{" "}
                        {canOpenOccurrences ? (
                          <Link href={`/activites/occurrences/${i.id}`} className="hover:underline">
                            {i.intitule}
                          </Link>
                        ) : (
                          i.intitule
                        )}
                        <span className="text-xs text-muted-foreground"> · échéance {formatLomeDate(i.echeanceLe)}</span>
                      </span>
                      <span className="flex shrink-0 gap-1">
                        <Badge variant={i.nature === "NON_REALISEE" ? "secondary" : "destructive"}>
                          {i.nature === "NON_REALISEE" ? "Non réalisée" : "En retard"}
                        </Badge>
                        {i.motifStatut && <Badge variant="outline">{MOTIF_LABELS[i.motifStatut]}</Badge>}
                      </span>
                    </li>
                  ))}
                </ul>
                {summary.issues.length > MAX_ISSUES && (
                  <p className="text-xs text-muted-foreground">Et {summary.issues.length - MAX_ISSUES} autre(s).</p>
                )}
              </div>
            )}

            {summary.parCategorie.length > 1 && (
              <div className="space-y-1.5">
                <p className="font-medium">Par catégorie</p>
                <ul className="space-y-1">
                  {summary.parCategorie.map((g) => (
                    <li key={g.key} className="flex justify-between gap-2">
                      <span>{g.label}</span>
                      <span className="text-muted-foreground tabular-nums">
                        {g.kpis.echues} échue(s) · réalisation {formatRate(g.kpis.tauxRealisation)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {summary.supervision && (
              <div className="space-y-1.5 rounded-md border p-3">
                <p className="font-medium">En tant que superviseur</p>
                <p className="text-muted-foreground">
                  {summary.supervision.controles} soumission(s) à contrôler · délai moyen de décision{" "}
                  {formatHours(summary.supervision.delaiMoyenHeures)} · {summary.supervision.horsDelai} contrôle(s) au-delà du délai prévu
                </p>
              </div>
            )}

            {reportHref && (
              <Link href={reportHref} className="inline-block text-primary hover:underline">
                Voir le détail dans les rapports d&apos;activités
              </Link>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Figure({ label, value, detail, warn = false }: { label: string; value: string; detail: string; warn?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={warn ? "text-lg font-semibold tabular-nums text-destructive" : "text-lg font-semibold tabular-nums"}>{value}</p>
      <p className="text-xs text-muted-foreground">{detail}</p>
    </div>
  );
}
