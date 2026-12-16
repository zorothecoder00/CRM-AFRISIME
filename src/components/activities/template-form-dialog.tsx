"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Pencil, Plus } from "lucide-react";
import { useAction } from "@/hooks/use-action";
import { createActivityTemplate, updateActivityTemplate } from "@/actions/activity.actions";
import {
  PRIORITES,
  activityTemplateSchema,
  type ActivityTemplateInput,
} from "@/lib/validations/activity.schema";
import { PRIORITE_LABELS } from "@/lib/activities/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { OptionSelect, type Option } from "@/components/activities/option-select";
import { AssigneeFields } from "@/components/activities/assignee-fields";

const EMPTY: ActivityTemplateInput = {
  intitule: "",
  description: "",
  categorie: undefined as unknown as ActivityTemplateInput["categorie"],
  departmentId: "",
  prioriteDefaut: "NORMALE",
  responsableId: "",
  equipeId: "",
  superviseurId: "",
  livrables: "",
  indicateurs: "",
  circuitValidation: "",
};

export function TemplateFormDialog({
  template,
  departments,
  users,
  teams,
  categories,
  allowNoDepartment,
}: {
  /** Absent = création. */
  template?: { id: string } & ActivityTemplateInput;
  departments: Option[];
  users: Option[];
  teams: Option[];
  /** Catégories actives (et celle du modèle, même désactivée). */
  categories: Option[];
  /** Seuls les gestionnaires de tous les départements peuvent laisser le département vide. */
  allowNoDepartment: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const defaults: ActivityTemplateInput = template
    ? { ...EMPTY, ...template }
    : { ...EMPTY, departmentId: !allowNoDepartment && departments.length === 1 ? departments[0].id : "" };

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors },
  } = useForm<ActivityTemplateInput>({ resolver: zodResolver(activityTemplateSchema), defaultValues: defaults });

  const create = useAction(createActivityTemplate, { successMessage: (r) => `Modèle ${r.code} créé (brouillon).` });
  const update = useAction(updateActivityTemplate, { successMessage: "Modèle mis à jour." });
  const isPending = create.isPending || update.isPending;

  async function onSubmit(data: ActivityTemplateInput) {
    const result = template ? await update.run(template.id, data) : await create.run(data);
    if (!result.ok) return;
    setOpen(false);
    if (!template && "data" in result && result.data && "id" in result.data) {
      router.push(`/activites/bibliotheque/${result.data.id}`);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) reset(defaults);
      }}
    >
      <DialogTrigger asChild>
        {template ? (
          <Button variant="outline" size="sm">
            <Pencil className="mr-1.5 h-4 w-4" />
            Modifier
          </Button>
        ) : (
          <Button>
            <Plus className="mr-2 h-4 w-4" />
            Nouveau modèle
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{template ? "Modifier le modèle" : "Nouveau modèle d'activité"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="intitule">Intitulé</Label>
            <Input id="intitule" placeholder="Ex : Clôture journalière de caisse" {...register("intitule")} />
            {errors.intitule && <p className="text-sm text-destructive">{errors.intitule.message}</p>}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label>Catégorie</Label>
              <OptionSelect
                value={watch("categorie")}
                onChange={(v) => setValue("categorie", v as ActivityTemplateInput["categorie"], { shouldValidate: true })}
                options={categories}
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
            <div className="space-y-2">
              <Label>Priorité par défaut</Label>
              <OptionSelect
                value={watch("prioriteDefaut")}
                onChange={(v) => setValue("prioriteDefaut", v as ActivityTemplateInput["prioriteDefaut"])}
                options={PRIORITES.map((p) => ({ id: p, label: PRIORITE_LABELS[p] }))}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <AssigneeFields
              responsableId={watch("responsableId")}
              equipeId={watch("equipeId")}
              users={users}
              teams={teams}
              noneLabel="À définir à la programmation"
              onChange={(v) => {
                setValue("responsableId", v.responsableId);
                setValue("equipeId", v.equipeId, { shouldValidate: true });
              }}
              error={errors.equipeId?.message}
            />
            <div className="space-y-2">
              <Label>Superviseur / validateur (par défaut)</Label>
              <OptionSelect
                value={watch("superviseurId")}
                onChange={(v) => setValue("superviseurId", v, { shouldValidate: true })}
                options={users}
                noneLabel="À définir à la programmation"
              />
              {errors.superviseurId && <p className="text-sm text-destructive">{errors.superviseurId.message}</p>}
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="description">Description / procédure</Label>
            <Textarea id="description" rows={4} placeholder="Étapes et consignes d'exécution" {...register("description")} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="livrables">Livrables attendus</Label>
            <Textarea id="livrables" rows={2} placeholder="Rapport, état, justificatif, preuve…" {...register("livrables")} />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="indicateurs">Indicateurs / critères de réussite</Label>
              <Textarea id="indicateurs" rows={2} {...register("indicateurs")} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="circuitValidation">Circuit de validation</Label>
              <Textarea id="circuitValidation" rows={2} placeholder="Qui contrôle, selon quelles règles" {...register("circuitValidation")} />
            </div>
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={isPending}>
              {template ? "Enregistrer" : "Créer le modèle"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
