"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowDown, ArrowUp, Paperclip, Pencil, Plus, Trash2 } from "lucide-react";
import { useAction } from "@/hooks/use-action";
import {
  addChecklistStep,
  deleteChecklistStep,
  moveChecklistStep,
  updateChecklistStep,
} from "@/actions/activity-execution.actions";
import { checklistStepSchema, FORMATS_PIECE, TYPES_REPONSE, type ChecklistStepInput } from "@/lib/validations/activity.schema";
import { FORMAT_PIECE_LABELS, TYPE_REPONSE_LABELS, formatsLabel, type TypeReponse } from "@/lib/activities/execution";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { OptionSelect } from "@/components/activities/option-select";

export type ChecklistStepRow = {
  id: string;
  ordre: number;
  intitule: string;
  consigne: string | null;
  obligatoire: boolean;
  typeReponse: TypeReponse;
  choix: string[];
  pieceJointeRequise: boolean;
  formatsAutorises: string[];
};

/** Checklist d'un modèle : étapes ordonnées, obligatoires ou facultatives. */
export function ChecklistEditor({ templateId, steps, canManage }: { templateId: string; steps: ChecklistStepRow[]; canManage: boolean }) {
  const move = useAction(moveChecklistStep);
  const remove = useAction(deleteChecklistStep, { successMessage: "Étape supprimée." });

  return (
    <div className="space-y-3">
      {steps.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Aucune étape. Sans checklist, le collaborateur soumet directement son résultat et ses preuves.
        </p>
      ) : (
        <ol className="space-y-2">
          {steps.map((s, i) => (
            <li key={s.id} className="flex items-start justify-between gap-2 rounded-md border p-2.5 text-sm">
              <div className="min-w-0 space-y-1">
                <p className="font-medium">
                  {s.ordre}. {s.intitule}
                </p>
                {s.consigne && <p className="whitespace-pre-wrap text-xs text-muted-foreground">{s.consigne}</p>}
                <div className="flex flex-wrap gap-1">
                  <Badge variant={s.obligatoire ? "default" : "outline"}>{s.obligatoire ? "Obligatoire" : "Facultative"}</Badge>
                  <Badge variant="secondary">{TYPE_REPONSE_LABELS[s.typeReponse]}</Badge>
                  {s.typeReponse === "CHOIX" && <Badge variant="outline">{s.choix.join(" / ")}</Badge>}
                  {s.pieceJointeRequise && (
                    <Badge variant="info">
                      <Paperclip className="mr-1 h-3 w-3" />
                      Pièce exigée
                    </Badge>
                  )}
                  {s.formatsAutorises.length > 0 && <Badge variant="outline">{formatsLabel(s.formatsAutorises)}</Badge>}
                </div>
              </div>
              {canManage && (
                <div className="flex shrink-0 items-center">
                  <Button variant="ghost" size="icon" className="h-7 w-7" disabled={i === 0 || move.isPending} onClick={() => move.run(s.id, "up")} aria-label="Monter">
                    <ArrowUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    disabled={i === steps.length - 1 || move.isPending}
                    onClick={() => move.run(s.id, "down")}
                    aria-label="Descendre"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </Button>
                  <StepFormDialog templateId={templateId} step={s} />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    disabled={remove.isPending}
                    onClick={() => {
                      if (window.confirm(`Supprimer l'étape « ${s.intitule} » ?`)) remove.run(s.id);
                    }}
                    aria-label="Supprimer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
      {canManage && <StepFormDialog templateId={templateId} />}
      <p className="text-xs text-muted-foreground">
        Modifier la checklist ne change pas les activités déjà démarrées : chaque occurrence garde la checklist en vigueur à son démarrage.
      </p>
    </div>
  );
}

function StepFormDialog({ templateId, step }: { templateId: string; step?: ChecklistStepRow }) {
  const [open, setOpen] = useState(false);
  const defaults: ChecklistStepInput = {
    intitule: step?.intitule ?? "",
    consigne: step?.consigne ?? "",
    obligatoire: step?.obligatoire ?? true,
    typeReponse: step?.typeReponse ?? "CASE",
    choixTexte: step?.choix.join("\n") ?? "",
    pieceJointeRequise: step?.pieceJointeRequise ?? false,
    formatsAutorises: (step?.formatsAutorises ?? []) as ChecklistStepInput["formatsAutorises"],
  };
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors },
  } = useForm<ChecklistStepInput>({ resolver: zodResolver(checklistStepSchema) as never, defaultValues: defaults });
  const add = useAction(addChecklistStep, { successMessage: "Étape ajoutée." });
  const update = useAction(updateChecklistStep, { successMessage: "Étape modifiée." });
  const typeReponse = watch("typeReponse");
  const formats = watch("formatsAutorises") ?? [];

  function toggleFormat(f: (typeof FORMATS_PIECE)[number], checked: boolean) {
    setValue("formatsAutorises", checked ? [...formats, f] : formats.filter((x) => x !== f));
  }

  async function onSubmit() {
    // Le schéma transforme choixTexte en choix : on renvoie la saisie brute
    // à l'action, qui applique la même validation.
    const raw = watch();
    const result = step ? await update.run(step.id, raw) : await add.run(templateId, raw);
    if (result.ok) setOpen(false);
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
        {step ? (
          <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Modifier">
            <Pencil className="h-3.5 w-3.5" />
          </Button>
        ) : (
          <Button variant="outline" size="sm">
            <Plus className="mr-1.5 h-4 w-4" />
            Ajouter une étape
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{step ? "Modifier l'étape" : "Nouvelle étape"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="intitule">Intitulé</Label>
            <Input id="intitule" placeholder="Ex : Compter les espèces de chaque caisse" {...register("intitule")} />
            {errors.intitule && <p className="text-sm text-destructive">{errors.intitule.message}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="consigne">Consigne (facultative)</Label>
            <Textarea id="consigne" rows={2} {...register("consigne")} />
          </div>
          <div className="space-y-2">
            <Label>Réponse attendue</Label>
            <OptionSelect
              value={typeReponse}
              onChange={(v) => setValue("typeReponse", v as ChecklistStepInput["typeReponse"], { shouldValidate: true })}
              options={TYPES_REPONSE.map((t) => ({ id: t, label: TYPE_REPONSE_LABELS[t] }))}
            />
          </div>
          {typeReponse === "CHOIX" && (
            <div className="space-y-2">
              <Label htmlFor="choixTexte">Choix proposés (un par ligne)</Label>
              <Textarea id="choixTexte" rows={3} placeholder={"Conforme\nÉcart justifié\nÉcart non justifié"} {...register("choixTexte")} />
              {errors.choixTexte && <p className="text-sm text-destructive">{errors.choixTexte.message}</p>}
            </div>
          )}
          <div className="flex items-center justify-between rounded-md border p-2.5">
            <Label htmlFor="obligatoire">Étape obligatoire avant soumission</Label>
            <Switch id="obligatoire" checked={watch("obligatoire")} onCheckedChange={(v) => setValue("obligatoire", v)} />
          </div>
          <div className="flex items-center justify-between rounded-md border p-2.5">
            <Label htmlFor="pieceJointeRequise">Pièce justificative obligatoire</Label>
            <Switch
              id="pieceJointeRequise"
              checked={watch("pieceJointeRequise")}
              onCheckedChange={(v) => setValue("pieceJointeRequise", v)}
            />
          </div>
          <div className="space-y-2 rounded-md border p-2.5">
            <Label>Formats acceptés pour la pièce</Label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {FORMATS_PIECE.map((f) => (
                <label key={f} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={formats.includes(f)} onCheckedChange={(v) => toggleFormat(f, v === true)} />
                  {FORMAT_PIECE_LABELS[f]}
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Aucun coché : tous les formats sont acceptés (PDF, image, Word, Excel, texte).</p>
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={add.isPending || update.isPending}>
              {step ? "Enregistrer" : "Ajouter"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
