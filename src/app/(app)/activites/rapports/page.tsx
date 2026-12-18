import Link from "next/link";
import { redirect } from "next/navigation";
import { FileSpreadsheet, FileText } from "lucide-react";
import { getAppSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { UrlPagination } from "@/components/ui/url-pagination";
import { ActivityFiltersBar } from "@/components/activities/activity-filters";
import { loadPointDeVenteOptions } from "@/lib/activities/consolidated";
import { canExportActivities, canReadAllActivities } from "@/lib/activities/access";
import { getActivitySettings } from "@/lib/activities/engine";
import { computeKpis, formatRate } from "@/lib/activities/kpi";
import {
  buildInstanceWhere,
  filtersToSearchParams,
  loadFilterOptions,
  loadReportRows,
  parseActivityFilters,
  resolvePeriod,
} from "@/lib/activities/reporting";
import { DISPLAY_STATUS_LABELS, DISPLAY_STATUS_TONES, PRIORITE_LABELS, displayStatus } from "@/lib/activities/status";
import { formatLomeDateTime } from "@/lib/activities/time";
import { cn } from "@/lib/utils";

// Rapports et historiques (menu 7) : occurrences filtrées avec leurs
// résultats (soumission, délais, motifs), et journal des actions du module.

const PAGE_SIZE = 50;

const JOURNAL_ENTITY_TYPES = ["ActivityTemplate", "ActivitySchedule", "ActivityInstance", "ActivitySettings", "ActivityEngineRun"];

const JOURNAL_LABELS: Record<string, string> = {
  "activity_template.created": "Modèle créé",
  "activity_template.updated": "Modèle modifié",
  "activity_template.statut_updated": "Statut de modèle modifié",
  "activity_template.annex_imported": "Modèles de référence importés",
  "activity_checklist.step_added": "Étape de checklist ajoutée",
  "activity_checklist.step_updated": "Étape de checklist modifiée",
  "activity_checklist.step_deleted": "Étape de checklist supprimée",
  "activity_schedule.created": "Programmation créée",
  "activity_schedule.updated": "Programmation modifiée",
  "activity_schedule.suspended": "Programmation suspendue",
  "activity_schedule.resumed": "Programmation réactivée",
  "activity_settings.updated": "Paramètres modifiés",
  "activity_engine.run": "Moteur relancé",
  "activity_instance.punctual_created": "Activité ponctuelle créée",
  "activity_instance.exceptional_created": "Occurrence exceptionnelle ajoutée",
  "activity_instance.started": "Activité démarrée",
  "activity_instance.claimed": "Activité prise en charge (équipe)",
  "activity_instance.reassigned": "Activité réaffectée",
  "activity_instance.motif_accepted": "Motif de non-réalisation accepté",
  "activity_instance.motif_refused": "Motif de non-réalisation refusé",
  "activity_instance.reopened": "Activité rouverte",
  "activity_instance.anomaly_reported": "Anomalie signalée",
  "activity_instance.anomaly_in_progress": "Anomalie en traitement",
  "activity_instance.anomaly_resolved": "Anomalie résolue",
  "activity_instance.anomaly_dismissed": "Anomalie classée sans suite",
  "activity_instance.submitted": "Activité soumise",
  "activity_instance.validated": "Activité validée",
  "activity_instance.correction_requested": "Correction demandée",
  "activity_instance.not_realized": "Déclarée non réalisée",
  "activity_instance.cancelled": "Occurrence annulée",
  "activity_instance.attachment_added": "Pièce jointe ajoutée",
  "activity_instance.attachment_removed": "Pièce jointe retirée",
};

export default async function ActivityReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getAppSession();
  const user = session!.user;
  if (!canReadAllActivities(user)) redirect("/activites/mes-activites");

  const raw = await searchParams;
  const vue = raw.vue === "journal" ? "journal" : "occurrences";
  const page = Math.max(1, Number(Array.isArray(raw.page) ? raw.page[0] : raw.page) || 1);
  const now = new Date();
  const filters = parseActivityFilters(raw);
  const period = resolvePeriod(filters, now);
  const query = filtersToSearchParams(filters).toString();

  const tabs = (
    <div className="flex gap-2">
      {(["occurrences", "journal"] as const).map((v) => (
        <Link
          key={v}
          href={`/activites/rapports?${filtersToSearchParams(filters, { vue: v === "journal" ? "journal" : undefined }).toString()}`}
          className={cn(
            "rounded-full border px-3 py-1 text-sm",
            vue === v ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
          )}
        >
          {v === "occurrences" ? "Occurrences et résultats" : "Journal des actions"}
        </Link>
      ))}
    </div>
  );

  if (vue === "journal") {
    const where = {
      entityType: { in: JOURNAL_ENTITY_TYPES },
      createdAt: { gte: period.debut, lt: period.fin },
    };
    const [total, entries] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        include: { user: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
    ]);
    return (
      <div className="space-y-4">
        {tabs}
        <p className="text-sm text-muted-foreground">
          {period.label} — {total} action(s). Changez la période depuis l&apos;onglet Occurrences.
        </p>
        <ul className="divide-y rounded-md border text-sm">
          {entries.map((e) => {
            const changes = (e.changes ?? {}) as { motif?: string; intitule?: string; code?: string };
            const href =
              e.entityType === "ActivityInstance"
                ? `/activites/occurrences/${e.entityId}`
                : e.entityType === "ActivityTemplate" && e.entityId !== "annexe-a"
                  ? `/activites/bibliotheque/${e.entityId}`
                  : null;
            return (
              <li key={e.id} className="flex flex-col gap-0.5 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p>
                    <span className="font-medium">{JOURNAL_LABELS[e.action] ?? e.action}</span>
                    {changes.code || changes.intitule ? ` — ${[changes.code, changes.intitule].filter(Boolean).join(" ")}` : ""}
                    {href && (
                      <Link href={href} className="ml-2 text-primary hover:underline">
                        voir
                      </Link>
                    )}
                  </p>
                  {changes.motif && <p className="text-xs text-muted-foreground">Motif : {changes.motif}</p>}
                </div>
                <p className="shrink-0 text-xs text-muted-foreground">
                  {e.user?.name ?? "Système"} · {formatLomeDateTime(e.createdAt)}
                </p>
              </li>
            );
          })}
          {entries.length === 0 && <li className="px-3 py-2 text-muted-foreground">Aucune action sur la période.</li>}
        </ul>
        {total > PAGE_SIZE && <UrlPagination page={page} totalPages={Math.ceil(total / PAGE_SIZE)} />}
      </div>
    );
  }

  const where = buildInstanceWhere(filters, user, period, now);
  const [settings, options, total, allRows, pointsDeVente] = await Promise.all([
    getActivitySettings(),
    loadFilterOptions(),
    prisma.activityInstance.count({ where }),
    loadReportRows(where),
    loadPointDeVenteOptions(),
  ]);
  const k = computeKpis(allRows, now, settings.delaiValidationHeures);
  const rows = allRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-4">
      {tabs}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <ActivityFiltersBar
          action="/activites/rapports"
          filters={filters}
          periodLabel={period.label}
          departments={options.departments}
          users={options.users}
          schedules={options.schedules}
          categories={options.categories}
          pointsDeVente={pointsDeVente}
          showSearch
        />
        {canExportActivities(user) && (
          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm">
              <a href={`/api/activites/export?${query}&format=excel`}>
                <FileSpreadsheet className="mr-1.5 h-4 w-4" />
                Excel
              </a>
            </Button>
            <Button asChild variant="outline" size="sm">
              <a href={`/api/activites/export?${query}&format=pdf`}>
                <FileText className="mr-1.5 h-4 w-4" />
                PDF
              </a>
            </Button>
          </div>
        )}
      </div>

      <p className="text-sm text-muted-foreground">
        {total} occurrence(s) · {k.validees} validée(s) · {k.enRetard} en retard · {k.nonRealisees} non réalisée(s) ·{" "}
        {k.annulees} annulée(s) · taux de réalisation {formatRate(k.tauxRealisation)}
      </p>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucune occurrence pour ces critères.</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
                <th className="px-3 py-2 font-medium">Activité</th>
                <th className="px-3 py-2 font-medium">Département</th>
                <th className="px-3 py-2 font-medium">Responsable</th>
                <th className="px-3 py-2 font-medium">Échéance</th>
                <th className="px-3 py-2 font-medium">Statut</th>
                <th className="px-3 py-2 font-medium">Première soumission</th>
                <th className="px-3 py-2 font-medium">Motif</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const status = displayStatus(r, now);
                return (
                  <tr key={r.id} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="px-3 py-2">
                      <Link href={`/activites/occurrences/${r.id}`} className="hover:underline">
                        <span className="mr-1.5 whitespace-nowrap font-mono text-xs text-muted-foreground">{r.code}</span>
                        {r.intitule}
                      </Link>
                      <p className="text-xs text-muted-foreground">Priorité {PRIORITE_LABELS[r.priorite].toLowerCase()}</p>
                    </td>
                    <td className="px-3 py-2">{r.departmentName ?? "—"}</td>
                    <td className="px-3 py-2">
                      {r.responsableName}
                      {r.superviseurName && <p className="text-xs text-muted-foreground">→ {r.superviseurName}</p>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">{formatLomeDateTime(r.echeanceLe)}</td>
                    <td className="px-3 py-2">
                      <Badge variant={DISPLAY_STATUS_TONES[status]}>{DISPLAY_STATUS_LABELS[status]}</Badge>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                      {r.premiereSoumissionLe ? (
                        <>
                          {formatLomeDateTime(r.premiereSoumissionLe)}
                          <p className="text-xs text-muted-foreground">
                            {r.premiereSoumissionDansLesDelais ? "dans les délais" : "après l'échéance"}
                          </p>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="max-w-56 truncate px-3 py-2 text-muted-foreground" title={r.motif ?? undefined}>
                      {r.motif ?? ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {total > PAGE_SIZE && <UrlPagination page={page} totalPages={Math.ceil(total / PAGE_SIZE)} />}
    </div>
  );
}
