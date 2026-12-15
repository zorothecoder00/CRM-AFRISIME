// Gestion du temps du module Activités récurrentes : le fuseau de référence
// est Africa/Lome. Les dates « civiles » (jour d'exécution, date de début...)
// sont représentées par minuit UTC de ce jour ; les instants (début,
// échéance) sont de vrais instants, calculés depuis l'heure locale de Lomé.
// Lomé est en UTC+0 sans heure d'été, mais la conversion passe quand même par
// Intl pour ne rien supposer en dur.

export const ACTIVITY_TIME_ZONE = "Africa/Lome";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Date civile (minuit UTC) à partir de "YYYY-MM-DD". */
export function civilDate(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** Clé "YYYY-MM-DD" d'une date civile. */
export function civilKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addCivilDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

export function daysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/** Ajoute des mois à une date civile en ramenant le jour au dernier jour du mois si besoin. */
export function addCivilMonths(date: Date, months: number, preferredDay = date.getUTCDate()): Date {
  const total = date.getUTCFullYear() * 12 + date.getUTCMonth() + months;
  const year = Math.floor(total / 12);
  const month = total % 12;
  return new Date(Date.UTC(year, month, Math.min(preferredDay, daysInMonth(year, month))));
}

/** Jour de la semaine (0=dimanche...6=samedi) d'une date civile. */
export function civilWeekday(date: Date): number {
  return date.getUTCDay();
}

function zoneParts(instant: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: ACTIVITY_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { y: get("year"), m: get("month"), d: get("day"), h: get("hour"), mi: get("minute"), s: get("second") };
}

/** Date civile du jour à Lomé. */
export function todayCivil(now: Date = new Date()): Date {
  const { y, m, d } = zoneParts(now);
  return new Date(Date.UTC(y, m - 1, d));
}

/** Instant correspondant à une heure "HH:MM" de Lomé, un jour civil donné. */
export function lomeInstant(day: Date, hhmm: string): Date {
  const [h, mi] = hhmm.split(":").map(Number);
  const guess = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), h, mi);
  // Décalage du fuseau à cet instant (0 pour Lomé), appliqué en sens inverse.
  const p = zoneParts(new Date(guess));
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s);
  return new Date(guess - (asUtc - guess));
}

/** Affichage date + heure à Lomé. */
export function formatLomeDateTime(date: Date): string {
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: ACTIVITY_TIME_ZONE,
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

export function formatLomeDate(date: Date, options: Intl.DateTimeFormatOptions = { dateStyle: "medium" }): string {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: ACTIVITY_TIME_ZONE, ...options }).format(date);
}

export function formatLomeTime(date: Date): string {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: ACTIVITY_TIME_ZONE, timeStyle: "short" }).format(date);
}

/** Affichage d'une date civile (minuit UTC), indépendant du fuseau. */
export function formatCivilDate(date: Date, options: Intl.DateTimeFormatOptions = { dateStyle: "medium" }): string {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", ...options }).format(date);
}

/** "AAAA-MM-JJTHH:MM" saisi à l'heure de Lomé → jour civil et instant. */
export function parseLomeLocal(value: string): { day: Date; instant: Date } {
  const [date, time] = value.split("T");
  const day = civilDate(date);
  return { day, instant: lomeInstant(day, time) };
}

/** Instant → "AAAA-MM-JJTHH:MM" à l'heure de Lomé (valeur d'un champ datetime-local). */
export function toLomeLocalInput(instant: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: ACTIVITY_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}
