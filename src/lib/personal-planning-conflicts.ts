import { prisma } from "@/lib/prisma";
import { formatMinutesOfDay, listFreeWindowsForDay } from "@/lib/personal-planning-slot-suggestion";
import { matchScheduleConflicts, type ConflictSlot } from "@/lib/personal-planning-conflict-matching";

// Meme duree par defaut que personal-planning-slot-suggestion.ts et
// meeting.actions.ts — Meeting n'a pas de champ duree stocke.
const MEETING_DEFAULT_DURATION_MINUTES = 60;

export type ScheduleConflict = {
  titre: string;
  /** Id de l'autre PersonalPlanningEntry en conflit, si c'en est une (pas une réunion). */
  entryId: string | null;
  /** Lien vers la réunion en conflit, si c'en est une. */
  meetingHref: string | null;
  // Demande utilisateur — le message d'erreur doit dire QUAND l'activité en
  // conflit occupe le créneau, pas seulement son titre.
  dateDebut: Date;
  dateFin: Date;
};

/**
 * §42 — détecte un chevauchement horaire pour l'utilisateur, jamais
 * bloquant (même logique avertissement que §39/§41, voir
 * personal-planning-holidays.ts) : ses autres activités actives ET ses
 * réunions (Meeting, en tant que participant). Retourne le premier conflit
 * trouvé, avec de quoi agir dessus (id de l'entrée ou lien de la réunion —
 * cahier de corrections UI/UX §14 : "Déplacer la réunion"/"Déplacer la
 * mission" doivent être des actions concrètes, pas un bouton générique).
 */
export async function findScheduleConflict(
  userId: string,
  dateDebut: Date,
  dateFin: Date,
  excludeEntryId?: string
): Promise<ScheduleConflict | null> {
  const [entry, meeting] = await Promise.all([
    prisma.personalPlanningEntry.findFirst({
      where: {
        userId,
        id: excludeEntryId ? { not: excludeEntryId } : undefined,
        statut: { notIn: ["TERMINEE", "ANNULEE"] },
        dateDebut: { lt: dateFin },
        dateFin: { gt: dateDebut },
      },
      select: { id: true, titre: true, dateDebut: true, dateFin: true },
    }),
    prisma.meeting.findFirst({
      where: {
        participants: { some: { userId } },
        // Meeting n'a qu'une dateHeure (pas de fin stockée) — un chevauchement
        // simple : sa date/heure tombe dans la plage testée.
        dateHeure: { gte: dateDebut, lt: dateFin },
      },
      select: { id: true, titre: true, dateHeure: true },
    }),
  ]);

  if (entry) return { titre: entry.titre, entryId: entry.id, meetingHref: null, dateDebut: entry.dateDebut, dateFin: entry.dateFin };
  if (meeting) {
    return {
      titre: meeting.titre,
      entryId: null,
      meetingHref: `/reunions/${meeting.id}`,
      dateDebut: meeting.dateHeure,
      dateFin: new Date(meeting.dateHeure.getTime() + MEETING_DEFAULT_DURATION_MINUTES * 60_000),
    };
  }
  return null;
}

/**
 * Même règle que findScheduleConflict pour plusieurs activités à la fois :
 * deux requêtes au total (toute la plage couverte) puis comparaison en
 * mémoire, au lieu de deux requêtes par activité affichée. Résultat aligné
 * sur l'ordre de `slots`.
 */
export async function findScheduleConflicts(userId: string, slots: ConflictSlot[]): Promise<(ScheduleConflict | null)[]> {
  if (slots.length === 0) return [];
  const min = new Date(Math.min(...slots.map((s) => s.dateDebut.getTime())));
  const max = new Date(Math.max(...slots.map((s) => s.dateFin.getTime())));

  const [entries, meetings] = await Promise.all([
    prisma.personalPlanningEntry.findMany({
      where: {
        userId,
        statut: { notIn: ["TERMINEE", "ANNULEE"] },
        dateDebut: { lt: max },
        dateFin: { gt: min },
      },
      select: { id: true, titre: true, dateDebut: true, dateFin: true },
      orderBy: [{ dateDebut: "asc" }, { id: "asc" }],
    }),
    prisma.meeting.findMany({
      where: { participants: { some: { userId } }, dateHeure: { gte: min, lt: max } },
      select: { id: true, titre: true, dateHeure: true },
      orderBy: [{ dateHeure: "asc" }, { id: "asc" }],
    }),
  ]);

  return matchScheduleConflicts(slots, entries, meetings).map((match) => {
    if (!match) return null;
    if (match.kind === "entry") {
      const { id, titre, dateDebut, dateFin } = match.entry;
      return { titre, entryId: id, meetingHref: null, dateDebut, dateFin };
    }
    const { id, titre, dateHeure } = match.meeting;
    return {
      titre,
      entryId: null,
      meetingHref: `/reunions/${id}`,
      dateDebut: dateHeure,
      dateFin: new Date(dateHeure.getTime() + MEETING_DEFAULT_DURATION_MINUTES * 60_000),
    };
  });
}

/**
 * Message d'un conflit d'horaire — heure exacte de ce qui occupe déjà le
 * créneau + créneaux libres restants ce jour-là. Factorisé ici (au lieu
 * d'être dupliqué dans scheduleInboxTask/collectPlanningWarnings/
 * checkScheduleSlot) pour ne maintenir qu'une seule formulation.
 */
export async function describeScheduleConflict(userId: string, conflict: ScheduleConflict, dateDebut: Date): Promise<string> {
  const conflictRange = `${formatMinutesOfDay(conflict.dateDebut.getHours() * 60 + conflict.dateDebut.getMinutes())}–${formatMinutesOfDay(conflict.dateFin.getHours() * 60 + conflict.dateFin.getMinutes())}`;
  const freeWindows = await listFreeWindowsForDay(userId, dateDebut);
  const freeLabel =
    freeWindows.length > 0
      ? freeWindows.map((w) => `${formatMinutesOfDay(w.startMin)}–${formatMinutesOfDay(w.endMin)}`).join(", ")
      : "aucun — journée complète";
  return `Conflit d'horaire : « ${conflict.titre} » occupe déjà ${conflictRange} ce jour-là. Créneaux libres restants : ${freeLabel}.`;
}
