import Link from "next/link";
import { ContextualBackLink } from "@/components/ui/contextual-back-link";
import { getAppSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { projectVisibilityWhere } from "@/lib/portal-scope";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toneForStatus } from "@/lib/status-tone";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { materialTone } from "@/lib/card-tones";

const STATUS_LABELS: Record<string, string> = {
  PLANIFIE: "Planifié",
  EN_COURS: "En cours",
  EN_PAUSE: "En pause",
  TERMINE: "Terminé",
  ANNULE: "Annulé",
};

/**
 * Sélecteur de projet pour Project Studio -- les fonctionnalités du cahier
 * des charges sont toutes rattachées à un projet précis (WBS, budget,
 * risques... d'UN projet), donc cette page choisit d'abord le projet avant
 * de renvoyer vers /projets/studio/[projectId].
 */
export default async function ProjectStudioPickerPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  const { from } = await searchParams;
  const session = await getAppSession();
  const scope = projectVisibilityWhere(session!.user.roleKey, session!.user.id);

  const projects = await prisma.project.findMany({
    where: { deletedAt: null, ...scope },
    select: { id: true, nom: true, statut: true, department: { select: { name: true } } },
    orderBy: { updatedAt: "desc" },
  });

  return (
    <div className="space-y-6">
      <ContextualBackLink from={from} fallback={{ href: "/projets/portefeuille", label: "Retour au portefeuille de projets" }} />
      <div className="flex items-start gap-3">
        <div className="mt-0.5 rounded-lg bg-primary/10 p-2">
          <Sparkles className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold">Project Studio</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Choisissez un projet pour ouvrir sa conception, sa planification, son budget, ses risques, sa qualité,
            son exécution et son suivi-évaluation.
          </p>
        </div>
      </div>

      {projects.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucun projet accessible pour le moment.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {projects.map((p, i) => (
            <Link key={p.id} href={`/projets/studio/${p.id}`}>
              <Card className={cn("h-full transition-all hover:-translate-y-0.5 hover:brightness-95", materialTone(i))}>
                <CardHeader>
                  <CardTitle className="text-base">{p.nom}</CardTitle>
                </CardHeader>
                <CardContent className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">{p.department.name}</span>
                  <Badge variant={toneForStatus(p.statut)}>{STATUS_LABELS[p.statut]}</Badge>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
