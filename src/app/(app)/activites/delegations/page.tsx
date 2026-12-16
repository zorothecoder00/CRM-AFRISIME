import { redirect } from "next/navigation";
import { getAppSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { GrantDelegationDialog, RevokeDelegationButton } from "@/components/activities/delegation-dialogs";
import { canDoActivitySomewhere, canManageAllActivities } from "@/lib/activities/access";
import { canGrantDelegation } from "@/lib/activities/validation-circuit";
import { civilKey, formatLomeDate, todayCivil } from "@/lib/activities/time";

// Délégations d'auto-validation (cahier des charges §16, scénario 15) : qui
// peut valider lui-même ses activités, sur quel périmètre et jusqu'à quand.
// Visible des personnes qui peuvent valider (elles accordent et révoquent) et
// des bénéficiaires (leurs propres délégations).

export default async function ActivityDelegationsPage() {
  const session = await getAppSession();
  const user = session!.user;
  const now = new Date();
  const canGrant = canDoActivitySomewhere(user, "validate");
  const all = canGrant && canManageAllActivities(user);

  // Périmètre visible : tout pour la Direction ; sinon son département, ce
  // qu'on a accordé et ce qu'on a reçu.
  const scope: Prisma.ActivityDelegationWhereInput = all
    ? {}
    : {
        OR: [
          { beneficiaireId: user.id },
          { accordeeParId: user.id },
          ...(canGrant && user.departmentId
            ? [{ departmentId: user.departmentId }, { template: { departmentId: user.departmentId } }]
            : []),
        ],
      };
  const include = {
    beneficiaire: { select: { name: true } },
    accordeePar: { select: { name: true } },
    revoqueePar: { select: { name: true } },
    template: { select: { code: true, intitule: true, departmentId: true } },
    department: { select: { name: true } },
    _count: { select: { decisions: true } },
  } as const;

  const [actives, closed] = await Promise.all([
    prisma.activityDelegation.findMany({
      where: { AND: [scope, { revoqueeLe: null, fin: { gte: now } }] },
      include,
      orderBy: { fin: "asc" },
    }),
    prisma.activityDelegation.findMany({
      where: { AND: [scope, { OR: [{ revoqueeLe: { not: null } }, { fin: { lt: now } }] }] },
      include,
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);
  if (!canGrant && actives.length === 0 && closed.length === 0) redirect("/activites/mes-activites");

  const [users, templates, departments] = canGrant
    ? await Promise.all([
        prisma.user.findMany({ where: { isActive: true, id: { not: user.id } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
        prisma.activityTemplate.findMany({
          where: { statut: { not: "ARCHIVE" }, ...(all ? {} : { departmentId: user.departmentId ?? "__aucun__" }) },
          select: { id: true, code: true, intitule: true },
          orderBy: { code: "asc" },
        }),
        prisma.department.findMany({
          where: all ? {} : { id: user.departmentId ?? "__aucun__" },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        }),
      ])
    : [[], [], []];

  const row = (d: (typeof actives)[number], active: boolean) => {
    const scopeDepartmentId = d.template ? d.template.departmentId : d.departmentId;
    const canRevoke = active && (d.accordeeParId === user.id || canGrantDelegation(user, scopeDepartmentId));
    return (
      <li key={d.id} className="flex flex-col gap-2 px-3 py-2.5 text-sm sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-0.5">
          <p className="font-medium">
            {d.beneficiaire.name}
            <span className="font-normal text-muted-foreground">
              {" "}
              · {d.template ? `${d.template.code} — ${d.template.intitule}` : `toutes les activités : ${d.department?.name ?? "—"}`}
            </span>
          </p>
          <p className="text-xs text-muted-foreground">
            Du {formatLomeDate(d.debut)} au {formatLomeDate(d.fin)} · accordée par {d.accordeePar.name} · « {d.motif} »
          </p>
          {d.revoqueeLe && (
            <p className="text-xs text-muted-foreground">
              Révoquée le {formatLomeDate(d.revoqueeLe)} par {d.revoqueePar?.name ?? "—"}
              {d.motifRevocation ? ` : « ${d.motifRevocation} »` : ""}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Badge variant="outline">{d._count.decisions} auto-validation(s)</Badge>
          {d.revoqueeLe ? (
            <Badge variant="secondary">Révoquée</Badge>
          ) : !active ? (
            <Badge variant="secondary">Terminée</Badge>
          ) : d.debut > now ? (
            <Badge variant="info">À venir</Badge>
          ) : (
            <Badge variant="success">En vigueur</Badge>
          )}
          {canRevoke && <RevokeDelegationButton delegationId={d.id} />}
        </div>
      </li>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-3xl text-sm text-muted-foreground">
          Par principe, personne ne valide sa propre activité. Une délégation l&apos;autorise exceptionnellement, pour une activité ou
          un département et une période donnés, au premier niveau du circuit seulement. Chaque auto-validation est marquée comme
          telle et signalée à la personne qui a accordé la délégation.
        </p>
        {canGrant && (
          <GrantDelegationDialog
            users={users.map((u) => ({ id: u.id, label: u.name }))}
            templates={templates.map((t) => ({ id: t.id, label: `${t.code} — ${t.intitule}` }))}
            departments={departments.map((d) => ({ id: d.id, label: d.name }))}
            today={civilKey(todayCivil(now))}
          />
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">En vigueur ou à venir ({actives.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {actives.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune délégation en cours.</p>
          ) : (
            <ul className="divide-y rounded-md border">{actives.map((d) => row(d, true))}</ul>
          )}
        </CardContent>
      </Card>

      {closed.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Terminées ou révoquées</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y rounded-md border">{closed.map((d) => row(d, false))}</ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
