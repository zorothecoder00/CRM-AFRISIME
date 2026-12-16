"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarPlus, Pencil } from "lucide-react";
import { useAction } from "@/hooks/use-action";
import { createActivitySchedule, updateActivitySchedule } from "@/actions/activity.actions";
import {
  FREQUENCES,
  PRIORITES,
  createActivityScheduleSchema,
  updateActivityScheduleSchema,
  type UpdateActivityScheduleInput,
} from "@/lib/validations/activity.schema";
import { FREQUENCE_LABELS, PRIORITE_LABELS, WEEKDAY_SHORT } from "@/lib/activities/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { OptionSelect, type Option } from "@/components/activities/option-select";
import { AssigneeFields } from "@/components/activities/assignee-fields";
import { cn } from "@/lib/utils";

// Un seul type de formulaire pour la création et la modification : en
// création, scheduleId/motif sont des valeurs factices ignorées par l'action.
type FormValues = UpdateActivityScheduleInput & { templateId: string };

const MONTHS = ["Janv.", "Févr.", "Mars", "Avr.", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."];
// Lundi en premier.
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

const numberOrUndefined = (v: unknown) => (v === "" || v === null || v === undefined ? undefined : Number(v));

export type ScheduleFormValues = Omit<FormValues, "scheduleId" | "motif" | "templateId">;

export function ScheduleFormDialog({
  templateId,
  scheduleId,
  initial,
  users,
  teams,
}: {
  templateId: string;
  /** Présent = modification (motif obligatoire). */
  scheduleId?: string;
  initial: ScheduleFormValues;
  users: Option[];
  teams: Option[];
}) {
  const [open, setOpen] = useState(false);
  const editing = !!scheduleId;
  const defaults: FormValues = { ...initial, templateId, scheduleId: scheduleId ?? "nouvelle", motif: editing ? "" : "création" };

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(editing ? updateActivityScheduleSchema : createActivityScheduleSchema) as never,
    defaultValues: defaults,
  });

  const create = useAction(createActivitySchedule, {
    successMessage: (r) =>
      r.modeleActif
        ? `Programmation créée — ${r.creees} occurrence(s) générée(s).`
        : "Programmation créée. Elle générera des occurrences quand le modèle sera activé.",
  });
  const update = useAction(updateActivitySchedule, {
    successMessage: (r) => `Programmation modifiée — ${r.annulees} occurrence(s) annulée(s), ${r.creees} régénérée(s).`,
  });

  const frequence = watch("frequence");
  const regleMensuelle = watch("regleMensuelle");
  const joursSemaine = watch("joursSemaine") ?? [];
  const monthly = ["MENSUELLE", "TRIMESTRIELLE", "SEMESTRIELLE", "ANNUELLE"].includes(frequence);

  async function onSubmit(values: FormValues) {
    const { scheduleId: _s, motif, templateId: _t, ...rest } = values;
    void _s;
    void _t;
    const result = editing
      ? await update.run({ ...rest, scheduleId: scheduleId!, motif })
      : await create.run({ ...rest, templateId });
    if (result.ok) setOpen(false);
  }

  function toggleDay(day: number) {
    const next = joursSemaine.includes(day) ? joursSemaine.filter((d) => d !== day) : [...joursSemaine, day];
    setValue("joursSemaine", next, { shouldValidate: true });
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
        {editing ? (
          <Button variant="ghost" size="sm">
            <Pencil className="mr-1.5 h-4 w-4" />
            Modifier
          </Button>
        ) : (
          <Button size="sm">
            <CalendarPlus className="mr-1.5 h-4 w-4" />
            Programmer
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editing ? "Modifier la programmation" : "Nouvelle programmation"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Fréquence</Label>
              <OptionSelect
                value={frequence}
                onChange={(v) => setValue("frequence", v as FormValues["frequence"], { shouldValidate: true })}
                options={FREQUENCES.map((f) => ({ id: f, label: FREQUENCE_LABELS[f] }))}
              />
            </div>
            <div className="space-y-2">
              <Label>Priorité</Label>
              <OptionSelect
                value={watch("priorite")}
                onChange={(v) => setValue("priorite", v as FormValues["priorite"])}
                options={PRIORITES.map((p) => ({ id: p, label: PRIORITE_LABELS[p] }))}
              />
            </div>
          </div>

          {(frequence === "QUOTIDIENNE" || frequence === "HEBDOMADAIRE") && (
            <div className="space-y-2">
              <Label>{frequence === "QUOTIDIENNE" ? "Jours d'exécution (vide = tous les jours ouvrés)" : "Jours de la semaine"}</Label>
              <div className="flex flex-wrap gap-1.5">
                {WEEK_ORDER.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => toggleDay(d)}
                    className={cn(
                      "rounded-md border px-2.5 py-1 text-sm",
                      joursSemaine.includes(d) ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
                    )}
                  >
                    {WEEKDAY_SHORT[d]}
                  </button>
                ))}
              </div>
              {errors.joursSemaine && <p className="text-sm text-destructive">{errors.joursSemaine.message}</p>}
            </div>
          )}

          {monthly && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label>Jour du mois</Label>
                <OptionSelect
                  value={regleMensuelle}
                  onChange={(v) => setValue("regleMensuelle", v as FormValues["regleMensuelle"])}
                  options={[
                    { id: "JOUR_FIXE", label: "Jour fixe" },
                    { id: "DERNIER_JOUR", label: "Dernier jour du mois" },
                    { id: "DERNIER_JOUR_OUVRE", label: "Dernier jour ouvré" },
                  ]}
                />
              </div>
              {regleMensuelle === "JOUR_FIXE" && (
                <div className="space-y-2">
                  <Label htmlFor="jourDuMois">Jour (1-31)</Label>
                  <Input id="jourDuMois" type="number" min={1} max={31} {...register("jourDuMois", { setValueAs: numberOrUndefined })} />
                  <p className="text-xs text-muted-foreground">Vide = même jour que la date de début.</p>
                </div>
              )}
              {frequence !== "MENSUELLE" && (
                <div className="space-y-2">
                  <Label>Mois de référence</Label>
                  <OptionSelect
                    value={watch("moisReference") ? String(watch("moisReference")) : ""}
                    onChange={(v) => setValue("moisReference", v ? Number(v) : undefined)}
                    options={MONTHS.map((m, i) => ({ id: String(i + 1), label: m }))}
                    noneLabel="Mois de la date de début"
                  />
                </div>
              )}
            </div>
          )}

          {frequence === "PERSONNALISEE" && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="intervalle">Tous les…</Label>
                <Input id="intervalle" type="number" min={1} {...register("intervalle", { setValueAs: numberOrUndefined })} />
                {errors.intervalle && <p className="text-sm text-destructive">{errors.intervalle.message}</p>}
              </div>
              <div className="space-y-2">
                <Label>Unité</Label>
                <OptionSelect
                  value={watch("uniteIntervalle")}
                  onChange={(v) => setValue("uniteIntervalle", v as FormValues["uniteIntervalle"])}
                  options={[
                    { id: "JOURS", label: "Jours" },
                    { id: "SEMAINES", label: "Semaines" },
                    { id: "MOIS", label: "Mois" },
                  ]}
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="dateDebut">Date de début</Label>
              <Input id="dateDebut" type="date" {...register("dateDebut")} />
              {errors.dateDebut && <p className="text-sm text-destructive">{errors.dateDebut.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="dateFin">Date de fin (facultative)</Label>
              <Input id="dateFin" type="date" {...register("dateFin")} />
              {errors.dateFin && <p className="text-sm text-destructive">{errors.dateFin.message}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="heureDebut">Heure de début</Label>
              <Input id="heureDebut" type="time" {...register("heureDebut")} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="heureEcheance">Heure d&apos;échéance</Label>
              <Input id="heureEcheance" type="time" {...register("heureEcheance")} />
              {errors.heureEcheance && <p className="text-sm text-destructive">{errors.heureEcheance.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="delaiEcheanceJours">Échéance à J+</Label>
              <Input
                id="delaiEcheanceJours"
                type="number"
                min={0}
                max={60}
                {...register("delaiEcheanceJours", { setValueAs: (v) => (v === "" ? 0 : Number(v)) })}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Si la date tombe un jour non ouvré ou férié</Label>
            <OptionSelect
              value={watch("regleJourNonOuvre")}
              onChange={(v) => setValue("regleJourNonOuvre", v as FormValues["regleJourNonOuvre"])}
              options={[
                { id: "REPORTER", label: "Reporter au prochain jour ouvré" },
                { id: "EXECUTER", label: "Exécuter quand même" },
                { id: "IGNORER", label: "Ignorer cette occurrence" },
              ]}
            />
            {frequence === "QUOTIDIENNE" && (
              <p className="text-xs text-muted-foreground">
                Pour une activité quotidienne, un jour non ouvré est simplement ignoré (pas de report sur le lendemain).
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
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
                noneLabel="Aucun"
              />
              {errors.superviseurId && <p className="text-sm text-destructive">{errors.superviseurId.message}</p>}
            </div>
          </div>

          {editing && (
            <div className="space-y-2 rounded-md border border-warning/40 bg-warning/5 p-3">
              <Label htmlFor="motif">Motif de la modification</Label>
              <Textarea id="motif" rows={2} {...register("motif")} />
              {errors.motif && <p className="text-sm text-destructive">{errors.motif.message}</p>}
              <p className="text-xs text-muted-foreground">
                Les occurrences déjà démarrées, soumises, validées ou en retard restent intactes. Les occurrences à venir non
                commencées sont annulées puis régénérées selon la nouvelle règle.
              </p>
            </div>
          )}

          <div className="flex justify-end">
            <Button type="submit" disabled={create.isPending || update.isPending}>
              {editing ? "Enregistrer la modification" : "Créer la programmation"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
