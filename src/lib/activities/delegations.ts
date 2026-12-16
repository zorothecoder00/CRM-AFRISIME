import { prisma } from "@/lib/prisma";
import { delegationCovers } from "@/lib/activities/validation-circuit";

// Délégations d'auto-validation en vigueur (règles dans validation-circuit.ts).

/** Délégations non révoquées d'une personne, en cours à cet instant. */
export function activeDelegationsOf(userId: string, now: Date = new Date()) {
  return prisma.activityDelegation.findMany({
    where: { beneficiaireId: userId, revoqueeLe: null, debut: { lte: now }, fin: { gte: now } },
    select: { id: true, beneficiaireId: true, templateId: true, departmentId: true, debut: true, fin: true, revoqueeLe: true, accordeeParId: true },
    orderBy: { fin: "desc" },
  });
}

/** Délégation qui autorise cette personne à valider cette activité-ci, s'il y en a une. */
export async function delegationForInstance(
  userId: string,
  instance: { responsableId: string | null; templateId: string; departmentId: string | null },
  now: Date = new Date()
) {
  if (instance.responsableId !== userId) return null;
  const delegations = await activeDelegationsOf(userId, now);
  return delegations.find((d) => delegationCovers(d, instance, now)) ?? null;
}
