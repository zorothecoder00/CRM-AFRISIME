import { getAppSession } from "@/lib/auth";
import { ActivityNav, type ActivityNavItem } from "@/components/activities/activity-nav";
import { prisma } from "@/lib/prisma";
import {
  canConfigureActivities,
  canManageAllActivities,
  canDoActivitySomewhere,
  canReadAllActivities,
} from "@/lib/activities/access";
import { PunctualActivityDialog } from "@/components/activities/punctual-dialogs";
import { toLomeLocalInput } from "@/lib/activities/time";
import { teamOptions } from "@/lib/activities/teams";
import { categoryOptions, getActivityCategories } from "@/lib/activities/categories";

export default async function ActivitiesLayout({ children }: { children: React.ReactNode }) {
  const session = await getAppSession();
  const user = session!.user;

  const readAll = canReadAllActivities(user);
  const items: ActivityNavItem[] = [
    ...(readAll
      ? [
          { href: "/activites/tableau-de-bord", label: "Tableau de bord" },
          { href: "/activites/indicateurs", label: "Indicateurs consolidés" },
        ]
      : []),
    { href: "/activites/mes-activites", label: "Mes activités" },
    { href: "/activites/calendrier", label: "Calendrier" },
  ];
  // Contrôle : gestionnaires, toute personne désignée superviseur ou
  // validatrice, et les bénéficiaires d'une délégation d'auto-validation.
  const canValidate = canDoActivitySomewhere(user, "validate");
  const [designated, delegations] = await Promise.all([
    canValidate
      ? Promise.resolve(0)
      : prisma.activityInstance.count({ where: { OR: [{ superviseurId: user.id }, { validateurAttenduId: user.id }] }, take: 1 }),
    prisma.activityDelegation.count({ where: { beneficiaireId: user.id, revoqueeLe: null, fin: { gte: new Date() } }, take: 1 }),
  ]);
  if (canValidate || designated > 0 || delegations > 0) {
    items.push({ href: "/activites/validation", label: "Suivi et validation" });
  }
  if (canValidate || delegations > 0) {
    items.push({ href: "/activites/delegations", label: "Délégations" });
  }
  if (readAll) {
    items.push(
      { href: "/activites/bibliotheque", label: "Bibliothèque" },
      { href: "/activites/programmations", label: "Programmations" },
      { href: "/activites/anomalies", label: "Anomalies" },
      { href: "/activites/rapports", label: "Rapports" }
    );
  }
  if (canConfigureActivities(user)) {
    items.push({ href: "/activites/parametres", label: "Paramètres" });
  }

  // Création d'une activité ponctuelle, depuis n'importe quel onglet.
  const canCreate = canDoActivitySomewhere(user, "create");
  const manageAll = canManageAllActivities(user);
  const [departments, users, teams, categories] = canCreate
    ? await Promise.all([
        prisma.department.findMany({
          where: manageAll ? {} : { id: user.departmentId ?? "__aucun__" },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        }),
        prisma.user.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
        teamOptions(),
        getActivityCategories(),
      ])
    : [[], [], [], []];
  // Par défaut : début à l'heure pleine suivante, échéance 48 h plus tard.
  const now = new Date();
  const nextHour = new Date(Math.ceil(now.getTime() / 3_600_000) * 3_600_000);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Activités récurrentes</h1>
          <p className="text-sm text-muted-foreground">
            Planification, exécution et suivi des activités périodiques et ponctuelles de l&apos;entreprise.
          </p>
        </div>
        {canCreate && (
          <PunctualActivityDialog
            departments={departments.map((d) => ({ id: d.id, label: d.name }))}
            users={users.map((u) => ({ id: u.id, label: u.name }))}
            teams={teams}
            categories={categoryOptions(categories)}
            allowNoDepartment={manageAll}
            defaults={{ debut: toLomeLocalInput(nextHour), echeance: toLomeLocalInput(new Date(nextHour.getTime() + 48 * 3_600_000)) }}
          />
        )}
      </div>
      <ActivityNav items={items} />
      {children}
    </div>
  );
}
