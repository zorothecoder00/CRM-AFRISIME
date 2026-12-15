import { redirect } from "next/navigation";
import { getAppSession } from "@/lib/auth";
import { canReadAllActivities } from "@/lib/activities/access";

// Entrée du module : tableau de bord pour qui voit toutes les activités,
// espace personnel pour les autres.
export default async function ActivitiesIndexPage() {
  const session = await getAppSession();
  redirect(canReadAllActivities(session!.user) ? "/activites/tableau-de-bord" : "/activites/mes-activites");
}
