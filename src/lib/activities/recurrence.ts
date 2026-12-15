import {
  addCivilDays,
  addCivilMonths,
  civilKey,
  civilWeekday,
  daysInMonth,
  lomeInstant,
} from "@/lib/activities/time";

// Calcul pur (sans base de données) des occurrences d'une programmation sur
// une fenêtre de dates. Le moteur (engine.ts) l'appelle puis insère le
// résultat de façon idempotente.

export type Frequence =
  | "QUOTIDIENNE"
  | "HEBDOMADAIRE"
  | "MENSUELLE"
  | "TRIMESTRIELLE"
  | "SEMESTRIELLE"
  | "ANNUELLE"
  | "PERSONNALISEE";

export type ScheduleRule = {
  frequence: Frequence;
  joursSemaine: number[];
  regleMensuelle: "JOUR_FIXE" | "DERNIER_JOUR" | "DERNIER_JOUR_OUVRE";
  jourDuMois: number | null;
  moisReference: number | null;
  intervalle: number | null;
  uniteIntervalle: "JOURS" | "SEMAINES" | "MOIS" | null;
  /** Dates civiles (minuit UTC). */
  dateDebut: Date;
  dateFin: Date | null;
  heureDebut: string;
  heureEcheance: string;
  delaiEcheanceJours: number;
  regleJourNonOuvre: "REPORTER" | "EXECUTER" | "IGNORER";
};

export type WorkCalendar = {
  /** Jours ouvrés (0=dimanche...6=samedi). */
  joursOuvres: number[];
  /** Jours fériés/de fermeture, clés "YYYY-MM-DD". */
  feries: Set<string>;
};

export type ComputedOccurrence = {
  /** Date prévue par la règle, avant report (clé d'unicité). */
  datePrevue: Date;
  debutLe: Date;
  echeanceLe: Date;
  reportee: boolean;
};

const MONTH_STEP: Partial<Record<Frequence, number>> = {
  MENSUELLE: 1,
  TRIMESTRIELLE: 3,
  SEMESTRIELLE: 6,
  ANNUELLE: 12,
};

// Garde-fou : nombre maximal de jours parcourus pour trouver un jour ouvré.
const MAX_REPORT_DAYS = 31;

export function isWorkingDay(date: Date, calendar: WorkCalendar): boolean {
  return calendar.joursOuvres.includes(civilWeekday(date)) && !calendar.feries.has(civilKey(date));
}

function lastWorkingDayOfMonth(year: number, month: number, calendar: WorkCalendar): Date {
  let day = new Date(Date.UTC(year, month, daysInMonth(year, month)));
  for (let i = 0; i < MAX_REPORT_DAYS && !isWorkingDay(day, calendar); i++) {
    day = addCivilDays(day, -1);
  }
  return day;
}

function dayInMonth(rule: ScheduleRule, year: number, month: number, calendar: WorkCalendar): Date {
  if (rule.regleMensuelle === "DERNIER_JOUR") {
    return new Date(Date.UTC(year, month, daysInMonth(year, month)));
  }
  if (rule.regleMensuelle === "DERNIER_JOUR_OUVRE") {
    return lastWorkingDayOfMonth(year, month, calendar);
  }
  const wanted = rule.jourDuMois ?? rule.dateDebut.getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(wanted, daysInMonth(year, month))));
}

/** Dates candidates de la règle entre from et to (bornes incluses), avant jours non ouvrés. */
function candidateDates(rule: ScheduleRule, from: Date, to: Date, calendar: WorkCalendar): Date[] {
  const start = from > rule.dateDebut ? from : rule.dateDebut;
  const end = rule.dateFin && rule.dateFin < to ? rule.dateFin : to;
  if (start > end) return [];
  const dates: Date[] = [];

  if (rule.frequence === "QUOTIDIENNE" || rule.frequence === "HEBDOMADAIRE") {
    const days =
      rule.joursSemaine.length > 0
        ? rule.joursSemaine
        : rule.frequence === "HEBDOMADAIRE"
          ? [civilWeekday(rule.dateDebut)]
          : [0, 1, 2, 3, 4, 5, 6];
    for (let d = start; d <= end; d = addCivilDays(d, 1)) {
      if (days.includes(civilWeekday(d))) dates.push(d);
    }
    return dates;
  }

  const step = MONTH_STEP[rule.frequence];
  if (step) {
    // Mois de référence : moisReference (1-12) sinon le mois de dateDebut.
    const refMonth = (rule.moisReference ?? rule.dateDebut.getUTCMonth() + 1) - 1;
    let year = start.getUTCFullYear();
    let month = start.getUTCMonth();
    // Recule jusqu'au mois aligné sur la référence pour ne rien manquer au début.
    while (((month - refMonth) % step + step) % step !== 0) {
      month -= 1;
      if (month < 0) {
        month = 11;
        year -= 1;
      }
    }
    for (;;) {
      const day = dayInMonth(rule, year, month, calendar);
      if (day > end) break;
      if (day >= start) dates.push(day);
      month += step;
      year += Math.floor(month / 12);
      month %= 12;
    }
    return dates;
  }

  // PERSONNALISEE : tous les N jours/semaines/mois depuis dateDebut.
  const n = Math.max(1, rule.intervalle ?? 1);
  const unit = rule.uniteIntervalle ?? "JOURS";
  for (let k = 0; k < 100000; k++) {
    const day =
      unit === "MOIS"
        ? addCivilMonths(rule.dateDebut, k * n, rule.dateDebut.getUTCDate())
        : addCivilDays(rule.dateDebut, k * n * (unit === "SEMAINES" ? 7 : 1));
    if (day > end) break;
    if (day >= start) dates.push(day);
  }
  return dates;
}

/**
 * Occurrences de la programmation sur [from, to] (dates civiles incluses),
 * après application des jours non ouvrés :
 * - IGNORER : l'occurrence d'un jour non ouvré n'est pas créée ;
 * - EXECUTER : elle est créée ce jour-là ;
 * - REPORTER : elle est déplacée au prochain jour ouvré. Une activité
 *   quotidienne n'est jamais reportée (elle s'empilerait sur celle du
 *   lendemain) : son jour non ouvré est ignoré.
 * Deux occurrences ne tombent jamais le même jour effectif.
 */
export function computeOccurrences(
  rule: ScheduleRule,
  calendar: WorkCalendar,
  from: Date,
  to: Date
): ComputedOccurrence[] {
  const result: ComputedOccurrence[] = [];
  const usedDays = new Set<string>();
  const ruleOnNonWorking =
    rule.frequence === "QUOTIDIENNE" && rule.regleJourNonOuvre === "REPORTER" ? "IGNORER" : rule.regleJourNonOuvre;

  for (const planned of candidateDates(rule, from, to, calendar)) {
    let effective = planned;
    let reportee = false;
    if (!isWorkingDay(planned, calendar)) {
      if (ruleOnNonWorking === "IGNORER") continue;
      if (ruleOnNonWorking === "REPORTER") {
        let next = addCivilDays(planned, 1);
        let found = false;
        for (let i = 0; i < MAX_REPORT_DAYS; i++, next = addCivilDays(next, 1)) {
          if (isWorkingDay(next, calendar)) {
            found = true;
            break;
          }
        }
        if (!found) continue;
        effective = next;
        reportee = true;
      }
    }
    const key = civilKey(effective);
    if (usedDays.has(key)) continue;
    usedDays.add(key);
    result.push({
      datePrevue: planned,
      debutLe: lomeInstant(effective, rule.heureDebut),
      echeanceLe: lomeInstant(addCivilDays(effective, rule.delaiEcheanceJours), rule.heureEcheance),
      reportee,
    });
  }
  return result;
}

/** Jours fériés en clés "YYYY-MM-DD" sur les années couvrant [from, to]. */
export function expandHolidays(
  holidays: { date: Date; recurrenceAnnuelle: boolean }[],
  from: Date,
  to: Date
): Set<string> {
  const keys = new Set<string>();
  for (const h of holidays) {
    if (!h.recurrenceAnnuelle) {
      keys.add(civilKey(h.date));
      continue;
    }
    for (let y = from.getUTCFullYear(); y <= to.getUTCFullYear(); y++) {
      const month = h.date.getUTCMonth();
      const day = h.date.getUTCDate();
      if (day <= daysInMonth(y, month)) keys.add(civilKey(new Date(Date.UTC(y, month, day))));
    }
  }
  return keys;
}
