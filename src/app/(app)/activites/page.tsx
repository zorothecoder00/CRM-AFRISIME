import { redirect } from "next/navigation";

// Le tableau de bord général du module arrive en Phase 4 (pilotage) ;
// l'entrée du module ouvre d'ici là l'espace personnel.
export default function ActivitiesIndexPage() {
  redirect("/activites/mes-activites");
}
