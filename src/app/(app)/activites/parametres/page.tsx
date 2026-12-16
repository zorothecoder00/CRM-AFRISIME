import Link from "next/link";
import { redirect } from "next/navigation";
import { getAppSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ActivitySettingsForm, RunEngineButton } from "@/components/activities/settings-form";
import { CategoryManager } from "@/components/activities/category-manager";
import { canConfigureActivities } from "@/lib/activities/access";
import { getActivitySettings } from "@/lib/activities/engine";
import { formatLomeDateTime } from "@/lib/activities/time";

const DECLENCHEURS: Record<string, string> = {
  cron: "Traitement quotidien",
  manuel: "Relance manuelle",
  parametres: "Changement de paramètres",
  creation_programmation: "Nouvelle programmation",
  modification_programmation: "Programmation modifiée",
  reactivation_programmation: "Programmation réactivée",
  activation_modele: "Modèle activé",
};

export default async function ActivitySettingsPage() {
  const session = await getAppSession();
  if (!canConfigureActivities(session!.user)) redirect("/activites/mes-activites");

  const [settings, runs, holidayCount, categories] = await Promise.all([
    getActivitySettings(),
    prisma.activityEngineRun.findMany({ orderBy: { startedAt: "desc" }, take: 15 }),
    prisma.holiday.count(),
    prisma.activityCategory.findMany({
      orderBy: [{ ordre: "asc" }, { libelle: "asc" }],
      select: { code: true, libelle: true, actif: true, _count: { select: { templates: true } } },
    }),
  ]);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Calendrier de travail</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <ActivitySettingsForm
            initial={{
              joursOuvres: settings.joursOuvres,
              heureDebutDefaut: settings.heureDebutDefaut,
              heureEcheanceDefaut: settings.heureEcheanceDefaut,
              horizonJours: settings.horizonJours,
              delaiValidationHeures: settings.delaiValidationHeures,
              rappelAvantHeures: settings.rappelAvantHeures,
              rappelProcheMinutes: settings.rappelProcheMinutes,
              escaladeApresHeures: settings.escaladeApresHeures,
              synthesesActives: settings.synthesesActives,
            }}
          />
          <p className="border-t pt-3 text-sm text-muted-foreground">
            {holidayCount} jour(s) férié(s) ou de fermeture enregistré(s), pris en compte par toutes les programmations.{" "}
            <Link href="/administration/entites" className="text-primary hover:underline">
              Gérer les jours fériés
            </Link>
          </p>
          <p className="text-xs text-muted-foreground">Fuseau horaire de référence : Africa/Lome.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Catégories d&apos;activités</CardTitle>
        </CardHeader>
        <CardContent>
          <CategoryManager
            categories={categories.map((c) => ({ code: c.code, libelle: c.libelle, actif: c.actif, modeles: c._count.templates }))}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Moteur de récurrence</CardTitle>
          <RunEngineButton />
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Le moteur tourne chaque jour et génère les occurrences sur les {settings.horizonJours} prochains jours. Une
            relance ne crée jamais de doublon.
          </p>
          <p className="text-sm text-muted-foreground">
            Rappels, retards, escalades et synthèse sont envoyés chaque matin avec ce traitement quotidien ; chaque alerte
            n&apos;est envoyée qu&apos;une fois. L&apos;alerte « échéance proche » n&apos;est ponctuelle que si les rappels sont
            déclenchés toutes les heures.
          </p>
          {runs.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucun passage enregistré.</p>
          ) : (
            <ul className="divide-y rounded-md border text-sm">
              {runs.map((r) => {
                const erreurs = Array.isArray(r.erreurs) ? (r.erreurs as { scheduleId: string; erreur: string }[]) : [];
                return (
                  <li key={r.id} className="space-y-1 px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span>{DECLENCHEURS[r.declencheur] ?? r.declencheur}</span>
                      <span className="text-xs text-muted-foreground">{formatLomeDateTime(r.startedAt)}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Badge variant="secondary">{r.creees} créée(s)</Badge>
                      {!r.finishedAt && <Badge variant="warning">Interrompu</Badge>}
                      {erreurs.length > 0 && <Badge variant="destructive">{erreurs.length} erreur(s)</Badge>}
                    </div>
                    {erreurs.map((e) => (
                      <p key={e.scheduleId} className="text-xs text-destructive">
                        {e.erreur}
                      </p>
                    ))}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
