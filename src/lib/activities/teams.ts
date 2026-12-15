import { prisma } from "@/lib/prisma";

/**
 * Une activité confiée à une équipe sans membre actif ne serait vue ni prise
 * en charge par personne : on le refuse dès l'affectation.
 */
export async function assertTeamUsable(equipeId: string | null | undefined) {
  if (!equipeId) return;
  const team = await prisma.team.findUnique({
    where: { id: equipeId },
    select: { nom: true, _count: { select: { members: { where: { user: { isActive: true } } } } } },
  });
  if (!team) throw new Error("Équipe introuvable.");
  if (team._count.members === 0) throw new Error(`L'équipe ${team.nom} n'a aucun membre actif.`);
}

/** Équipes proposées dans les formulaires (avec leur département). */
export async function teamOptions() {
  const teams = await prisma.team.findMany({
    select: { id: true, nom: true, department: { select: { name: true } }, _count: { select: { members: true } } },
    orderBy: { nom: "asc" },
  });
  return teams.map((t) => ({ id: t.id, label: `${t.nom} (${t.department.name}, ${t._count.members} membre${t._count.members > 1 ? "s" : ""})` }));
}
