import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { getAppSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { assigneeLabel, canReadAllActivities, visibleInstancesWhere } from "@/lib/activities/access";
import { DISPLAY_STATUS_LABELS, displayStatus, WEEKDAY_SHORT, type ActivityDisplayStatus } from "@/lib/activities/status";
import {
  addCivilDays,
  addCivilMonths,
  civilDate,
  civilKey,
  civilWeekday,
  formatCivilDate,
  formatLomeTime,
  lomeInstant,
  todayCivil,
} from "@/lib/activities/time";

// Calendrier opérationnel : occurrences par semaine ou par mois, filtrables
// par département et collaborateur (pour qui voit toutes les activités).
// Les occurrences annulées sont masquées.

const SELECT_CLASS = "h-9 rounded-md border bg-background px-2 text-sm";

const CHIP_TONE: Record<ActivityDisplayStatus, string> = {
  A_VENIR: "border-border bg-background",
  A_FAIRE: "border-info/40 bg-info/10",
  EN_COURS: "border-violet-400/40 bg-violet-500/10",
  SOUMISE: "border-border bg-muted",
  A_CORRIGER: "border-warning/50 bg-warning/10",
  VALIDEE: "border-success/40 bg-success/10",
  EN_RETARD: "border-destructive/50 bg-destructive/10",
  NON_REALISEE: "border-destructive/40 bg-destructive/5",
  ANNULEE: "border-border bg-muted/50 line-through",
};

type Params = { vue?: string; date?: string; departement?: string; collaborateur?: string };

function mondayOf(day: Date) {
  return addCivilDays(day, -((civilWeekday(day) + 6) % 7));
}

export default async function ActivityCalendarPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const session = await getAppSession();
  const user = session!.user;
  const now = new Date();
  const readAll = canReadAllActivities(user);

  const vue = params.vue === "mois" ? "mois" : "semaine";
  const anchor = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? civilDate(params.date) : todayCivil(now);

  let start: Date;
  let end: Date; // exclusif
  let prev: Date;
  let next: Date;
  if (vue === "semaine") {
    start = mondayOf(anchor);
    end = addCivilDays(start, 7);
    prev = addCivilDays(start, -7);
    next = end;
  } else {
    const first = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1));
    start = mondayOf(first);
    const nextMonth = addCivilMonths(first, 1, 1);
    end = addCivilDays(mondayOf(addCivilDays(nextMonth, -1)), 7);
    prev = addCivilMonths(first, -1, 1);
    next = nextMonth;
  }

  const where: Prisma.ActivityInstanceWhereInput = {
    AND: [
      visibleInstancesWhere(user),
      { statut: { not: "ANNULEE" }, debutLe: { gte: lomeInstant(start, "00:00"), lt: lomeInstant(end, "00:00") } },
      readAll && params.departement ? { template: { departmentId: params.departement } } : {},
      readAll && params.collaborateur ? { responsableId: params.collaborateur } : {},
    ],
  };

  const [instances, departments, users] = await Promise.all([
    prisma.activityInstance.findMany({
      where,
      include: {
        template: { select: { code: true, intitule: true } },
        responsable: { select: { name: true } },
        equipe: { select: { nom: true } },
      },
      orderBy: { debutLe: "asc" },
    }),
    readAll ? prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }) : Promise.resolve([]),
    readAll
      ? prisma.user.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } })
      : Promise.resolve([]),
  ]);

  const byDay = new Map<string, typeof instances>();
  for (const i of instances) {
    const key = civilKey(todayCivil(i.debutLe));
    byDay.set(key, [...(byDay.get(key) ?? []), i]);
  }

  const days: Date[] = [];
  for (let d = start; d < end; d = addCivilDays(d, 1)) days.push(d);
  const todayKey = civilKey(todayCivil(now));
  const monthIndex = anchor.getUTCMonth();

  const link = (overrides: Partial<Params>) => {
    const q = new URLSearchParams();
    const merged = { ...params, vue, ...overrides };
    for (const [k, v] of Object.entries(merged)) if (v) q.set(k, v);
    return `/activites/calendrier?${q.toString()}`;
  };

  const title =
    vue === "semaine"
      ? `Semaine du ${formatCivilDate(start, { day: "numeric", month: "long" })} au ${formatCivilDate(addCivilDays(end, -1), { day: "numeric", month: "long", year: "numeric" })}`
      : formatCivilDate(anchor, { month: "long", year: "numeric" });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button asChild variant="outline" size="icon" className="h-8 w-8">
            <Link href={link({ date: civilKey(prev) })} aria-label="Période précédente">
              <ChevronLeft className="h-4 w-4" />
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={link({ date: undefined })}>Aujourd&apos;hui</Link>
          </Button>
          <Button asChild variant="outline" size="icon" className="h-8 w-8">
            <Link href={link({ date: civilKey(next) })} aria-label="Période suivante">
              <ChevronRight className="h-4 w-4" />
            </Link>
          </Button>
          <p className="ml-1 text-sm font-medium first-letter:uppercase">{title}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border p-0.5">
            {(["semaine", "mois"] as const).map((v) => (
              <Link
                key={v}
                href={link({ vue: v })}
                className={cn("rounded px-3 py-1 text-sm", vue === v ? "bg-muted font-medium" : "text-muted-foreground")}
              >
                {v === "semaine" ? "Semaine" : "Mois"}
              </Link>
            ))}
          </div>
          {readAll && (
            <form className="flex flex-wrap items-center gap-2" action="/activites/calendrier">
              <input type="hidden" name="vue" value={vue} />
              {params.date && <input type="hidden" name="date" value={params.date} />}
              <select name="departement" defaultValue={params.departement ?? ""} className={SELECT_CLASS} aria-label="Département">
                <option value="">Tous départements</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <select name="collaborateur" defaultValue={params.collaborateur ?? ""} className={SELECT_CLASS} aria-label="Collaborateur">
                <option value="">Tous collaborateurs</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
              <Button type="submit" variant="secondary" size="sm">
                Filtrer
              </Button>
            </form>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-7">
        {[1, 2, 3, 4, 5, 6, 0].map((d) => (
          <div key={d} className="hidden bg-muted px-2 py-1 text-xs font-medium text-muted-foreground sm:block">
            {WEEKDAY_SHORT[d]}
          </div>
        ))}
        {days.map((day) => {
          const key = civilKey(day);
          const items = byDay.get(key) ?? [];
          const limit = vue === "mois" ? 3 : items.length;
          const outside = vue === "mois" && day.getUTCMonth() !== monthIndex;
          return (
            <div
              key={key}
              className={cn(
                "space-y-1 bg-background p-1.5",
                vue === "semaine" ? "min-h-40" : "min-h-24",
                outside && "bg-muted/40 text-muted-foreground"
              )}
            >
              <p className={cn("text-xs", key === todayKey && "font-semibold text-primary")}>
                <span className="sm:hidden">{WEEKDAY_SHORT[civilWeekday(day)]} </span>
                {day.getUTCDate()}
              </p>
              {items.slice(0, limit).map((i) => {
                const status = displayStatus(i, now);
                return (
                  <Link
                    key={i.id}
                    href={`/activites/occurrences/${i.id}`}
                    title={`${i.template.code} — ${i.template.intitule} · ${DISPLAY_STATUS_LABELS[status]} · ${assigneeLabel(i)}`}
                    className={cn("block truncate rounded border px-1.5 py-0.5 text-xs hover:opacity-80", CHIP_TONE[status])}
                  >
                    <span className="tabular-nums">{formatLomeTime(i.debutLe)}</span> {i.template.intitule}
                    {vue === "semaine" && readAll && (
                      <span className="block truncate text-[11px] text-muted-foreground">{assigneeLabel(i)}</span>
                    )}
                  </Link>
                );
              })}
              {items.length > limit && (
                <Link href={link({ vue: "semaine", date: key })} className="block text-xs text-primary hover:underline">
                  +{items.length - limit} autre(s)
                </Link>
              )}
            </div>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        {instances.length} occurrence(s) sur la période · heures de Lomé
        {!readAll && " · vos activités et celles que vous supervisez"}
      </p>
    </div>
  );
}
