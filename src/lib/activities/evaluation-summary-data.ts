import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { getActivitySettings } from "@/lib/activities/engine";
import { loadReportRows } from "@/lib/activities/reporting";
import { addCivilDays, civilKey, lomeInstant } from "@/lib/activities/time";
import { summarizeForEvaluation, type EvaluationActivitySummary } from "@/lib/activities/evaluation-summary";

/**
 * Activités récurrentes de la personne évaluée dont l'échéance tombe dans la
 * période de l'évaluation (dates civiles, bornes incluses, heure de Lomé).
 * Renvoie null si elle n'a eu aucune activité ni aucun contrôle sur la période.
 */
export async function loadEvaluationActivitySummary(params: {
  userId: string;
  dateDebut: Date;
  dateFin: Date;
  now?: Date;
}): Promise<EvaluationActivitySummary | null> {
  const now = params.now ?? new Date();
  const echeanceLe = {
    gte: lomeInstant(params.dateDebut, "00:00"),
    lt: lomeInstant(addCivilDays(params.dateFin, 1), "00:00"),
  };
  const ownWhere: Prisma.ActivityInstanceWhereInput = { responsableId: params.userId, echeanceLe };

  const [settings, rows, supervisedRows, motifs, correctionsDemandees, anomalies] = await Promise.all([
    getActivitySettings(),
    loadReportRows(ownWhere),
    loadReportRows({ superviseurId: params.userId, echeanceLe, responsableId: { not: params.userId } }),
    prisma.activityInstance.findMany({
      where: { ...ownWhere, statut: "NON_REALISEE" },
      select: { id: true, motifStatut: true },
    }),
    prisma.activityDecision.count({ where: { decision: "A_CORRIGER", submission: { instance: ownWhere } } }),
    // Les anomalies classées sans suite ne sont pas retenues.
    prisma.activityAnomaly.count({ where: { instance: ownWhere, statut: { not: "CLASSEE" } } }),
  ]);
  if (rows.length === 0 && supervisedRows.length === 0) return null;

  const motifById = new Map(motifs.map((m) => [m.id, m.motifStatut]));
  return summarizeForEvaluation({
    rows: rows.map((r) => ({ ...r, motifStatut: motifById.get(r.id) ?? null })),
    supervisedRows,
    correctionsDemandees,
    anomalies,
    now,
    delaiValidationHeures: settings.delaiValidationHeures,
  });
}

/** Filtres de la page Rapports correspondant à la période et à la personne. */
export function evaluationReportHref(userId: string, dateDebut: Date, dateFin: Date): string {
  const p = new URLSearchParams({ periode: "perso", du: civilKey(dateDebut), au: civilKey(dateFin), collaborateur: userId });
  return `/activites/rapports?${p.toString()}`;
}
