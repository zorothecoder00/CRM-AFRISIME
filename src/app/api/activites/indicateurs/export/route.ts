import type { NextRequest } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { renderExcel, renderPdf } from "@/lib/report-renderers";
import type { ReportDocument } from "@/lib/reports";
import { canExportActivities, canReadAllActivities } from "@/lib/activities/access";
import { formatRate } from "@/lib/activities/kpi";
import { PDV_ENTREPRISE, parseActivityFilters, resolvePeriod } from "@/lib/activities/reporting";
import { formatLomeDate } from "@/lib/activities/time";
import { formatObjectif, formatValeur, loadConsolidated, summarize, type ConsolidatedSeries } from "@/lib/activities/consolidated";

// Export des indicateurs consolidés (PDF ou Excel), mêmes filtres et même
// calcul que /activites/indicateurs. Réservé à ACTIVITY_EXPORT ; journalisé.

const MIME: Record<string, string> = {
  pdf: "application/pdf",
  excel: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

// Police PDF par défaut (Helvetica, jeu WinAnsi) : ces signes n'y existent pas.
const PDF_SAFE: [RegExp, string][] = [
  [/≥/g, ">="],
  [/≤/g, "<="],
  [/−/g, "-"],
  [/→/g, ">"],
];
function pdfSafe(report: ReportDocument): ReportDocument {
  const clean = (t: string) => PDF_SAFE.reduce((acc, [re, by]) => acc.replace(re, by), t);
  return {
    ...report,
    title: clean(report.title),
    sections: report.sections.map((sec) => ({
      ...sec,
      note: sec.note ? clean(sec.note) : sec.note,
      rows: sec.rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, clean(v)]))),
    })),
  };
}

const date = (d: Date | null) => (d ? formatLomeDate(d, { dateStyle: "short" }) : "");

function ecart(s: ConsolidatedSeries): string {
  const { valeur, valeurAfriges, unite } = s.last;
  if (valeurAfriges === null || valeur === null) return "non enregistré";
  if (Math.abs(valeur - valeurAfriges) < 1e-9) return "aucun";
  const diff = valeur - valeurAfriges;
  return `AfriGes : ${formatValeur(valeurAfriges, unite)} (${diff > 0 ? "+" : "−"}${formatValeur(Math.abs(diff), null)})`;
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
  const series = await loadConsolidated(filters, user, period, now);
  const k = summarize(series);
  const horsObjectif = series.filter((s) => s.last.objectifAtteint === false);
  const perimees = [...new Map(series.filter((s) => s.perimee).map((s) => [s.templateId, s])).values()];

  const report: ReportDocument = {
    title: `Indicateurs consolidés — ${period.label}${filters.pdv ? ` — point de vente ${filters.pdv === PDV_ENTREPRISE ? "toute l'entreprise" : filters.pdv}` : ""}`,
    generatedAt: now,
    sections: [
      {
        heading: "Synthèse",
        note: "Valeurs saisies dans les étapes d'activités qui reprennent un chiffre AfriGes, puis validées par le superviseur. Une activité non validée ne compte pas ; une activité en retard rend ses chiffres périmés.",
        columns: [
          { key: "indicateur", label: "Indicateur" },
          { key: "valeur", label: "Valeur" },
          { key: "detail", label: "Détail" },
        ],
        rows: [
          { indicateur: "Indicateurs suivis", valeur: String(k.suivis), detail: `${k.domaines} domaine(s), ${k.activites} activité(s)` },
          {
            indicateur: "Objectifs atteints",
            valeur: k.taux === null ? "—" : formatRate(k.taux),
            detail: k.avecObjectif ? `${k.atteints} sur ${k.avecObjectif} indicateur(s) à objectif` : "aucun indicateur à objectif",
          },
          { indicateur: "Hors objectif", valeur: String(k.horsObjectif), detail: "à la dernière validation" },
          { indicateur: "Chiffres périmés", valeur: String(k.perimees), detail: "activité suivante en retard : valeur ancienne" },
        ],
      },
      {
        heading: "Indicateurs validés",
        note: series.length ? undefined : "Aucun indicateur validé sur cette période.",
        columns: series.length === 0 ? [] : [
          { key: "domaine", label: "Domaine" },
          { key: "indicateur", label: "Indicateur" },
          { key: "activite", label: "Activité" },
          { key: "valeur", label: "Valeur validée" },
          { key: "objectif", label: "Objectif" },
          { key: "evolution", label: "Dernières validations" },
          { key: "ecart", label: "Écart avec AfriGes" },
          { key: "valide", label: "Validé" },
          { key: "etat", label: "État" },
        ],
        rows: series.map((s) => ({
          domaine: s.domaine,
          indicateur: s.label,
          activite: `${s.templateCode} — ${s.templateIntitule}`,
          valeur: formatValeur(s.last.valeur as number, s.last.unite),
          objectif: formatObjectif(s.last)
            ? `${formatObjectif(s.last)}${s.last.objectifAtteint === null ? "" : s.last.objectifAtteint ? " (atteint)" : " (non atteint)"}`
            : "",
          evolution: s.evolution.map((v) => formatValeur(v, null)).join(" → "),
          ecart: ecart(s),
          valide: `${date(s.last.valideLe)}${s.last.valideur ? ` par ${s.last.valideur}` : ""} (occurrence du ${date(s.last.echeanceLe)})`,
          etat: s.perimee ? `périmé (occurrence du ${date(s.perimee.echeanceLe)} en retard)` : "à jour",
        })),
      },
      {
        heading: "Hors objectif à traiter",
        note: horsObjectif.length ? undefined : "Tous les objectifs sont atteints à la dernière validation.",
        columns: horsObjectif.length === 0 ? [] : [
          { key: "indicateur", label: "Indicateur" },
          { key: "domaine", label: "Domaine" },
          { key: "valeur", label: "Valeur" },
          { key: "objectif", label: "Objectif" },
          { key: "manques", label: "Manqué" },
        ],
        rows: horsObjectif.map((s) => ({
          indicateur: s.label,
          domaine: s.domaine,
          valeur: formatValeur(s.last.valeur as number, s.last.unite),
          objectif: formatObjectif(s.last) ?? "",
          manques:
            s.manquesDeSuite > 1
              ? `${s.manquesDeSuite} fois de suite (${s.manques} sur les ${s.evalues} dernières)`
              : `${s.manques} fois sur les ${s.evalues} dernières`,
        })),
      },
      {
        heading: "Chiffres périmés",
        note: perimees.length ? undefined : "Aucun contrôle en retard : les chiffres sont à jour.",
        columns: perimees.length === 0 ? [] : [
          { key: "activite", label: "Activité" },
          { key: "derniere", label: "Dernière occurrence validée" },
          { key: "retard", label: "Occurrence en retard" },
        ],
        rows: perimees.map((s) => ({
          activite: `${s.templateCode} — ${s.templateIntitule}`,
          derniere: date(s.last.echeanceLe),
          retard: date(s.perimee!.echeanceLe),
        })),
      },
    ],
  };

  const buffer = format === "excel" ? await renderExcel(report) : await renderPdf(pdfSafe(report));
  await logAudit({
    userId: user.id,
    action: "activity_indicators.exported",
    entityType: "ActivityReport",
    entityId: period.label,
    changes: { format, filtres: JSON.parse(JSON.stringify(filters)), indicateurs: series.length },
  });

  const filename = `indicateurs-consolides-${period.debut.toISOString().slice(0, 10)}.${format === "excel" ? "xlsx" : "pdf"}`;
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": MIME[format],
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
