"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarPlus, Zap } from "lucide-react";
import { useAction } from "@/hooks/use-action";
import { addExceptionalOccurrence, createPunctualActivity } from "@/actions/activity-punctual.actions";
import {
  CATEGORIES,
  PRIORITES,
  exceptionalOccurrenceSchema,
  punctualActivitySchema,
  type ExceptionalOccurrenceInput,
  type PunctualActivityInput,
} from "@/lib/validations/activity.schema";
import { CATEGORIE_LABELS, PRIORITE_LABELS } from "@/lib/activities/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { OptionSelect, type Option } from "@/components/activities/option-select";
import { AssigneeFields } from "@/components/activities/assignee-fields";

type Timing = { debut: string; echeance: string };

/** Début et échéance (heure de Lomé), responsable, superviseur, priorité. */
function TimingFields({
  register,
  watch,
  setValue,
  errors,
  users,
  teams,
}: {
  // Formulaires différents, mêmes champs : typage volontairement souple.
  register: (name: "debut" | "echeance") => object;
  watch: (name: string) => string | undefined;
  setValue: (name: "responsableId" | "equipeId" | "superviseurId" | "priorite", value: string, opts?: object) => void;
  errors: Record<string, { message?: string } | undefined>;
  users: Option[];
  teams: Option[];
}) {
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="debut">Début</Label>
          <Input id="debut" type="datetime-local" {...register("debut")} />
          {errors.debut && <p className="text-sm text-destructive">{errors.debut.message}</p>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="echeance">Échéance</Label>
          <Input id="echeance" type="datetime-local" {...register("echeance")} />
          {errors.echeance && <p className="text-sm text-destructive">{errors.echeance.message}</p>}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="sm:col-span-3">
          <AssigneeFields
            responsableId={watch("responsableId")}
            equipeId={watch("equipeId")}
            users={users}
            teams={teams}
            onChange={(v) => {
              setValue("responsableId", v.responsableId, { shouldValidate: true });
              setValue("equipeId", v.equipeId, { shouldValidate: true });
            }}
            error={errors.responsableId?.message ?? errors.equipeId?.message}
          />
        </div>
        <div className="space-y-2">
          <Label>Superviseur / validateur</Label>
          <OptionSelect
            value={watch("superviseurId")}
            onChange={(v) => setValue("superviseurId", v, { shouldValidate: true })}
            options={users}
            noneLabel="Responsables du département"
          />
          {errors.superviseurId && <p className="text-sm text-destructive">{errors.superviseurId.message}</p>}
        </div>
        <div className="space-y-2">
          <Label>Priorité</Label>
          <OptionSelect
            value={watch("priorite")}
            onChange={(v) => setValue("priorite", v)}
            options={PRIORITES.map((p) => ({ id: p, label: PRIORITE_LABELS[p] }))}
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Heures de Lomé. Le responsable est prévenu dès la création, puis rappelé avant l&apos;échéance.</p>
    </>
  );
}

/** Nouvelle activité ponctuelle : réunion exceptionnelle, visite fournisseur, campagne spéciale… */
export function PunctualActivityDialog({
  departments,
  users,
  teams,
  allowNoDepartment,
  defaults,
}: {
  departments: Option[];
  users: Option[];
  teams: Option[];
  allowNoDepartment: boolean;
  defaults: Timing;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const initial: PunctualActivityInput = {
    intitule: "",
    description: "",
    categorie: undefined as unknown as PunctualActivityInput["categorie"],
    departmentId: !allowNoDepartment && departments.length === 1 ? departments[0].id : "",
    livrables: "",
    priorite: "NORMALE",
    responsableId: "",
    equipeId: "",
    superviseurId: "",
    ...defaults,
  };
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors },
  } = useForm<PunctualActivityInput>({ resolver: zodResolver(punctualActivitySchema) as never, defaultValues: initial });
  const { run, isPending } = useAction(createPunctualActivity, { successMessage: (r) => `Activité ponctuelle ${r.code} créée.` });

  async function onSubmit() {
    const result = await run(watch());
    if (result.ok) {
      setOpen(false);
      router.push(`/activites/occurrences/${result.data.instanceId}`);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) reset(initial);
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Zap className="mr-1.5 h-4 w-4" />
          Activité ponctuelle
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader className="flex-col items-start gap-1">
          <DialogTitle>Nouvelle activité ponctuelle</DialogTitle>
          <DialogDescription>
            Une activité exceptionnelle, à faire une seule fois (réunion exceptionnelle, visite fournisseur, campagne spéciale…). Elle suit
            ensuite le même circuit d&apos;exécution et de contrôle que les activités récurrentes.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="intitule">Intitulé</Label>
            <Input id="intitule" placeholder="Ex : Visite du fournisseur Lomé Distribution" {...register("intitule")} />
            {errors.intitule && <p className="text-sm text-destructive">{errors.intitule.message}</p>}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Catégorie</Label>
              <OptionSelect
                value={watch("categorie")}
                onChange={(v) => setValue("categorie", v as PunctualActivityInput["categorie"], { shouldValidate: true })}
                options={CATEGORIES.map((c) => ({ id: c, label: CATEGORIE_LABELS[c] }))}
              />
              {errors.categorie && <p className="text-sm text-destructive">{errors.categorie.message}</p>}
            </div>
            <div className="space-y-2">
              <Label>Département</Label>
              <OptionSelect
                value={watch("departmentId")}
                onChange={(v) => setValue("departmentId", v)}
                options={departments}
                noneLabel={allowNoDepartment ? "Aucun (transversal)" : undefined}
              />
            </div>
          </div>
          <TimingFields
            register={register as never}
            watch={watch as never}
            setValue={setValue as never}
            errors={errors as never}
            users={users}
            teams={teams}
          />
          <div className="space-y-2">
            <Label htmlFor="description">Consignes</Label>
            <Textarea id="description" rows={3} placeholder="Ce qu'il faut faire, points d'attention" {...register("description")} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="livrables">Livrables attendus</Label>
            <Textarea id="livrables" rows={2} placeholder="Compte rendu, rapport, justificatifs…" {...register("livrables")} />
          </div>
          <p className="text-xs text-muted-foreground">
            Une checklist peut être ajoutée ensuite depuis la fiche de l&apos;activité, avant que le responsable ne la démarre.
          </p>
          <div className="flex justify-end">
            <Button type="submit" disabled={isPending}>
              Créer l&apos;activité
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Occurrence exceptionnelle d'un modèle récurrent (ex. inventaire exceptionnel). */
export function ExceptionalOccurrenceDialog({
  templateId,
  users,
  teams,
  defaults,
}: {
  templateId: string;
  users: Option[];
  teams: Option[];
  defaults: Timing & { responsableId: string; equipeId: string; superviseurId: string; priorite: ExceptionalOccurrenceInput["priorite"] };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const initial: ExceptionalOccurrenceInput = { templateId, motif: "", ...defaults };
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors },
  } = useForm<ExceptionalOccurrenceInput>({ resolver: zodResolver(exceptionalOccurrenceSchema) as never, defaultValues: initial });
  const { run, isPending } = useAction(addExceptionalOccurrence, { successMessage: "Occurrence exceptionnelle créée." });

  async function onSubmit() {
    const result = await run(watch());
    if (result.ok) {
      setOpen(false);
      router.push(`/activites/occurrences/${result.data.instanceId}`);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) reset(initial);
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <CalendarPlus className="mr-1.5 h-4 w-4" />
          Occurrence exceptionnelle
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader className="flex-col items-start gap-1">
          <DialogTitle>Ajouter une occurrence exceptionnelle</DialogTitle>
          <DialogDescription>
            Une exécution supplémentaire de cette activité, en dehors de sa programmation (ex. un inventaire exceptionnel). Elle est comptée
            comme activité ponctuelle.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <TimingFields
            register={register as never}
            watch={watch as never}
            setValue={setValue as never}
            errors={errors as never}
            users={users}
            teams={teams}
          />
          <div className="space-y-2">
            <Label htmlFor="motif">Motif</Label>
            <Textarea id="motif" rows={2} placeholder="Pourquoi cette occurrence exceptionnelle ?" {...register("motif")} />
            {errors.motif && <p className="text-sm text-destructive">{errors.motif.message}</p>}
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={isPending}>
              Créer l&apos;occurrence
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
