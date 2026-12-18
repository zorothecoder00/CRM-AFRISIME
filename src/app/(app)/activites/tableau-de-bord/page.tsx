import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AlertTriangle,
  CalendarCheck,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Hourglass,
  PlayCircle,
} from "lucide-react";
import { getAppSession } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { ActivityFiltersBar } from "@/components/activities/activity-filters";
import { EvolutionChart } from "@/components/activities/kpi-charts";
import { DistributionList, GroupKpiTable } from "@/components/activities/kpi-tables";
import { canExportActivities, canReadAllActivities } from "@/lib/activities/access";
import { getActivitySettings } from "@/lib/activities/engine";
import { loadPointDeVenteOptions } from "@/lib/activities/consolidated";
import { computeKpis, formatHours, formatRate, groupKpis } from "@/lib/activities/kpi";
import { objectiveRate, validatedObjectives } from "@/lib/activities/objectives";
import {
  buildEvolutionWhere,
  buildInstanceWhere,
  evolutionBuckets,
  filtersToSearchParams,
  loadFilterOptions,
  loadReportRows,
  parseActivityFilters,
  resolvePeriod,
  rowsInBucket,
} from "@/lib/activities/reporting";
import { NATURE_LABELS, PRIORITE_LABELS } from "@/lib/activities/status";

// Tableau de bord général du module (cahier des charges §11) : indicateurs
// de la Direction sur la période filtrée, par département et collaborateur,
// répartitions et évolution. Calculé à partir des occurrences et de leur
// historique de soumission (voir src/lib/activities/kpi.ts).

export default async function ActivityDashboardPage({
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
  const buckets = evolutionBuckets(filters, now);

  const [settings, rows, evolutionRows, options, pointsDeVente] = await Promise.all([
    getActivitySettings(),
    loadReportRows(buildInstanceWhere(filters, user, period, now)),
    loadReportRows(buildEvolutionWhere(filters, user, buckets, now)),
    loadFilterOptions(),
    loadPointDeVenteOptions(),
  ]);
  const delai = settings.delaiValidationHeures;
  const k = computeKpis(rows, now, delai);
  const obj = validatedObjectives(rows);
  const byDepartment = groupKpis(rows, (r) => ({ key: r.departmentId ?? "aucun", label: r.departmentName ?? "Sans département" }), now, delai);
  const byCollaborator = groupKpis(rows, (r) => ({ key: r.responsableId, label: r.responsableName }), now, delai);
  const byPriority = groupKpis(rows, (r) => ({ key: r.priorite, label: PRIORITE_LABELS[r.priorite] }), now, delai);
  const byCategory = groupKpis(rows, (r) => ({ key: r.categorie, label: r.categorieLabel }), now, delai);
  const byType = groupKpis(rows, (r) => ({ key: r.nature, label: NATURE_LABELS[r.nature] }), now, delai);
  const evolution = buckets.map((b) => {
    const kb = computeKpis(rowsInBucket(evolutionRows, b), now, delai);
    return {
      key: b.key,
      label: b.label,
      rate: kb.tauxRealisation,
      detail: kb.echues ? `${kb.valideesEchues} validée(s) sur ${kb.echues} échue(s)` : "aucune occurrence échue",
    };
  });
  const exportQuery = filtersToSearchParams(filters).toString();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <ActivityFiltersBar
          action="/activites/tableau-de-bord"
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
              <a href={`/api/activites/export?${exportQuery}&format=excel`}>
                <FileSpreadsheet className="mr-1.5 h-4 w-4" />
                Excel
              </a>
            </Button>
            <Button asChild variant="outline" size="sm">
              <a href={`/api/activites/export?${exportQuery}&format=pdf`}>
                <FileText className="mr-1.5 h-4 w-4" />
                PDF
              </a>
            </Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="Prévues sur la période" value={k.prevues} icon={CalendarCheck} description={`${k.echues} échue(s), ${k.annulees} annulée(s)`} />
        <StatCard label="Validées" value={k.validees} icon={CheckCircle2} tone="success" description={`Taux de réalisation ${formatRate(k.tauxRealisation)}`} />
        <StatCard label="À faire / en cours" value={`${k.aFaire} / ${k.enCours}`} icon={PlayCircle} tone="info" />
        <StatCard label="En attente de validation" value={k.enAttenteValidation} icon={Hourglass} tone={k.retardsValidation ? "warning" : "default"} description={k.retardsValidation ? `${k.retardsValidation} en retard de validation` : undefined} />
        <StatCard label="En retard / non réalisées" value={`${k.enRetard} / ${k.nonRealisees}`} icon={AlertTriangle} tone={k.enRetard || k.nonRealisees ? "danger" : "default"} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Indicateurs</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-3 lg:grid-cols-6">
          <Indicator label="Taux de réalisation" value={formatRate(k.tauxRealisation)} detail={`${k.valideesEchues} validées ÷ ${k.echues} échues`} />
          <Indicator label="Soumission dans les délais" value={formatRate(k.tauxSoumissionDansLesDelais)} detail={`${k.soumisesDansLesDelais} ÷ ${k.echues} échues`} />
          <Indicator label="Taux de validation" value={formatRate(k.tauxValidation)} detail={`${k.validees} validées ÷ ${k.soumises} soumises`} />
          <Indicator label="Taux de retard" value={formatRate(k.tauxRetard)} detail={`${k.enRetard} ÷ ${k.echues} échues`} />
          <Indicator label="Délai moyen de validation" value={formatHours(k.delaiMoyenValidationHeures)} detail="soumission → première décision" />
          <Indicator
            label="Objectifs atteints"
            value={formatRate(objectiveRate(obj))}
            detail={obj.evalues ? `${obj.atteints} ÷ ${obj.evalues} objectifs, activités validées` : "aucun objectif mesurable évalué"}
          />
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Évolution du taux de réalisation</CardTitle>
          </CardHeader>
          <CardContent>
            <EvolutionChart points={evolution} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Répartition par priorité</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <DistributionList groups={byPriority} />
            <div className="space-y-2 border-t pt-4">
              <p className="text-sm font-medium">Par type d&apos;activité</p>
              <DistributionList groups={byType} />
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Par département</CardTitle>
        </CardHeader>
        <CardContent>
          <GroupKpiTable groups={byDepartment} groupLabel="Département" empty="Aucune occurrence sur la période." />
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Par collaborateur</CardTitle>
          </CardHeader>
          <CardContent>
            <GroupKpiTable groups={byCollaborator} groupLabel="Collaborateur" empty="Aucune occurrence sur la période." />
            <p className="mt-2 text-xs text-muted-foreground">
              Consolidation des activités assignées et de leurs résultats ; ce n&apos;est pas une évaluation automatique du
              collaborateur.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Répartition par catégorie</CardTitle>
          </CardHeader>
          <CardContent>
            <DistributionList groups={byCategory} />
          </CardContent>
        </Card>
      </div>

      <p className="text-xs text-muted-foreground">
        Période appliquée à l&apos;échéance des occurrences. Les occurrences annulées sont exclues des taux et comptées à part ;
        une occurrence soumise à temps n&apos;est jamais en retard, même si sa validation tarde.{" "}
        <Link href={`/activites/rapports?${exportQuery}`} className="text-primary hover:underline">
          Voir le détail des occurrences
        </Link>
      </p>
    </div>
  );
}

function Indicator({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xl font-semibold tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{detail}</p>
    </div>
  );
}
