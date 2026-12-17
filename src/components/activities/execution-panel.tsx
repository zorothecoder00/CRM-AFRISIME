"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Circle, FileText, Save, Send, X } from "lucide-react";
import { UploadButton } from "@/lib/uploadthing";
import { useAction } from "@/hooks/use-action";
import {
  addActivityAttachment,
  removeActivityAttachment,
  saveActivityStep,
  submitActivityInstance,
} from "@/actions/activity-execution.actions";
import { UploadAbortedError } from "uploadthing/client";
import { describeObjective, type ObjectifOperateur } from "@/lib/activities/objectives";
import { formatAnswer, formatsLabel, isMimeAllowedForStep, isStepAnswered, type TypeReponse } from "@/lib/activities/execution";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { OptionSelect } from "@/components/activities/option-select";
import { cn } from "@/lib/utils";

export type AttachmentRow = { id: string; nom: string; uploadedByName: string; createdAt: string; mine: boolean };

export type ExecutionStep = {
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
  /** Résultat au dernier enregistrement de l'étape. */
  objectifAtteint: boolean | null;
  /** Chiffre AfriGes associé à l'étape (pré-remplissage d'une étape « Nombre »). */
  afriges?: { label: string; valeur: number } | null;
  fait: boolean;
  valeur: string | null;
  commentaire: string | null;
  renseignePar: string | null;
  renseigneLe: string | null;
  commentaireSuperviseur: string | null;
  attachments: AttachmentRow[];
};

/** Checklist et preuves d'une occurrence : saisie si editable, lecture sinon. */
export function ExecutionPanel({
  instanceId,
  steps,
  generalAttachments,
  editable,
}: {
  instanceId: string;
  steps: ExecutionStep[];
  generalAttachments: AttachmentRow[];
  editable: boolean;
}) {
  return (
    <div className="space-y-4">
      {steps.length > 0 && (
        <ol className="space-y-3">
          {steps.map((s) => (
            <StepItem key={s.id} instanceId={instanceId} step={s} editable={editable} />
          ))}
        </ol>
      )}
      <div className="space-y-2 rounded-md border p-3">
        <p className="text-sm font-medium">Pièces justificatives générales</p>
        <AttachmentList attachments={generalAttachments} editable={editable} />
        {editable && <AttachmentUploader instanceId={instanceId} />}
        {!editable && generalAttachments.length === 0 && <p className="text-xs text-muted-foreground">Aucune.</p>}
      </div>
    </div>
  );
}

function StepItem({ instanceId, step, editable }: { instanceId: string; step: ExecutionStep; editable: boolean }) {
  const [fait, setFait] = useState(step.fait);
  // Étape « Nombre » liée à AfriGes et pas encore renseignée : pré-remplie avec
  // le chiffre AfriGes, à vérifier puis enregistrer.
  const proposed = step.typeReponse === "NOMBRE" && step.afriges && (step.valeur ?? "") === "" ? String(step.afriges.valeur) : null;
  const [valeur, setValeur] = useState(step.valeur ?? proposed ?? "");
  const [commentaire, setCommentaire] = useState(step.commentaire ?? "");
  const { run, isPending } = useAction(saveActivityStep, { successMessage: "Étape enregistrée." });
  const dirty = fait !== step.fait || valeur !== (step.valeur ?? "") || commentaire !== (step.commentaire ?? "");
  const answered = isStepAnswered(step);
  const missingAttachment = step.pieceJointeRequise && step.attachments.length === 0;

  return (
    <li className="space-y-2 rounded-md border p-3">
      <div className="flex items-start gap-2">
        {answered && !missingAttachment ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
        ) : (
          <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm font-medium">
            {step.ordre}. {step.intitule}
            {step.obligatoire && <span className="ml-1 text-destructive">*</span>}
          </p>
          {step.consigne && <p className="whitespace-pre-wrap text-xs text-muted-foreground">{step.consigne}</p>}
          <div className="flex flex-wrap gap-1">
            {step.pieceJointeRequise && (
              <Badge variant={missingAttachment ? "warning" : "secondary"}>Pièce justificative exigée</Badge>
            )}
            {describeObjective(step.typeReponse, step) && (
              <Badge variant="outline">Objectif : {describeObjective(step.typeReponse, step)}</Badge>
            )}
            {step.objectifAtteint === true && <Badge variant="success">Objectif atteint</Badge>}
            {step.objectifAtteint === false && <Badge variant="destructive">Objectif non atteint</Badge>}
          </div>
        </div>
      </div>

      {editable ? (
        <div className="space-y-2 pl-6">
          <AnswerInput step={step} fait={fait} setFait={setFait} valeur={valeur} setValeur={setValeur} />
          {step.afriges && <AfrigesHint afriges={step.afriges} valeur={valeur} saved={step.valeur} />}
          {step.typeReponse !== "COMMENTAIRE" && (
            <Textarea
              rows={1}
              placeholder="Commentaire (facultatif)"
              value={commentaire}
              onChange={(e) => setCommentaire(e.target.value)}
            />
          )}
          {dirty && (
            <Button
              size="sm"
              disabled={isPending}
              onClick={() => run({ stepId: step.id, fait, valeur, commentaire: step.typeReponse === "COMMENTAIRE" ? undefined : commentaire })}
            >
              <Save className="mr-1.5 h-4 w-4" />
              Enregistrer l&apos;étape
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-1 pl-6 text-sm">
          <p>
            <span className="text-muted-foreground">Réponse : </span>
            {formatAnswer(step)}
          </p>
          {step.commentaire && step.typeReponse !== "COMMENTAIRE" && (
            <p className="whitespace-pre-wrap text-muted-foreground">« {step.commentaire} »</p>
          )}
        </div>
      )}

      <div className="space-y-1 pl-6">
        <AttachmentList attachments={step.attachments} editable={editable} />
        {editable && <AttachmentUploader instanceId={instanceId} stepId={step.id} formats={step.formatsAutorises} />}
        {step.formatsAutorises.length > 0 && (
          <p className="text-xs text-muted-foreground">Formats acceptés : {formatsLabel(step.formatsAutorises)}.</p>
        )}
      </div>

      {step.renseigneLe && (
        <p className="pl-6 text-xs text-muted-foreground">
          Renseignée par {step.renseignePar ?? "—"} le {new Date(step.renseigneLe).toLocaleString("fr-FR", { timeZone: "Africa/Lome" })}
        </p>
      )}
      {step.commentaireSuperviseur && (
        <p className="ml-6 rounded-md border border-warning/40 bg-warning/5 p-2 text-sm">
          <span className="font-medium">Superviseur : </span>
          {step.commentaireSuperviseur}
        </p>
      )}
    </li>
  );
}

function AnswerInput({
  step,
  fait,
  setFait,
  valeur,
  setValeur,
}: {
  step: ExecutionStep;
  fait: boolean;
  setFait: (v: boolean) => void;
  valeur: string;
  setValeur: (v: string) => void;
}) {
  switch (step.typeReponse) {
    case "CASE":
      return (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={fait} onCheckedChange={(v) => setFait(v === true)} />
          Étape réalisée
        </label>
      );
    case "NOMBRE":
      return <Input inputMode="decimal" placeholder="Valeur" value={valeur} onChange={(e) => setValeur(e.target.value)} className="max-w-48" />;
    case "DATE":
      return <Input type="date" value={valeur} onChange={(e) => setValeur(e.target.value)} className="max-w-48" />;
    case "CHOIX":
      return (
        <div className="max-w-72">
          <OptionSelect value={valeur} onChange={setValeur} options={step.choix.map((c) => ({ id: c, label: c }))} />
        </div>
      );
    case "OUI_NON":
      return (
        <div className="flex gap-1.5">
          {(["OUI", "NON"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setValeur(v)}
              className={cn(
                "rounded-md border px-3 py-1 text-sm",
                valeur === v ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
              )}
            >
              {v === "OUI" ? "Oui" : "Non"}
            </button>
          ))}
        </div>
      );
    case "COMMENTAIRE":
      return <Textarea rows={3} value={valeur} onChange={(e) => setValeur(e.target.value)} placeholder="Votre réponse" />;
    default:
      return <Input value={valeur} onChange={(e) => setValeur(e.target.value)} placeholder="Votre réponse" />;
  }
}

function AttachmentList({ attachments, editable }: { attachments: AttachmentRow[]; editable: boolean }) {
  const { run, isPending } = useAction(removeActivityAttachment, { successMessage: "Pièce retirée." });
  if (attachments.length === 0) return null;
  return (
    <ul className="space-y-1">
      {attachments.map((a) => (
        <li key={a.id} className="flex items-center gap-2 text-sm">
          <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <Link href={`/fichiers/activite/${a.id}`} className="truncate text-primary hover:underline">
            {a.nom}
          </Link>
          <span className="shrink-0 text-xs text-muted-foreground">{a.uploadedByName}</span>
          {editable && a.mine && (
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              disabled={isPending}
              onClick={() => run(a.id)}
              aria-label={`Retirer ${a.nom}`}
            >
              <X className="h-3 w-3" />
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

function AttachmentUploader({ instanceId, stepId, formats = [] }: { instanceId: string; stepId?: string; formats?: string[] }) {
  const { run } = useAction(addActivityAttachment, { successMessage: "Pièce ajoutée." });
  return (
    <UploadButton
      endpoint="documentUploader"
      appearance={{ button: "h-8 px-3 text-xs", allowedContent: "hidden" }}
      content={{ button: "Joindre une pièce" }}
      // Refus avant l'envoi : le message reste lisible (en production, celui
      // d'une erreur levée côté serveur est masqué) et aucun fichier inutile
      // n'est stocké. Le serveur refait la même vérification.
      onBeforeUploadBegin={(files) => {
        const refused = files.find((f) => !isMimeAllowedForStep(f.type, formats));
        if (refused) {
          toast.error(
            formats.length > 0
              ? `« ${refused.name} » n'est pas accepté : ${formatsLabel(formats)} attendu.`
              : `« ${refused.name} » : format non autorisé (PDF, image, Word, Excel, texte).`
          );
          throw new UploadAbortedError();
        }
        return files;
      }}
      onClientUploadComplete={async (res) => {
        const file = res[0];
        if (!file) return;
        await run({ instanceId, stepId, nom: file.name, url: file.ufsUrl, mimeType: file.type, sizeBytes: file.size });
      }}
      onUploadError={(error) => {
        toast.error(`Échec du téléversement : ${error.message}`);
      }}
    />
  );
}

/** Soumission au superviseur ; affiche les éléments manquants si elle est refusée. */
export function SubmitPanel({ instanceId, hasSupervisor }: { instanceId: string; hasSupervisor: boolean }) {
  const [commentaire, setCommentaire] = useState("");
  const [manquants, setManquants] = useState<string[]>([]);
  const { run, isPending } = useAction(submitActivityInstance);

  async function submit() {
    const result = await run({ instanceId, commentaire });
    if (!result.ok) return;
    if (!result.data.ok) {
      setManquants(result.data.manquants);
      toast.error("Soumission impossible : des éléments obligatoires manquent.");
      return;
    }
    setManquants([]);
    toast.success(`Activité soumise (version ${result.data.version}).`);
  }

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Label htmlFor="commentaireSoumission">Note pour le superviseur (facultative)</Label>
        <Textarea
          id="commentaireSoumission"
          rows={2}
          value={commentaire}
          onChange={(e) => setCommentaire(e.target.value)}
          placeholder="Résultat, écarts constatés, points d'attention…"
        />
      </div>
      {manquants.length > 0 && (
        <div className="space-y-1 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
          <p className="flex items-center gap-1.5 font-medium text-destructive">
            <AlertTriangle className="h-4 w-4" />
            Éléments manquants
          </p>
          <ul className="list-disc space-y-0.5 pl-5">
            {manquants.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}
      <Button onClick={submit} disabled={isPending}>
        <Send className="mr-1.5 h-4 w-4" />
        Soumettre {hasSupervisor ? "au superviseur" : "pour contrôle"}
      </Button>
      <p className="text-xs text-muted-foreground">Enregistrez chaque étape modifiée avant de soumettre.</p>
    </div>
  );
}

/** Rappel du chiffre AfriGes d'une étape : pré-rempli, ou écart avec la saisie. */
function AfrigesHint({ afriges, valeur, saved }: { afriges: { label: string; valeur: number }; valeur: string; saved: string | null }) {
  const typed = Number(valeur.replace(",", "."));
  const differs = valeur.trim() !== "" && Number.isFinite(typed) && typed !== afriges.valeur;
  const shown = afriges.valeur.toLocaleString("fr-FR");
  if (differs) {
    return (
      <p className="text-xs text-warning">
        AfriGes indique {shown} ({afriges.label}) : précisez l&apos;écart dans le commentaire.
      </p>
    );
  }
  return (
    <p className="text-xs text-muted-foreground">
      {saved === null || saved === "" ? "Pré-rempli avec" : "Conforme à"} AfriGes : {afriges.label}
      {saved === null || saved === "" ? " — vérifiez puis enregistrez." : "."}
    </p>
  );
}
