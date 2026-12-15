import Link from "next/link";
import { getAppSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { cn } from "@/lib/utils";
import { InstanceList } from "@/components/activities/instance-list";
import { whereDisplayStatus, type ActivityDisplayStatus } from "@/lib/activities/status";
import { unclaimedForUserWhere } from "@/lib/activities/access";
import type { Prisma } from "@/generated/prisma/client";

// Espace du collaborateur : ses occurrences par statut, y compris celles
// confiées à ses équipes et pas encore prises en charge.

const TABS: { key: string; label: string; statuses: ActivityDisplayStatus[]; order: "asc" | "desc" }[] = [
  { key: "a-faire", label: "À faire", statuses: ["A_FAIRE"], order: "asc" },
  { key: "en-retard", label: "En retard", statuses: ["EN_RETARD"], order: "asc" },
  { key: "en-cours", label: "En cours", statuses: ["EN_COURS", "A_CORRIGER"], order: "asc" },
  { key: "soumises", label: "Soumises", statuses: ["SOUMISE"], order: "desc" },
  { key: "a-venir", label: "À venir", statuses: ["A_VENIR"], order: "asc" },
  { key: "historique", label: "Historique", statuses: ["VALIDEE", "NON_REALISEE", "ANNULEE"], order: "desc" },
];

const PAGE_SIZE = 100;

export default async function MyActivitiesPage({ searchParams }: { searchParams: Promise<{ statut?: string }> }) {
  const { statut } = await searchParams;
  const session = await getAppSession();
  const userId = session!.user.id;
  const now = new Date();

  const tab = TABS.find((t) => t.key === statut) ?? TABS[0];
  // Ses occurrences, plus celles confiées à ses équipes et pas encore prises en charge.
  const whereFor = (statuses: ActivityDisplayStatus[]): Prisma.ActivityInstanceWhereInput => ({
    AND: [
      { OR: [{ responsableId: userId }, unclaimedForUserWhere(userId)] },
      { OR: statuses.map((s) => whereDisplayStatus(s, now)) },
    ],
  });

  const [counts, instances] = await Promise.all([
    Promise.all(TABS.map((t) => prisma.activityInstance.count({ where: whereFor(t.statuses) }))),
    prisma.activityInstance.findMany({
      where: whereFor(tab.statuses),
      include: { template: { select: { code: true, intitule: true } }, equipe: { select: { nom: true } }, responsable: { select: { name: true } } },
      orderBy: { debutLe: tab.order },
      take: PAGE_SIZE,
    }),
  ]);
  const total = counts[TABS.indexOf(tab)];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {TABS.map((t, i) => (
          <Link
            key={t.key}
            href={`/activites/mes-activites?statut=${t.key}`}
            className={cn(
              "rounded-full border px-3 py-1 text-sm transition-colors",
              t.key === tab.key ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted",
              t.key === "en-retard" && counts[i] > 0 && t.key !== tab.key && "border-destructive/50 text-destructive"
            )}
          >
            {t.label} <span className="ml-1 tabular-nums opacity-80">{counts[i]}</span>
          </Link>
        ))}
      </div>
      <InstanceList
        instances={instances}
        now={now}
        emptyLabel={tab.key === "a-faire" ? "Rien à faire pour le moment." : "Aucune activité dans cette catégorie."}
      />
      {total > PAGE_SIZE && (
        <p className="text-xs text-muted-foreground">
          {PAGE_SIZE} premières sur {total} — utilisez le calendrier pour parcourir une période précise.
        </p>
      )}
    </div>
  );
}
