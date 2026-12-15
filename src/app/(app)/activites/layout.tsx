import { getAppSession } from "@/lib/auth";
import { ActivityNav, type ActivityNavItem } from "@/components/activities/activity-nav";
import { prisma } from "@/lib/prisma";
import { canConfigureActivities, canManageSomeActivities, canReadAllActivities } from "@/lib/activities/access";

export default async function ActivitiesLayout({ children }: { children: React.ReactNode }) {
  const session = await getAppSession();
  const user = session!.user;

  const readAll = canReadAllActivities(user);
  const items: ActivityNavItem[] = [
    ...(readAll ? [{ href: "/activites/tableau-de-bord", label: "Tableau de bord" }] : []),
    { href: "/activites/mes-activites", label: "Mes activités" },
    { href: "/activites/calendrier", label: "Calendrier" },
  ];
  // Contrôle : gestionnaires, et toute personne désignée superviseur.
  const supervises =
    canManageSomeActivities(user) ||
    (await prisma.activityInstance.count({ where: { superviseurId: user.id }, take: 1 })) > 0;
  if (supervises) {
    items.push({ href: "/activites/validation", label: "Suivi et validation" });
  }
  if (readAll) {
    items.push(
      { href: "/activites/bibliotheque", label: "Bibliothèque" },
      { href: "/activites/programmations", label: "Programmations" },
      { href: "/activites/rapports", label: "Rapports" }
    );
  }
  if (canConfigureActivities(user)) {
    items.push({ href: "/activites/parametres", label: "Paramètres" });
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Activités récurrentes</h1>
        <p className="text-sm text-muted-foreground">
          Planification, exécution et suivi des activités périodiques de l&apos;entreprise.
        </p>
      </div>
      <ActivityNav items={items} />
      {children}
    </div>
  );
}
