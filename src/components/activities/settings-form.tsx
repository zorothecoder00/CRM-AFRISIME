"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { RefreshCw } from "lucide-react";
import { useAction } from "@/hooks/use-action";
import { runActivityEngineNow, updateActivitySettings } from "@/actions/activity.actions";
import { activitySettingsSchema, type ActivitySettingsInput } from "@/lib/validations/activity.schema";
import { WEEKDAY_SHORT } from "@/lib/activities/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export function ActivitySettingsForm({ initial }: { initial: ActivitySettingsInput }) {
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<ActivitySettingsInput>({ resolver: zodResolver(activitySettingsSchema), defaultValues: initial });
  const { run, isPending } = useAction(updateActivitySettings, { successMessage: "Paramètres enregistrés." });
  const joursOuvres = watch("joursOuvres") ?? [];

  function toggle(day: number) {
    setValue(
      "joursOuvres",
      joursOuvres.includes(day) ? joursOuvres.filter((d) => d !== day) : [...joursOuvres, day],
      { shouldValidate: true }
    );
  }

  return (
    <form onSubmit={handleSubmit(async (data) => void (await run(data)))} className="space-y-4">
      <div className="space-y-2">
        <Label>Jours ouvrés</Label>
        <div className="flex flex-wrap gap-1.5">
          {WEEK_ORDER.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => toggle(d)}
              className={cn(
                "rounded-md border px-2.5 py-1 text-sm",
                joursOuvres.includes(d) ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
              )}
            >
              {WEEKDAY_SHORT[d]}
            </button>
          ))}
        </div>
        {errors.joursOuvres && <p className="text-sm text-destructive">{errors.joursOuvres.message}</p>}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="heureDebutDefaut">Heure de début par défaut</Label>
          <Input id="heureDebutDefaut" type="time" {...register("heureDebutDefaut")} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="heureEcheanceDefaut">Échéance par défaut</Label>
          <Input id="heureEcheanceDefaut" type="time" {...register("heureEcheanceDefaut")} />
          {errors.heureEcheanceDefaut && <p className="text-sm text-destructive">{errors.heureEcheanceDefaut.message}</p>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="horizonJours">Génération anticipée (jours)</Label>
          <Input
            id="horizonJours"
            type="number"
            min={7}
            max={180}
            {...register("horizonJours", { setValueAs: (v) => (v === "" ? undefined : Number(v)) })}
          />
          {errors.horizonJours && <p className="text-sm text-destructive">{errors.horizonJours.message}</p>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="delaiValidationHeures">Délai de contrôle du superviseur (heures)</Label>
          <Input
            id="delaiValidationHeures"
            type="number"
            min={1}
            max={720}
            {...register("delaiValidationHeures", { setValueAs: (v) => (v === "" ? undefined : Number(v)) })}
          />
          {errors.delaiValidationHeures && (
            <p className="text-sm text-destructive">{errors.delaiValidationHeures.message}</p>
          )}
        </div>
      </div>
      <div className="space-y-3 border-t pt-4">
        <p className="text-sm font-medium">Notifications</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor="rappelAvantHeures">Rappel avant l&apos;échéance (heures)</Label>
          <Input
            id="rappelAvantHeures"
            type="number"
            min={1}
            max={168}
            {...register("rappelAvantHeures", { setValueAs: (v) => (v === "" ? undefined : Number(v)) })}
          />
          {errors.rappelAvantHeures && <p className="text-sm text-destructive">{errors.rappelAvantHeures.message}</p>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="rappelProcheMinutes">Alerte « échéance proche » (minutes)</Label>
          <Input
            id="rappelProcheMinutes"
            type="number"
            min={5}
            max={720}
            {...register("rappelProcheMinutes", { setValueAs: (v) => (v === "" ? undefined : Number(v)) })}
          />
          {errors.rappelProcheMinutes && <p className="text-sm text-destructive">{errors.rappelProcheMinutes.message}</p>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="escaladeApresHeures">Escalade des retards après (heures)</Label>
          <Input
            id="escaladeApresHeures"
            type="number"
            min={1}
            max={720}
            {...register("escaladeApresHeures", { setValueAs: (v) => (v === "" ? undefined : Number(v)) })}
          />
          {errors.escaladeApresHeures && <p className="text-sm text-destructive">{errors.escaladeApresHeures.message}</p>}
        </div>
        </div>
        <div className="flex items-center justify-between rounded-md border p-2.5">
          <Label htmlFor="synthesesActives">Synthèses quotidienne et hebdomadaire</Label>
          <Switch
            id="synthesesActives"
            checked={watch("synthesesActives")}
            onCheckedChange={(v) => setValue("synthesesActives", v)}
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Les changements s&apos;appliquent aux occurrences encore à générer ; les occurrences existantes ne sont pas réécrites.
      </p>
      <Button type="submit" disabled={isPending}>
        Enregistrer
      </Button>
    </form>
  );
}

export function RunEngineButton() {
  const { run, isPending } = useAction(runActivityEngineNow, {
    successMessage: (r) =>
      `Moteur exécuté : ${r.creees} occurrence(s) créée(s)${r.erreurs ? `, ${r.erreurs} programmation(s) en erreur` : ""}.`,
  });
  return (
    <Button variant="outline" size="sm" disabled={isPending} onClick={() => run()}>
      <RefreshCw className={cn("mr-1.5 h-4 w-4", isPending && "animate-spin")} />
      Relancer le moteur
    </Button>
  );
}
