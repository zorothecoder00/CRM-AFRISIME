// Règles sans base de données des « données liées » d'une activité
// (cahier des charges §10) — testables ; le chargement est dans linked-data.ts.

export const DAY_MS = 86_400_000;

/** Début de l'interaction CRM créée pour une réclamation reçue du site (src/lib/site-afrisime-leads.ts). */
export const SITE_COMPLAINT_PREFIX = "Réclamation reçue depuis le site AfriSime";

export const RELANCE_JOURS = 14;
export const CLOTURE_PROCHE_JOURS = 30;

export type ComplaintRow = { id: string; date: Date; partyKey: string | null; label: string };
export type InteractionRow = { date: Date; partyKey: string | null; isComplaint: boolean };

export type ComplaintFollowUp = ComplaintRow & { suiviLe: Date | null };

/**
 * Suite donnée à chaque réclamation : la première interaction ultérieure
 * (hors autre réclamation) avec le même contact, ou la même organisation à
 * défaut de contact. Sans interaction ultérieure, la réclamation est « sans
 * suite » — le CRM n'a pas de statut de réclamation.
 */
export function complaintFollowUps(complaints: ComplaintRow[], interactions: InteractionRow[]): ComplaintFollowUp[] {
  const byParty = new Map<string, Date[]>();
  for (const i of interactions) {
    if (i.isComplaint || !i.partyKey) continue;
    const list = byParty.get(i.partyKey) ?? [];
    list.push(i.date);
    byParty.set(i.partyKey, list);
  }
  for (const list of byParty.values()) list.sort((a, b) => a.getTime() - b.getTime());
  return complaints.map((c) => {
    const next = c.partyKey ? (byParty.get(c.partyKey) ?? []).find((d) => d > c.date) : undefined;
    return { ...c, suiviLe: next ?? null };
  });
}

/** Délai moyen (en jours, une décimale) entre réclamation et première suite, sur celles suivies. */
export function averageFollowUpDays(rows: ComplaintFollowUp[]): number | null {
  const delays = rows.filter((r) => r.suiviLe).map((r) => (r.suiviLe!.getTime() - r.date.getTime()) / DAY_MS);
  if (delays.length === 0) return null;
  return Math.round((delays.reduce((a, b) => a + b, 0) / delays.length) * 10) / 10;
}

/** Opportunité ouverte sans interaction (ni création) depuis RELANCE_JOURS jours. */
export function needsRelaunch(lastActivity: Date, now: Date): boolean {
  return now.getTime() - lastActivity.getTime() > RELANCE_JOURS * DAY_MS;
}

/** Âge en jours entiers. */
export function ageInDays(date: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - date.getTime()) / DAY_MS));
}
