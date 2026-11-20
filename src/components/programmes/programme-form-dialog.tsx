"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAction } from "@/hooks/use-action";
import { createProgramme, updateProgramme } from "@/actions/programme.actions";
import { createProgrammeSchema, type CreateProgrammeInput } from "@/lib/validations/programme.schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Pencil } from "lucide-react";

type Option = { id: string; label: string };

type Programme = {
  id: string;
  nom: string;
  description: string | null;
  objectif: string | null;
  responsableId: string;
  statut:
  | "PLANIFIE"
  | "PRET_POUR_EXECUTION"
  | "EN_COURS"
  | "EN_PAUSE"
  | "TERMINE"
  | "ANNULE";
  budget: string | number | { toString(): string } | null;
  dateDebut: Date | string | null;
  dateFin: Date | string | null;
};

type Props = {
  users: Option[];
  programme?: Programme;
};

const STATUS_LABELS: Partial<Record<Programme["statut"], string>> = {
  PLANIFIE: "Planifié",
  EN_COURS: "En cours",
  EN_PAUSE: "En pause",
  TERMINE: "Terminé",
  ANNULE: "Annulé",
  PRET_POUR_EXECUTION: "Prêt pour exécution",
};

function formatDate(value: Date | string | null): string {
  if (!value) return "";

  const date = new Date(value);  

  if (Number.isNaN(date.getTime())) return "";

  return date.toISOString().slice(0, 10);
}

export function ProgrammeFormDialog({ users, programme }: Props) {
  
  const [open, setOpen] = useState(false);

  const isEditing = Boolean(programme);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors },
  } = useForm<CreateProgrammeInput>({
    resolver: zodResolver(createProgrammeSchema),
    defaultValues: {
      nom: "",
      description: "",
      objectif: "",
      responsableId: "",
      statut: "PLANIFIE",
      budget: "",
      dateDebut: "",
      dateFin: "",
    },
  });

  const { run: submitCreate, isPending: isCreating } = useAction(createProgramme, {
    successMessage: "Programme créé avec succès.",
  });

  const { run: submitUpdate, isPending: isUpdating } = useAction(
    updateProgramme,
    {
      successMessage: "Programme modifié avec succès.",
    }
  );

  const isPending = isCreating || isUpdating;

  useEffect(() => {
    if (!open) return;

    if (programme) {
      reset({
        nom: programme.nom,
        description: programme.description ?? "",
        objectif: programme.objectif ?? "",
        responsableId: programme.responsableId,
        statut: programme.statut,
        budget: programme.budget?.toString() ?? "",
        dateDebut: formatDate(programme.dateDebut),
        dateFin: formatDate(programme.dateFin),
      });
    } else {
      reset({
        nom: "",
        description: "",
        objectif: "",
        responsableId: "",
        statut: "PLANIFIE",
        budget: "",
        dateDebut: "",
        dateFin: "",
      });
    }
  }, [open, programme, reset]);

  async function onSubmit(data: CreateProgrammeInput) {
    let result;

    if (programme) {
      result = await submitUpdate({
        ...data,
        id: programme.id,
      });
    } else {
      result = await submitCreate(data);
    }

    if (result.ok) {
      reset();
      setOpen(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>

      <DialogTrigger asChild>
        {programme ? (
          <Button type="button" variant="outline" size="sm">
            <Pencil className="mr-2 h-4 w-4" />
            Modifier
          </Button>
        ) : (
          <Button type="button">
            <Plus className="mr-2 h-4 w-4" />
            Nouveau programme
          </Button>
        )}
      </DialogTrigger>

      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEditing ? "Modifier le programme" : "Créer un programme"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="nom">Nom</Label>
            <Input id="nom" placeholder="Ex : Expansion régionale" {...register("nom")} />
            {errors.nom && <p className="text-sm text-destructive">{errors.nom.message}</p>}
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">Description</Label>
            <Textarea id="description" {...register("description")} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="objectif">Objectif</Label>
            <Textarea id="objectif" {...register("objectif")} />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Responsable</Label>
              <Select
                value={watch("responsableId") || ""}
                onValueChange={(v) =>
                  setValue("responsableId", v, { shouldValidate: true })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner" />
                </SelectTrigger>
                <SelectContent>
                  {users.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.responsableId && (
                <p className="text-sm text-destructive">{errors.responsableId.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label>Statut</Label>
              <Select
                value={watch("statut") ?? "PLANIFIE"}
                onValueChange={(value) =>
                  setValue(
                    "statut",
                    value as CreateProgrammeInput["statut"],
                    { shouldValidate: true }
                  )
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner" />
                </SelectTrigger>

                <SelectContent>
                  {Object.entries(STATUS_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="budget">Budget</Label>
              <Input id="budget" type="number" step="0.01" {...register("budget")} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="dateDebut">Date de début</Label>
              <Input id="dateDebut" type="date" {...register("dateDebut")} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dateFin">Date de fin</Label>
              <Input id="dateFin" type="date" {...register("dateFin")} />
            </div>
          </div>

          <Button type="submit" className="w-full" disabled={isPending}>
            {isPending
              ? "Enregistrement..."
              : isEditing
                ? "Enregistrer les modifications"
                : "Créer le programme"
            }
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
