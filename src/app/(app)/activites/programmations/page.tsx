import Link from "next/link";
import { redirect } from "next/navigation";
import { getAppSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { assigneeLabel, canReadAllActivities } from "@/lib/activities/access";
import { TEMPLATE_STATUT_LABELS, TEMPLATE_STATUT_TONES, describeSchedule } from "@/lib/activities/status";
import { formatCivilDate, formatLomeDateTime } from "@/lib/activities/time";

const SELECT_CLASS = "h-9 rounded-md border bg-background px-2 text-sm";

export default async function ActivitySchedulesPage({
  searchParams,
}: {
  searchParams: Promise<{ etat?: string; departement?: string }>;
}) {
  const filters = await searchParams;
  const session = await getAppSession();
  if (!canReadAllActivities(session!.user)) redirect("/activites/mes-activites");
  const now = new Date();

  const where: Prisma.ActivityScheduleWhereInput = {
    template: {
      statut: { not: "ARCHIVE" },
      ...(filters.departement ? { departmentId: filters.departement === "aucun" ? null : filters.departement } : {}),
    },
    ...(filters.etat === "actives" ? { actif: true } : filters.etat === "suspendues" ? { actif: false } : {}),
  };

  const [schedules, departments] = await Promise.all([
    prisma.activitySchedule.findMany({
      where,
      include: {
        template: { select: { id: true, code: true, intitule: true, statut: true, department: { select: { name: true } } } },
        responsable: { select: { name: true } },
        equipe: { select: { nom: true } },
        superviseur: { select: { name: true } },
      },
      orderBy: [{ template: { code: "asc" } }, { createdAt: "asc" }],
    }),
    prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  const next = await prisma.activityInstance.groupBy({
    by: ["scheduleId"],
    where: { scheduleId: { in: schedules.map((s) => s.id) }, statut: "PLANIFIEE", debutLe: { gte: now } },
    _min: { debutLe: true },
  });
  const nextBySchedule = new Map(next.map((g) => [g.scheduleId, g._min.debutLe]));

  return (
    <div className="space-y-4">
      <form className="flex flex-wrap items-center gap-2" action="/activites/programmations">
        <select name="etat" defaultValue={filters.etat ?? ""} className={SELECT_CLASS} aria-label="État">
          <option value="">Toutes</option>
          <option value="actives">Actives</option>
          <option value="suspendues">Suspendues</option>
        </select>
        <select name="departement" defaultValue={filters.departement ?? ""} className={SELECT_CLASS} aria-label="Département">
          <option value="">Tous départements</option>
          <option value="aucun">Sans département</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <Button type="submit" variant="secondary" size="sm">
          Filtrer
        </Button>
      </form>

      {schedules.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Aucune programmation. Les programmations se créent depuis la fiche d&apos;un modèle de la bibliothèque.
        </p>
      ) : (
        <ul className="divide-y rounded-md border">
          {schedules.map((s) => {
            const nextAt = nextBySchedule.get(s.id);
            return (
              <li key={s.id}>
                <Link
                  href={`/activites/bibliotheque/${s.template.id}`}
                  className="flex flex-col gap-1 px-3 py-2.5 hover:bg-muted/50 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="truncate text-sm font-medium">
                      <span className="mr-2 font-mono text-xs text-muted-foreground">{s.template.code}</span>
                      {s.template.intitule}
                    </p>
                    <p className="text-xs text-muted-foreground">{describeSchedule(s)}</p>
                    <p className="text-xs text-muted-foreground">
                      {s.template.department?.name ?? "Sans département"} · {assigneeLabel(s)}
                      {s.superviseur ? ` → ${s.superviseur.name}` : ""} · depuis le {formatCivilDate(s.dateDebut)}
                      {s.dateFin ? ` jusqu'au ${formatCivilDate(s.dateFin)}` : ""}
                      {nextAt ? ` · prochaine : ${formatLomeDateTime(nextAt)}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    {s.template.statut !== "ACTIF" && (
                      <Badge variant={TEMPLATE_STATUT_TONES[s.template.statut]}>
                        Modèle {TEMPLATE_STATUT_LABELS[s.template.statut].toLowerCase()}
                      </Badge>
                    )}
                    <Badge variant={s.actif ? "success" : "warning"}>{s.actif ? "Active" : "Suspendue"}</Badge>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
