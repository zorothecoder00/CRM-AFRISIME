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
import {
  OBJECTIF_OPERATEURS,
  OBJECTIF_OPERATEUR_LABELS,
  describeObjective,
  type ObjectifOperateur,
} from "@/lib/activities/objectives";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { OptionSelect } from "@/components/activities/option-select";
import { AFRIGES_CHIFFRES, afrigesChiffreLabel, isAfrigesLien } from "@/lib/activities/afriges-catalog";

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
  objectifOperateur: ObjectifOperateur | null;
  objectifValeur: number | null;
  objectifValeur2: number | null;
  objectifUnite: string | null;
  objectifReponse: string | null;
  cleAfriges: string | null;
};

/** Checklist d'un modèle : étapes ordonnées, obligatoires ou facultatives. */
export function ChecklistEditor({
  templateId,
  steps,
  canManage,
  donneesLiees,
}: {
  templateId: string;
  steps: ChecklistStepRow[];
  canManage: boolean;
  /** Données liées du modèle : une source AfriGes permet de pré-remplir les étapes « Nombre ». */
  donneesLiees?: string;
}) {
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
                  {describeObjective(s.typeReponse, s) && <Badge variant="success">Objectif : {describeObjective(s.typeReponse, s)}</Badge>}
                  {s.cleAfriges && <Badge variant="info">Pré-rempli par AfriGes : {afrigesChiffreLabel(donneesLiees, s.cleAfriges)}</Badge>}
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
                  <StepFormDialog templateId={templateId} step={s} donneesLiees={donneesLiees} />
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
      {canManage && <StepFormDialog templateId={templateId} donneesLiees={donneesLiees} />}
      <p className="text-xs text-muted-foreground">
        Modifier la checklist ne change pas les activités déjà démarrées : chaque occurrence garde la checklist en vigueur à son démarrage.
      </p>
    </div>
  );
}

function StepFormDialog({ templateId, step, donneesLiees }: { templateId: string; step?: ChecklistStepRow; donneesLiees?: string }) {
  const [open, setOpen] = useState(false);
  const defaults: ChecklistStepInput = {
    intitule: step?.intitule ?? "",
    consigne: step?.consigne ?? "",
    obligatoire: step?.obligatoire ?? true,
    typeReponse: step?.typeReponse ?? "CASE",
    choixTexte: step?.choix.join("\n") ?? "",
    pieceJointeRequise: step?.pieceJointeRequise ?? false,
    formatsAutorises: (step?.formatsAutorises ?? []) as ChecklistStepInput["formatsAutorises"],
    objectifOperateur: step?.objectifOperateur ?? null,
    objectifValeur: step?.objectifValeur ?? null,
    objectifValeur2: step?.objectifValeur2 ?? null,
    objectifUnite: step?.objectifUnite ?? "",
    objectifReponse: step?.objectifReponse ?? null,
    cleAfriges: step?.cleAfriges ?? null,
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
  const operateur = watch("objectifOperateur") ?? null;
  const choixSaisis = (watch("choixTexte") ?? "").split("\n").map((c) => c.trim()).filter(Boolean);
  // Champ numérique vide → null (et non NaN, qui bloquerait l'envoi sans message).
  const asNumber = { setValueAs: (v: string) => (v === "" || v === null || v === undefined ? null : Number(String(v).replace(",", "."))) };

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
          {(typeReponse === "NOMBRE" || typeReponse === "OUI_NON" || typeReponse === "CHOIX") && (
            <div className="space-y-2 rounded-md border p-2.5">
              <Label>Objectif mesurable (facultatif)</Label>
              {typeReponse === "NOMBRE" ? (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                  <OptionSelect
                    value={operateur ?? ""}
                    onChange={(v) => setValue("objectifOperateur", (v || null) as ChecklistStepInput["objectifOperateur"], { shouldValidate: true })}
                    options={OBJECTIF_OPERATEURS.map((o) => ({ id: o, label: OBJECTIF_OPERATEUR_LABELS[o] }))}
                    noneLabel="Aucun objectif"
                  />
                  {operateur && (
                    <>
                      <Input inputMode="decimal" placeholder="Valeur" aria-label="Valeur cible" {...register("objectifValeur", asNumber)} />
                      {operateur === "ENTRE" ? (
                        <Input inputMode="decimal" placeholder="et" aria-label="Seconde valeur" {...register("objectifValeur2", asNumber)} />
                      ) : (
                        <span />
                      )}
                      <Input placeholder="Unité (FCFA, %…)" aria-label="Unité" maxLength={20} {...register("objectifUnite")} />
                    </>
                  )}
                </div>
              ) : (
                <OptionSelect
                  value={watch("objectifReponse") ?? ""}
                  onChange={(v) => setValue("objectifReponse", v || null, { shouldValidate: true })}
                  options={
                    typeReponse === "OUI_NON"
                      ? [
                          { id: "OUI", label: "Réponse attendue : Oui" },
                          { id: "NON", label: "Réponse attendue : Non" },
                        ]
                      : choixSaisis.map((c) => ({ id: c, label: `Réponse attendue : ${c}` }))
                  }
                  noneLabel="Aucun objectif"
                />
              )}
              {(errors.objectifValeur || errors.objectifValeur2 || errors.objectifReponse) && (
                <p className="text-sm text-destructive">
                  {errors.objectifValeur?.message ?? errors.objectifValeur2?.message ?? errors.objectifReponse?.message}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                La valeur saisie est comparée à l&apos;objectif dès l&apos;enregistrement de l&apos;étape ; le taux d&apos;atteinte est suivi
                dans les tableaux de bord.
              </p>
            </div>
          )}
          {typeReponse === "NOMBRE" && isAfrigesLien(donneesLiees) && (
            <div className="space-y-2 rounded-md border p-2.5">
              <Label>Pré-remplir avec un chiffre AfriGes (facultatif)</Label>
              <OptionSelect
                value={watch("cleAfriges") ?? ""}
                onChange={(v) => setValue("cleAfriges", v || null)}
                options={AFRIGES_CHIFFRES[donneesLiees].map((c) => ({ id: c.cle, label: c.label }))}
                noneLabel="Saisie manuelle"
              />
              <p className="text-xs text-muted-foreground">
                Le collaborateur trouve la valeur déjà saisie depuis AfriGes ; il la vérifie et l&apos;enregistre. S&apos;il la modifie, l&apos;écart avec AfriGes est
                signalé.
              </p>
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
