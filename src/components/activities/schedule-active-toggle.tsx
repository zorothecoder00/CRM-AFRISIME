"use client";

import { Pause, Play } from "lucide-react";
import { useAction } from "@/hooks/use-action";
import { setActivityScheduleActif } from "@/actions/activity.actions";
import { Button } from "@/components/ui/button";
import { MotifDialog } from "@/components/activities/motif-dialog";

export function ScheduleActiveToggle({ scheduleId, actif }: { scheduleId: string; actif: boolean }) {
  const { run, isPending } = useAction(setActivityScheduleActif, {
    successMessage: (r) =>
      actif
        ? `Programmation suspendue — ${r.annulees} occurrence(s) à venir annulée(s).`
        : `Programmation réactivée — ${r.creees} occurrence(s) générée(s).`,
  });

  return (
    <MotifDialog
      title={actif ? "Suspendre la programmation" : "Réactiver la programmation"}
      description={
        actif
          ? "Aucune nouvelle occurrence ne sera générée pendant la suspension ; les occurrences à venir non commencées sont annulées."
          : "Les occurrences seront de nouveau générées à partir d'aujourd'hui."
      }
      confirmLabel={actif ? "Suspendre" : "Réactiver"}
      pending={isPending}
      onConfirm={async (motif) => (await run({ scheduleId, actif: !actif, motif })).ok}
      trigger={
        <Button variant="ghost" size="sm">
          {actif ? <Pause className="mr-1.5 h-4 w-4" /> : <Play className="mr-1.5 h-4 w-4" />}
          {actif ? "Suspendre" : "Réactiver"}
        </Button>
      }
    />
  );
}
