import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircle2, Clock3, FileSpreadsheet, FileText, Gauge, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getAppSession } from "@/lib/auth";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, type CardAccent } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { ActivityFiltersBar } from "@/components/activities/activity-filters";
import { canExportActivities, canReadAllActivities } from "@/lib/activities/access";
import { formatRate } from "@/lib/activities/kpi";
import { filtersToSearchParams, loadFilterOptions, parseActivityFilters, resolvePeriod } from "@/lib/activities/reporting";
import { formatLomeDate } from "@/lib/activities/time";
import {
  ORDRE_DOMAINES,
  formatObjectif,
  formatValeur,
  loadConsolidated,
  loadPointDeVenteOptions,
  summarize,
  type ConsolidatedSeries,
} from "@/lib/activities/consolidated";

// Indicateurs consolidés (cahier des charges §10, « Rapport de gestion ») : les
// chiffres des autres modules tels que validés dans les activités récurrentes
// (src/lib/activities/consolidated.ts). Mêmes droits et même périmètre que le
// tableau de bord : la Direction voit tout, un responsable son département.

const shortDate = (d: Date) => formatLomeDate(d, { day: "2-digit", month: "2-digit" });

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return <span className="text-xs text-muted-foreground">—</span>;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const w = 96;
  const h = 24;
  const points = values
    .map((v, i) => {
      const x = 2 + (i * (w - 4)) / (values.length - 1);
      const y = max === min ? h / 2 : h - 3 - ((v - min) * (h - 6)) / (max - min);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg width={w} height={h} role="img" aria-label={`Évolution : ${values.join(", ")}`} className="text-primary">
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth={2} />
    </svg>
  );
}

function Objectif({ s }: { s: ConsolidatedSeries }) {
  const label = formatObjectif(s.last);
  if (!label) return <span className="text-muted-foreground">—</span>;
  if (s.last.objectifAtteint === null) return <span className="text-muted-foreground">{label}</span>;
  return (
    <span className={s.last.objectifAtteint ? "font-medium text-success" : "font-medium text-destructive"}>
      {label} {s.last.objectifAtteint ? "✓" : "✗"}
    </span>
  );
}

function EcartAfriges({ s }: { s: ConsolidatedSeries }) {
  const { valeur, valeurAfriges, unite } = s.last;
  if (valeurAfriges === null || valeur === null) return <span className="text-muted-foreground">non enregistré</span>;
  if (Math.abs(valeur - valeurAfriges) < 1e-9) return <span className="text-muted-foreground">aucun</span>;
  const diff = valeur - valeurAfriges;
  return (
    <span className="font-medium text-warning">
      AfriGes : {formatValeur(valeurAfriges, unite)} ({diff > 0 ? "+" : "−"}
      {formatValeur(Math.abs(diff), null)})
    </span>
  );
}

function domainAccent(list: ConsolidatedSeries[]): CardAccent {
  if (list.some((s) => s.last.objectifAtteint === false)) return "destructive";
  if (list.some((s) => s.perimee)) return "warning";
  if (list.some((s) => s.last.objectifAtteint)) return "success";
  return "none";
}

export default async function ConsolidatedIndicatorsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getAppSession();
  const user = session!.user;
  if (!canReadAllActivities(user)) redirect("/activites/mes-activites");

  const now = new Date();
  const filters = parseActivityFilters(await searchParams);
  const period = resolvePeriod(filters, now);
  const [series, options, pointsDeVente] = await Promise.all([
    loadConsolidated(filters, user, period, now),
    loadFilterOptions(),
    loadPointDeVenteOptions(),
  ]);
  const exportQuery = filtersToSearchParams(filters).toString();
  const k = summarize(series);

  const domaines = ORDRE_DOMAINES.map((d) => ({ domaine: d, list: series.filter((s) => s.domaine === d) })).filter((d) => d.list.length > 0);
  const horsObjectif = series.filter((s) => s.last.objectifAtteint === false);
  const perimees = [...new Map(series.filter((s) => s.perimee).map((s) => [s.templateId, s])).values()];

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
        <ActivityFiltersBar
          action="/activites/indicateurs"
          filters={filters}
          periodLabel={period.label}
          departments={options.departments}
          users={options.users}
          schedules={options.schedules}
          categories={options.categories}
          pointsDeVente={pointsDeVente}
        />
        {canExportActivities(user) && (
          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm">
              <a href={`/api/activites/indicateurs/export?${exportQuery}&format=excel`}>
                <FileSpreadsheet className="mr-1.5 h-4 w-4" />
                Excel
              </a>
            </Button>
            <Button asChild variant="outline" size="sm">
              <a href={`/api/activites/indicateurs/export?${exportQuery}&format=pdf`}>
                <FileText className="mr-1.5 h-4 w-4" />
                PDF
              </a>
            </Button>
          </div>
        )}
        </div>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Les chiffres des autres modules (AfriGes) tels que validés par les superviseurs dans les activités récurrentes : pour chaque
          indicateur, la dernière valeur contrôlée de la période, jamais le chiffre brut.
        </p>
      </div>

      {series.length === 0 ? (
        <Card>
          <CardContent className="space-y-1 py-6 text-center">
            <p className="font-medium">Aucun indicateur validé sur cette période.</p>
            <p className="text-sm text-muted-foreground">
              Un indicateur apparaît ici dès qu&apos;une activité dont une étape reprend un chiffre AfriGes est validée.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Indicateurs suivis" value={k.suivis} icon={Gauge} description={`dans ${k.domaines} domaine(s), ${k.activites} activité(s)`} />
            <StatCard
              label="Objectifs atteints"
              value={k.taux === null ? "—" : formatRate(k.taux)}
              icon={Target}
              tone="success"
              description={k.avecObjectif ? `${k.atteints} sur ${k.avecObjectif} indicateur(s) à objectif` : "aucun indicateur à objectif"}
            />
            <StatCard label="Hors objectif" value={k.horsObjectif} icon={CheckCircle2} tone={k.horsObjectif ? "danger" : "default"} description="à la dernière validation" />
            <StatCard
              label="Chiffres périmés"
              value={k.perimees}
              icon={Clock3}
              tone={k.perimees ? "warning" : "default"}
              description="contrôle suivant en retard : valeur ancienne"
            />
          </div>

          <section className="space-y-3">
            <h2 className="text-base font-semibold">Par domaine</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {domaines.map(({ domaine, list }) => {
                const evalues = list.filter((s) => s.last.objectifAtteint !== null);
                const atteints = evalues.filter((s) => s.last.objectifAtteint).length;
                const templates = [...new Map(list.map((s) => [s.templateId, s])).values()];
                return (
                  <Card key={domaine} accent={domainAccent(list)}>
                    <CardHeader className="flex flex-row items-start justify-between gap-2">
                      <CardTitle className="text-base">{domaine}</CardTitle>
                      {list.some((s) => s.perimee) ? (
                        <Badge variant="warning">Périmé</Badge>
                      ) : evalues.length > 0 ? (
                        <Badge variant={atteints === evalues.length ? "success" : "destructive"}>
                          {atteints} / {evalues.length} atteint{atteints > 1 ? "s" : ""}
                        </Badge>
                      ) : null}
                    </CardHeader>
                    <CardContent className="space-y-2">
                      {templates.map((t) => (
                        <Link key={t.templateId} href={`/activites/bibliotheque/${t.templateId}`} className="block text-xs text-primary hover:underline">
                          {t.templateIntitule}
                        </Link>
                      ))}
                      {list.slice(0, 4).map((s) => (
                        <div key={s.key} className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="min-w-0 text-muted-foreground">{s.label}</span>
                          <span className={s.last.objectifAtteint === false ? "shrink-0 font-semibold text-destructive" : "shrink-0 font-semibold"}>
                            {formatValeur(s.last.valeur as number, s.last.unite)}
                          </span>
                        </div>
                      ))}
                      {list.length > 4 && <p className="text-xs text-muted-foreground">+ {list.length - 4} autre(s) dans le tableau</p>}
                      {templates.map((t) =>
                        t.perimee ? (
                          <p key={`p-${t.templateId}`} className="text-xs text-warning">
                            Dernière occurrence validée : celle du {shortDate(t.last.echeanceLe)} ; celle du {shortDate(t.perimee.echeanceLe)} est en retard
                          </p>
                        ) : (
                          <p key={`v-${t.templateId}`} className="text-xs text-muted-foreground">
                            Validé le {t.last.valideLe ? shortDate(t.last.valideLe) : "—"}
                            {t.last.valideur ? ` par ${t.last.valideur}` : ""}
                          </p>
                        )
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </section>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
            <Card accent="primary">
              <CardHeader className="flex flex-row flex-wrap items-baseline justify-between gap-2">
                <CardTitle className="text-base">Indicateurs validés</CardTitle>
                <span className="text-xs text-muted-foreground">Évolution : {`jusqu'à`} 6 dernières validations</span>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] text-sm">
                    <thead>
                      <tr className="border-b text-left text-xs text-muted-foreground">
                        <th scope="col" className="py-2 pr-3 font-medium">Indicateur</th>
                        <th scope="col" className="py-2 pr-3 font-medium">Domaine</th>
                        <th scope="col" className="py-2 pr-3 text-right font-medium">Valeur validée</th>
                        <th scope="col" className="py-2 pr-3 font-medium">Objectif</th>
                        <th scope="col" className="py-2 pr-3 font-medium">Évolution</th>
                        <th scope="col" className="py-2 pr-3 font-medium">Écart avec AfriGes</th>
                        <th scope="col" className="py-2 font-medium">Validé le</th>
                      </tr>
                    </thead>
                    <tbody>
                      {series.map((s) => (
                        <tr key={s.key} className="border-b last:border-0">
                          <th scope="row" className="py-2 pr-3 text-left font-medium">
                            <Link href={`/activites/occurrences/${s.last.instanceId}`} className="hover:underline">
                              {s.label}
                            </Link>
                            <span className="block text-xs font-normal text-muted-foreground">{s.templateIntitule}</span>
                          </th>
                          <td className="py-2 pr-3">{s.domaine}</td>
                          <td className={s.last.objectifAtteint === false ? "py-2 pr-3 text-right font-semibold text-destructive tabular-nums" : "py-2 pr-3 text-right font-semibold tabular-nums"}>
                            {formatValeur(s.last.valeur as number, s.last.unite)}
                          </td>
                          <td className="py-2 pr-3">
                            <Objectif s={s} />
                          </td>
                          <td className="py-2 pr-3">
                            <Sparkline values={s.evolution} />
                          </td>
                          <td className="py-2 pr-3">
                            <EcartAfriges s={s} />
                          </td>
                          <td className="py-2">
                            {s.perimee ? (
                              <span className="font-medium text-warning">{shortDate(s.last.echeanceLe)} · périmé</span>
                            ) : (
                              <span className="text-muted-foreground">{s.last.valideLe ? shortDate(s.last.valideLe) : "—"}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-muted-foreground">
                  Écart avec AfriGes : la valeur validée diffère du chiffre qu&apos;AfriGes proposait au moment de la soumission (le collaborateur
                  l&apos;a corrigé). « Non enregistré » : soumission antérieure à ce suivi, ou AfriGes injoignable ce jour-là.
                </p>
              </CardContent>
            </Card>

            <div className="space-y-4">
              <Card accent={horsObjectif.length ? "destructive" : "none"}>
                <CardHeader>
                  <CardTitle className="text-base">Hors objectif à traiter</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {horsObjectif.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Tous les objectifs sont atteints à la dernière validation.</p>
                  ) : (
                    horsObjectif.map((s) => (
                      <div key={s.key} className="space-y-0.5 text-sm">
                        <Link href={`/activites/occurrences/${s.last.instanceId}`} className="font-medium text-primary hover:underline">
                          {s.label} : {formatValeur(s.last.valeur as number, s.last.unite)}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          {s.domaine} · objectif {formatObjectif(s.last)} ·{" "}
                          {s.manquesDeSuite > 1
                            ? `manqué ${s.manquesDeSuite} fois de suite (${s.manques} sur les ${s.evalues} dernières)`
                            : `manqué ${s.manques} fois sur les ${s.evalues} dernières`}
                        </p>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
              <Card accent={perimees.length ? "warning" : "none"}>
                <CardHeader>
                  <CardTitle className="text-base">Chiffres périmés</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {perimees.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Aucun contrôle en retard : les chiffres sont à jour.</p>
                  ) : (
                    perimees.map((s) => (
                      <div key={s.templateId} className="space-y-0.5 text-sm">
                        <Link href={`/activites/occurrences/${s.perimee!.instanceId}`} className="font-medium text-primary hover:underline">
                          {s.templateIntitule}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          Dernière occurrence validée : celle du {shortDate(s.last.echeanceLe)} ; celle du {shortDate(s.perimee!.echeanceLe)} est en
                          retard. Les chiffres affichés datent donc du {shortDate(s.last.echeanceLe)}.
                        </p>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Règle de calcul</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground">
                    Chaque chiffre est la valeur saisie dans une étape d&apos;activité puis validée par le superviseur, pour la période et le
                    périmètre choisis. Une activité non validée ne compte pas ; une activité en retard rend ses chiffres périmés.
                  </p>
                </CardContent>
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
