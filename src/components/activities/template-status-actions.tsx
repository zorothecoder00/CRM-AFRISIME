"use client";

import { Archive, FileDown, Pause, Play, RotateCcw } from "lucide-react";
import { useAction } from "@/hooks/use-action";
import { importAnnexActivityTemplates, setActivityTemplateStatut } from "@/actions/activity.actions";
import { Button } from "@/components/ui/button";
import { MotifDialog } from "@/components/activities/motif-dialog";

export function TemplateStatusActions({
  templateId,
  statut,
  scheduleCount,
}: {
  templateId: string;
  statut: "BROUILLON" | "ACTIF" | "SUSPENDU" | "ARCHIVE";
  scheduleCount: number;
}) {
  const { run, isPending } = useAction(setActivityTemplateStatut, {
    successMessage: (r) => (r.annulees ? `Statut mis à jour — ${r.annulees} occurrence(s) à venir annulée(s).` : "Statut mis à jour."),
  });

  if (statut === "ARCHIVE") return null;

  return (
    <div className="flex flex-wrap gap-2">
      {(statut === "BROUILLON" || statut === "SUSPENDU") && (
        <Button size="sm" disabled={isPending} onClick={() => run({ templateId, statut: "ACTIF" })}>
          <Play className="mr-1.5 h-4 w-4" />
          Activer
        </Button>
      )}
      {statut === "ACTIF" && (
        <MotifDialog
          title="Suspendre le modèle"
          description={`Les occurrences futures non commencées de ses ${scheduleCount} programmation(s) seront annulées ; l'historique est conservé.`}
          confirmLabel="Suspendre"
          pending={isPending}
          onConfirm={async (motif) => (await run({ templateId, statut: "SUSPENDU", motif })).ok}
          trigger={
            <Button size="sm" variant="outline">
              <Pause className="mr-1.5 h-4 w-4" />
              Suspendre
            </Button>
          }
        />
      )}
      {statut === "SUSPENDU" && (
        <Button size="sm" variant="outline" disabled={isPending} onClick={() => run({ templateId, statut: "BROUILLON" })}>
          <RotateCcw className="mr-1.5 h-4 w-4" />
          Repasser en brouillon
        </Button>
      )}
      <MotifDialog
        title="Archiver le modèle"
        description="Un modèle archivé ne génère plus d'occurrences et ne peut plus être modifié. Ses occurrences passées restent consultables."
        confirmLabel="Archiver"
        destructive
        pending={isPending}
        onConfirm={async (motif) => (await run({ templateId, statut: "ARCHIVE", motif })).ok}
        trigger={
          <Button size="sm" variant="outline">
            <Archive className="mr-1.5 h-4 w-4" />
            Archiver
          </Button>
        }
      />
    </div>
  );
}

export function ImportAnnexButton() {
  const { run, isPending } = useAction(importAnnexActivityTemplates, {
    successMessage: (r) => (r.importes ? `${r.importes} modèle(s) importé(s) en brouillon.` : "Tous les modèles de référence existent déjà."),
  });
  return (
    <Button variant="outline" disabled={isPending} onClick={() => run()}>
      <FileDown className="mr-2 h-4 w-4" />
      Importer les modèles de référence
    </Button>
  );
}
