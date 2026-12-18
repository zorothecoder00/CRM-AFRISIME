import type { NextRequest } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { renderExcel, renderPdf } from "@/lib/report-renderers";
import type { ReportDocument } from "@/lib/reports";
import { canExportActivities, canReadAllActivities } from "@/lib/activities/access";
import { getActivitySettings } from "@/lib/activities/engine";
import { computeKpis, formatHours, formatRate, groupKpis, type GroupKpi } from "@/lib/activities/kpi";
import { objectiveRate, validatedObjectives } from "@/lib/activities/objectives";
import { PDV_ENTREPRISE, buildInstanceWhere, loadReportRows, parseActivityFilters, resolvePeriod } from "@/lib/activities/reporting";
import { DISPLAY_STATUS_LABELS, NATURE_LABELS, PRIORITE_LABELS, displayStatus } from "@/lib/activities/status";
import { formatLomeDateTime } from "@/lib/activities/time";

// Export du tableau de bord et des occurrences filtrées (PDF ou Excel), avec
// les mêmes filtres que l'écran (parseActivityFilters). Réservé à
// ACTIVITY_EXPORT ; chaque export est journalisé.

const MAX_ROWS = 5000;

const MIME: Record<string, string> = {
  pdf: "application/pdf",
  excel: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

function groupSection(heading: string, groups: GroupKpi[]) {
  return {
    heading,
    columns: [
      { key: "groupe", label: heading.replace("Par ", "").replace(/^./, (c) => c.toUpperCase()) },
      { key: "prevues", label: "Prévues" },
      { key: "echues", label: "Échues" },
      { key: "validees", label: "Validées (échues)" },
      { key: "realisation", label: "Taux de réalisation" },
      { key: "delais", label: "Dans les délais" },
      { key: "retard", label: "En retard" },
      { key: "nonRealisees", label: "Non réalisées" },
      { key: "annulees", label: "Annulées" },
    ],
    rows: groups.map((g) => ({
      groupe: g.label,
      prevues: String(g.kpis.prevues),
      echues: String(g.kpis.echues),
      validees: String(g.kpis.valideesEchues),
      realisation: formatRate(g.kpis.tauxRealisation),
      delais: formatRate(g.kpis.tauxSoumissionDansLesDelais),
      retard: String(g.kpis.enRetard),
      nonRealisees: String(g.kpis.nonRealisees),
      annulees: String(g.kpis.annulees),
    })),
  };
}

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return new Response("Non authentifié", { status: 401 });
  const user = session.user;
  if (!canExportActivities(user) || !canReadAllActivities(user)) {
    return new Response("Export non autorisé", { status: 403 });
  }
  const format = req.nextUrl.searchParams.get("format") ?? "excel";
  if (!MIME[format]) return new Response("Format inconnu", { status: 400 });

  const now = new Date();
  const filters = parseActivityFilters(Object.fromEntries(req.nextUrl.searchParams.entries()));
  const period = resolvePeriod(filters, now);
  const [settings, rows] = await Promise.all([
    getActivitySettings(),
    loadReportRows(buildInstanceWhere(filters, user, period, now), MAX_ROWS),
  ]);
  const delai = settings.delaiValidationHeures;
  const k = computeKpis(rows, now, delai);
  const obj = validatedObjectives(rows);

  const report: ReportDocument = {
    title: `Activités récurrentes — ${period.label}${filters.pdv ? ` — point de vente ${filters.pdv === PDV_ENTREPRISE ? "toute l'entreprise" : filters.pdv}` : ""}`,
    generatedAt: now,
    sections: [
      {
        heading: "Indicateurs",
        note:
          "Période appliquée à l'échéance des occurrences. Annulées exclues des taux. " +
          (rows.length >= MAX_ROWS ? `Export limité aux ${MAX_ROWS} premières occurrences.` : ""),
        columns: [
          { key: "indicateur", label: "Indicateur" },
          { key: "valeur", label: "Valeur" },
          { key: "detail", label: "Calcul" },
        ],
        rows: [
          { indicateur: "Occurrences prévues", valeur: String(k.prevues), detail: `${k.annulees} annulée(s) à part` },
          { indicateur: "Taux de réalisation", valeur: formatRate(k.tauxRealisation), detail: `${k.valideesEchues} validées ÷ ${k.echues} échues` },
          { indicateur: "Soumission dans les délais", valeur: formatRate(k.tauxSoumissionDansLesDelais), detail: `${k.soumisesDansLesDelais} ÷ ${k.echues} échues` },
          { indicateur: "Taux de validation", valeur: formatRate(k.tauxValidation), detail: `${k.validees} validées ÷ ${k.soumises} soumises` },
          { indicateur: "Taux de retard", valeur: formatRate(k.tauxRetard), detail: `${k.enRetard} ÷ ${k.echues} échues` },
          { indicateur: "Délai moyen de validation", valeur: formatHours(k.delaiMoyenValidationHeures), detail: "soumission → première décision" },
          { indicateur: "À faire / en cours", valeur: `${k.aFaire} / ${k.enCours}`, detail: "au moment de l'export" },
          { indicateur: "En attente de validation", valeur: String(k.enAttenteValidation), detail: `${k.retardsValidation} en retard de validation` },
          { indicateur: "Non réalisées", valeur: String(k.nonRealisees), detail: "" },
          {
            indicateur: "Objectifs mesurables atteints",
            valeur: formatRate(objectiveRate(obj)),
            detail: obj.evalues ? `${obj.atteints} ÷ ${obj.evalues} objectifs, activités validées` : "aucun objectif évalué",
          },
        ],
      },
      groupSection(
        "Par département",
        groupKpis(rows, (r) => ({ key: r.departmentId ?? "aucun", label: r.departmentName ?? "Sans département" }), now, delai)
      ),
      groupSection("Par collaborateur", groupKpis(rows, (r) => ({ key: r.responsableId, label: r.responsableName }), now, delai)),
      groupSection("Par catégorie", groupKpis(rows, (r) => ({ key: r.categorie, label: r.categorieLabel }), now, delai)),
      groupSection("Par type", groupKpis(rows, (r) => ({ key: r.nature, label: NATURE_LABELS[r.nature] }), now, delai)),
      {
        heading: "Occurrences",
        columns: [
          { key: "code", label: "Code" },
          { key: "intitule", label: "Activité" },
          { key: "type", label: "Type" },
          { key: "departement", label: "Département" },
          { key: "responsable", label: "Responsable" },
          { key: "echeance", label: "Échéance" },
          { key: "statut", label: "Statut" },
          { key: "soumission", label: "Première soumission" },
          { key: "priorite", label: "Priorité" },
          { key: "motif", label: "Motif" },
        ],
        rows: rows.map((r) => ({
          code: r.code,
          intitule: r.intitule,
          type: NATURE_LABELS[r.nature],
          departement: r.departmentName ?? "",
          responsable: r.responsableName,
          echeance: formatLomeDateTime(r.echeanceLe),
          statut: DISPLAY_STATUS_LABELS[displayStatus(r, now)],
          soumission: r.premiereSoumissionLe
            ? `${formatLomeDateTime(r.premiereSoumissionLe)} (${r.premiereSoumissionDansLesDelais ? "à temps" : "en retard"})`
            : "",
          priorite: PRIORITE_LABELS[r.priorite],
          motif: r.motif ?? "",
        })),
      },
    ],
  };

  const buffer = format === "excel" ? await renderExcel(report) : await renderPdf(report);
  await logAudit({
    userId: user.id,
    action: "activity_report.exported",
    entityType: "ActivityReport",
    entityId: period.label,
    changes: { format, filtres: JSON.parse(JSON.stringify(filters)), occurrences: rows.length },
  });

  const filename = `activites-recurrentes-${period.debut.toISOString().slice(0, 10)}.${format === "excel" ? "xlsx" : "pdf"}`;
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": MIME[format],
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
