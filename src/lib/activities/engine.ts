import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { computeOccurrences, expandHolidays, type WorkCalendar } from "@/lib/activities/recurrence";
import { addCivilDays, todayCivil } from "@/lib/activities/time";

// Moteur de récurrence : génère les occurrences des programmations actives
// sur l'horizon paramétré (30 jours par défaut).
// - Idempotent : l'unicité [scheduleId, scheduleVersion, datePrevue] +
//   createMany(skipDuplicates) font qu'une relance ne crée aucun doublon.
// - Reprise : chaque passage est journalisé (ActivityEngineRun) ; une
//   programmation en échec n'arrête pas les autres et sera retraitée au
//   passage suivant. Comme les occurrences sont créées à l'avance, une
//   interruption de quelques jours ne fait perdre aucune occurrence.
// - Ne réécrit jamais une occurrence existante (création seulement).

type Db = typeof prisma | Prisma.TransactionClient;

export async function getActivitySettings(db: Db = prisma) {
  return db.activitySettings.upsert({ where: { id: "default" }, update: {}, create: { id: "default" } });
}

export async function loadWorkCalendar(from: Date, to: Date, db: Db = prisma): Promise<WorkCalendar> {
  const [settings, holidays] = await Promise.all([
    getActivitySettings(db),
    db.holiday.findMany({ select: { date: true, recurrenceAnnuelle: true } }),
  ]);
  return { joursOuvres: settings.joursOuvres, feries: expandHolidays(holidays, from, to) };
}

const scheduleSelect = {
  id: true,
  version: true,
  templateId: true,
  frequence: true,
  joursSemaine: true,
  regleMensuelle: true,
  jourDuMois: true,
  moisReference: true,
  intervalle: true,
  uniteIntervalle: true,
  dateDebut: true,
  dateFin: true,
  heureDebut: true,
  heureEcheance: true,
  delaiEcheanceJours: true,
  regleJourNonOuvre: true,
  priorite: true,
  responsableId: true,
  equipeId: true,
  superviseurId: true,
} as const;

type ScheduleForEngine = Prisma.ActivityScheduleGetPayload<{ select: typeof scheduleSelect }>;

async function generateForSchedule(
  schedule: ScheduleForEngine,
  calendar: WorkCalendar,
  from: Date,
  to: Date,
  db: Db
): Promise<number> {
  const occurrences = computeOccurrences(schedule, calendar, from, to);
  if (occurrences.length === 0) return 0;
  const { count } = await db.activityInstance.createMany({
    data: occurrences.map((o) => ({
      scheduleId: schedule.id,
      scheduleVersion: schedule.version,
      templateId: schedule.templateId,
      datePrevue: o.datePrevue,
      debutLe: o.debutLe,
      echeanceLe: o.echeanceLe,
      reportee: o.reportee,
      priorite: schedule.priorite,
      // Occurrence d'équipe : sans responsable jusqu'à sa prise en charge.
      responsableId: schedule.responsableId,
      equipeId: schedule.equipeId,
      superviseurId: schedule.superviseurId,
    })),
    skipDuplicates: true,
  });
  return count;
}

export type EngineResult = { runId: string; creees: number; erreurs: { scheduleId: string; erreur: string }[] };

/**
 * Passage du moteur. Sans scheduleIds : toutes les programmations actives
 * dont le modèle est actif. Avec : seulement celles-ci (après création ou
 * modification d'une programmation).
 */
export async function runRecurrenceEngine(params: {
  declencheur: string;
  userId?: string;
  scheduleIds?: string[];
  now?: Date;
}): Promise<EngineResult> {
  const now = params.now ?? new Date();
  const settings = await getActivitySettings();
  const from = todayCivil(now);
  const to = addCivilDays(from, settings.horizonJours);

  const run = await prisma.activityEngineRun.create({
    data: { declencheur: params.declencheur, userId: params.userId },
  });

  const schedules = await prisma.activitySchedule.findMany({
    where: {
      actif: true,
      template: { statut: "ACTIF" },
      ...(params.scheduleIds ? { id: { in: params.scheduleIds } } : {}),
    },
    select: scheduleSelect,
  });

  const calendar = await loadWorkCalendar(from, to);
  let creees = 0;
  const erreurs: EngineResult["erreurs"] = [];
  for (const schedule of schedules) {
    try {
      creees += await generateForSchedule(schedule, calendar, from, to, prisma);
    } catch (error) {
      erreurs.push({ scheduleId: schedule.id, erreur: error instanceof Error ? error.message : String(error) });
    }
  }

  await prisma.activityEngineRun.update({
    where: { id: run.id },
    data: { finishedAt: new Date(), creees, erreurs: erreurs.length ? erreurs : undefined },
  });

  return { runId: run.id, creees, erreurs };
}

/**
 * Annule (sans les supprimer) les occurrences non commencées et non échues
 * d'une programmation — avant une modification, une suspension ou la
 * suspension du modèle. Les occurrences démarrées, soumises, validées ou déjà
 * en retard restent intactes.
 */
export async function cancelUpcomingInstances(
  where: { scheduleId: string } | { templateId: string },
  motif: string,
  db: Db,
  now: Date = new Date()
): Promise<number> {
  const { count } = await db.activityInstance.updateMany({
    where: { ...where, statut: "PLANIFIEE", echeanceLe: { gte: now } },
    data: { statut: "ANNULEE", motifAnnulation: motif, clotureLe: now },
  });
  return count;
}
