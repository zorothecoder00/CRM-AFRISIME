/** Activité dont on cherche les chevauchements. */
export type ConflictSlot = { id: string; dateDebut: Date; dateFin: Date };

type EntryLite = { id: string; titre: string; dateDebut: Date; dateFin: Date };
type MeetingLite = { id: string; titre: string; dateHeure: Date };

export type ConflictMatch = { kind: "entry"; entry: EntryLite } | { kind: "meeting"; meeting: MeetingLite };

/**
 * Pour chaque créneau, premier conflit trouvé : une autre activité d'abord,
 * sinon une réunion. Mêmes bornes que findScheduleConflict (deux activités
 * qui se touchent ne se chevauchent pas ; une réunion compte si elle commence
 * pendant le créneau). Sans accès base, pour rester testable.
 */
export function matchScheduleConflicts(
  slots: ConflictSlot[],
  entries: EntryLite[],
  meetings: MeetingLite[]
): (ConflictMatch | null)[] {
  return slots.map((slot) => {
    const entry = entries.find((e) => e.id !== slot.id && e.dateDebut < slot.dateFin && e.dateFin > slot.dateDebut);
    if (entry) return { kind: "entry", entry };
    const meeting = meetings.find((m) => m.dateHeure >= slot.dateDebut && m.dateHeure < slot.dateFin);
    return meeting ? { kind: "meeting", meeting } : null;
  });
}
