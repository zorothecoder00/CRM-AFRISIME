import { getAppSession } from "@/lib/auth";
import { ActivityNav, type ActivityNavItem } from "@/components/activities/activity-nav";
import { canConfigureActivities, canReadAllActivities } from "@/lib/activities/access";

export default async function ActivitiesLayout({ children }: { children: React.ReactNode }) {
  const session = await getAppSession();
  const user = session!.user;

  const items: ActivityNavItem[] = [
    { href: "/activites/mes-activites", label: "Mes activités" },
    { href: "/activites/calendrier", label: "Calendrier" },
  ];
  if (canReadAllActivities(user)) {
    items.push(
      { href: "/activites/bibliotheque", label: "Bibliothèque" },
      { href: "/activites/programmations", label: "Programmations" }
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
