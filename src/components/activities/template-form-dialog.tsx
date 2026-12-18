"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Pencil, Plus, X } from "lucide-react";
import { useAction } from "@/hooks/use-action";
import { createActivityTemplate, getAfrigesPointsDeVente, updateActivityTemplate } from "@/actions/activity.actions";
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
import { MAX_NIVEAUX, NIVEAU_TYPES, NIVEAU_TYPE_LABELS } from "@/lib/activities/validation-circuit";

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
  niveauxValidation: [{ type: "SUPERVISEUR" }],
  donneesLiees: "AUCUNE",
  afrigesPointDeVente: "",
};

// Mêmes libellés que LIEN_DONNEES_LABELS (src/lib/activities/linked-data.ts, côté serveur).
const LIEN_DONNEES_OPTIONS = [
  { id: "AUCUNE", label: "Aucune" },
  { id: "CRM_PIPELINE", label: "Pipeline CRM (opportunités)" },
  { id: "CRM_RECLAMATIONS", label: "Réclamations du site AfriSime (CRM)" },
  { id: "DEMANDES_ACHAT", label: "Demandes d'achat du département" },
  { id: "AFRIGES_CAISSE", label: "AfriGes — caisse (clôtures, encaissements, écarts)" },
  { id: "AFRIGES_VENTES", label: "AfriGes — ventes" },
  { id: "AFRIGES_STOCK", label: "AfriGes — stock (inventaires, ruptures, écarts)" },
  { id: "AFRIGES_CREDIT", label: "AfriGes — crédit et recouvrement" },
  { id: "AFRIGES_LIVRAISONS", label: "AfriGes — livraisons (commandes, tournées, anomalies)" },
  { id: "AFRIGES_REAPPRO", label: "AfriGes — réapprovisionnement (proposition de demande d'achat)" },
  { id: "AFRIGES_COMPTA", label: "AfriGes — comptabilité (écritures à valider, contrôles, compte d'attente, TVA)" },
  { id: "AFRIGES_RECLAMATIONS", label: "AfriGes — réclamations clients (dossiers ouverts, prise en charge, délais, litiges)" },
];

/** Point de vente AfriGes d'un modèle lié à AfriGes : liste lue dans AfriGes, saisie libre à défaut. */
function AfrigesPointDeVenteField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [state, setState] = useState<{ configured: boolean; points: { code: string; nom: string }[] | null } | null>(null);
  useEffect(() => {
    let cancelled = false;
    getAfrigesPointsDeVente()
      .then((r) => !cancelled && setState(r))
      .catch(() => !cancelled && setState({ configured: false, points: null }));
    return () => {
      cancelled = true;
    };
  }, []);

  const points = state?.points;
  const options = points
    ? [
        ...points.map((p) => ({ id: p.code, label: `${p.nom} (${p.code})` })),
        // Code enregistré qui n'existe plus (ou plus actif) dans AfriGes : rester visible.
        ...(value && !points.some((p) => p.code === value) ? [{ id: value, label: `${value} (inconnu d'AfriGes)` }] : []),
      ]
    : [];
  return (
    <div className="space-y-2">
      <Label htmlFor="afrigesPointDeVente">Point de vente AfriGes</Label>
      {points ? (
        <OptionSelect id="afrigesPointDeVente" value={value} onChange={onChange} options={options} noneLabel="Toute l'entreprise" />
      ) : (
        <Input
          id="afrigesPointDeVente"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={state === null ? "Chargement…" : "Code du point de vente (vide = toute l'entreprise)"}
          disabled={state === null}
        />
      )}
      <p className="text-xs text-muted-foreground">
        {state && !state.configured
          ? "La liaison AfriGes n'est pas encore configurée sur ce serveur : les chiffres ne s'afficheront qu'une fois configurée."
          : state && !points
            ? "AfriGes ne répond pas : saisissez le code du point de vente, ou laissez vide pour toute l'entreprise."
            : "Chiffres lus dans AfriGes, en lecture seule, pour ce point de vente (ou toute l'entreprise)."}
      </p>
    </div>
  );
}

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
              <Label htmlFor="circuitValidation">Règles de contrôle</Label>
              <Textarea id="circuitValidation" rows={2} placeholder="Ce que le validateur vérifie" {...register("circuitValidation")} />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Données liées</Label>
            <OptionSelect
              value={watch("donneesLiees") ?? "AUCUNE"}
              onChange={(v) => setValue("donneesLiees", (v || "AUCUNE") as ActivityTemplateInput["donneesLiees"])}
              options={LIEN_DONNEES_OPTIONS}
            />
            {/* La comptabilité AfriGes est tenue pour toute l'entreprise, pas par point de vente. */}
            {(watch("donneesLiees") ?? "").startsWith("AFRIGES_") && watch("donneesLiees") !== "AFRIGES_COMPTA" && (
              <AfrigesPointDeVenteField
                value={watch("afrigesPointDeVente") ?? ""}
                onChange={(v) => setValue("afrigesPointDeVente", v)}
              />
            )}
            <p className="text-xs text-muted-foreground">
              Affiche sur chaque occurrence les données d&apos;un autre module depuis l&apos;occurrence précédente, sans ressaisie ;
              elles sont gardées dans la soumission pour le contrôle.
            </p>
          </div>
          <CircuitEditor
            levels={watch("niveauxValidation") ?? []}
            users={users}
            onChange={(levels) => setValue("niveauxValidation", levels, { shouldValidate: true })}
            error={
              (errors.niveauxValidation as { message?: string; root?: { message?: string } } | undefined)?.message ??
              (errors.niveauxValidation as { root?: { message?: string } } | undefined)?.root?.message ??
              (Array.isArray(errors.niveauxValidation)
                ? errors.niveauxValidation.find((e) => e?.userId?.message)?.userId?.message
                : undefined)
            }
          />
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

type Level = NonNullable<ActivityTemplateInput["niveauxValidation"]>[number];

/** Circuit de validation : 1 à 3 niveaux, contrôlés dans l'ordre. */
function CircuitEditor({
  levels,
  users,
  onChange,
  error,
}: {
  levels: Level[];
  users: Option[];
  onChange: (levels: Level[]) => void;
  error?: string;
}) {
  const update = (i: number, level: Level) => onChange(levels.map((l, j) => (j === i ? level : l)));
  return (
    <div className="space-y-2 rounded-md border p-3">
      <Label>Circuit de validation</Label>
      <ol className="space-y-2">
        {levels.map((level, i) => (
          <li key={i} className="flex flex-wrap items-center gap-2">
            <span className="w-16 shrink-0 text-sm text-muted-foreground">Niveau {i + 1}</span>
            <div className="min-w-44 flex-1">
              <OptionSelect
                value={level.type}
                onChange={(v) => update(i, { type: (v || "SUPERVISEUR") as Level["type"], userId: undefined })}
                options={NIVEAU_TYPES.map((t) => ({ id: t, label: NIVEAU_TYPE_LABELS[t] }))}
              />
            </div>
            {level.type === "PERSONNE" && (
              <div className="min-w-44 flex-1">
                <OptionSelect value={level.userId ?? ""} onChange={(v) => update(i, { type: "PERSONNE", userId: v })} options={users} />
              </div>
            )}
            {levels.length > 1 && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => onChange(levels.filter((_, j) => j !== i))}
                aria-label={`Retirer le niveau ${i + 1}`}
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </li>
        ))}
      </ol>
      {levels.length < MAX_NIVEAUX && (
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...levels, { type: "DIRECTION" }])}>
          <Plus className="mr-1.5 h-4 w-4" />
          Ajouter un niveau
        </Button>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
      <p className="text-xs text-muted-foreground">
        Chaque niveau valide ou renvoie en correction, dans l&apos;ordre ; l&apos;activité n&apos;est validée qu&apos;au dernier niveau. Une
        même personne ne valide pas deux niveaux, et le responsable de l&apos;activité ne la valide jamais. Les activités déjà
        démarrées gardent le circuit en vigueur à leur démarrage.
      </p>
    </div>
  );
}
