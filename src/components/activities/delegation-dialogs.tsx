"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Ban, Plus } from "lucide-react";
import { useAction } from "@/hooks/use-action";
import { createActivityDelegation, revokeActivityDelegation } from "@/actions/activity-delegation.actions";
import { activityDelegationSchema, type ActivityDelegationInput } from "@/lib/validations/activity.schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { OptionSelect, type Option } from "@/components/activities/option-select";

/** Accorder une délégation d'auto-validation, sur une activité précise ou tout un département. */
export function GrantDelegationDialog({
  users,
  templates,
  departments,
  today,
}: {
  users: Option[];
  /** Activités (modèles) du périmètre de l'utilisateur. */
  templates: Option[];
  /** Départements du périmètre de l'utilisateur. */
  departments: Option[];
  /** AAAA-MM-JJ, heure de Lomé. */
  today: string;
}) {
  const [open, setOpen] = useState(false);
  const defaults: ActivityDelegationInput = {
    beneficiaireId: "",
    portee: "MODELE",
    templateId: "",
    departmentId: "",
    debut: today,
    fin: today,
    motif: "",
  };
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors },
  } = useForm<ActivityDelegationInput>({ resolver: zodResolver(activityDelegationSchema), defaultValues: defaults });
  const { run, isPending } = useAction(createActivityDelegation, { successMessage: "Délégation accordée." });
  const portee = watch("portee");

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) reset(defaults);
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <Plus className="mr-1.5 h-4 w-4" />
          Accorder une délégation
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Accorder une délégation d&apos;auto-validation</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={handleSubmit(async (data) => {
            const result = await run(data);
            if (result.ok) setOpen(false);
          })}
          className="space-y-4"
        >
          <div className="space-y-2">
            <Label>Bénéficiaire</Label>
            <OptionSelect value={watch("beneficiaireId")} onChange={(v) => setValue("beneficiaireId", v, { shouldValidate: true })} options={users} />
            {errors.beneficiaireId && <p className="text-sm text-destructive">{errors.beneficiaireId.message}</p>}
          </div>
          <div className="space-y-2">
            <Label>Périmètre</Label>
            <OptionSelect
              value={portee}
              onChange={(v) => setValue("portee", (v || "MODELE") as ActivityDelegationInput["portee"])}
              options={[
                { id: "MODELE", label: "Une activité précise" },
                { id: "DEPARTEMENT", label: "Toutes les activités d'un département" },
              ]}
            />
          </div>
          {portee === "MODELE" ? (
            <div className="space-y-2">
              <Label>Activité</Label>
              <OptionSelect value={watch("templateId")} onChange={(v) => setValue("templateId", v, { shouldValidate: true })} options={templates} />
              {errors.templateId && <p className="text-sm text-destructive">{errors.templateId.message}</p>}
            </div>
          ) : (
            <div className="space-y-2">
              <Label>Département</Label>
              <OptionSelect value={watch("departmentId")} onChange={(v) => setValue("departmentId", v, { shouldValidate: true })} options={departments} />
              {errors.departmentId && <p className="text-sm text-destructive">{errors.departmentId.message}</p>}
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="debut">Du</Label>
              <Input id="debut" type="date" {...register("debut")} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="fin">Au (inclus)</Label>
              <Input id="fin" type="date" {...register("fin")} />
              {errors.fin && <p className="text-sm text-destructive">{errors.fin.message}</p>}
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="motif">Motif</Label>
            <Textarea id="motif" rows={2} placeholder="Ex : superviseur absent pendant ses congés, caisse tenue seule" {...register("motif")} />
            {errors.motif && <p className="text-sm text-destructive">{errors.motif.message}</p>}
          </div>
          <p className="text-xs text-muted-foreground">
            Le bénéficiaire pourra valider lui-même ses activités de ce périmètre, au premier niveau du circuit seulement, pendant
            la période. Vous serez prévenu de chaque auto-validation.
          </p>
          <div className="flex justify-end">
            <Button type="submit" disabled={isPending}>
              Accorder
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function RevokeDelegationButton({ delegationId }: { delegationId: string }) {
  const { run, isPending } = useAction(revokeActivityDelegation, { successMessage: "Délégation révoquée." });
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={isPending}
      onClick={() => {
        const motif = window.prompt("Motif de la révocation :");
        if (motif && motif.trim().length >= 3) run({ delegationId, motif });
      }}
    >
      <Ban className="mr-1.5 h-4 w-4" />
      Révoquer
    </Button>
  );
}
