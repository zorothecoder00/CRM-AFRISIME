"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, RotateCcw, UserCog, XCircle } from "lucide-react";
import { useAction } from "@/hooks/use-action";
import {
  reassignActivityInstance,
  reportActivityAnomaly,
  reviewNotRealizedMotif,
  treatActivityAnomaly,
} from "@/actions/activity-control.actions";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { OptionSelect, type Option } from "@/components/activities/option-select";
import { AssigneeFields } from "@/components/activities/assignee-fields";

// Contrôle d'une occurrence : anomalies (contrôleur / auditeur), examen du
// motif de non-réalisation (superviseur), réaffectation (droit « affecter »).

import { GRAVITE_LABELS } from "@/lib/activities/status";

export function ReportAnomalyDialog({ instanceId }: { instanceId: string }) {
  const [open, setOpen] = useState(false);
  const [gravite, setGravite] = useState("MAJEURE");
  const [description, setDescription] = useState("");
  const { run, isPending } = useAction(reportActivityAnomaly, { successMessage: "Anomalie signalée." });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setGravite("MAJEURE");
          setDescription("");
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <AlertTriangle className="mr-1.5 h-4 w-4" />
          Signaler une anomalie
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader className="flex-col items-start gap-1">
          <DialogTitle>Signaler une anomalie</DialogTitle>
          <DialogDescription>
            Le superviseur, les responsables du département et le responsable de l&apos;activité sont prévenus. Les résultats de
            l&apos;activité ne sont pas modifiés.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Gravité</Label>
            <OptionSelect value={gravite} onChange={setGravite} options={Object.entries(GRAVITE_LABELS).map(([id, label]) => ({ id, label }))} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="anomalie">Description</Label>
            <Textarea
              id="anomalie"
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ce qui ne va pas : écart non justifié, pièce non probante, étape mal renseignée…"
            />
          </div>
          <div className="flex justify-end">
            <Button
              disabled={isPending || description.trim().length < 10}
              onClick={async () => {
                const r = await run({ instanceId, gravite: gravite as "MINEURE" | "MAJEURE" | "CRITIQUE", description });
                if (r.ok) setOpen(false);
              }}
            >
              Signaler
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Suite donnée à une anomalie (superviseur ou responsable du département). */
export function TreatAnomalyActions({ anomalyId, statut }: { anomalyId: string; statut: string }) {
  const [reponse, setReponse] = useState("");
  const [closing, setClosing] = useState(false);
  const { run, isPending } = useAction(treatActivityAnomaly, { successMessage: "Anomalie mise à jour." });

  if (!closing) {
    return (
      <div className="flex flex-wrap gap-2">
        {statut === "OUVERTE" && (
          <Button size="sm" variant="outline" disabled={isPending} onClick={() => run({ anomalyId, statut: "EN_TRAITEMENT" })}>
            Prendre en traitement
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={() => setClosing(true)}>
          Clôturer…
        </Button>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <Textarea
        rows={2}
        value={reponse}
        onChange={(e) => setReponse(e.target.value)}
        placeholder="Suite donnée : correction apportée, ou raison du classement"
      />
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={isPending || reponse.trim().length < 3}
          onClick={async () => {
            if ((await run({ anomalyId, statut: "RESOLUE", reponse })).ok) setClosing(false);
          }}
        >
          <CheckCircle2 className="mr-1.5 h-4 w-4" />
          Résolue
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={isPending || reponse.trim().length < 3}
          onClick={async () => {
            if ((await run({ anomalyId, statut: "CLASSEE", reponse })).ok) setClosing(false);
          }}
        >
          Classer sans suite
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setClosing(false)}>
          Annuler
        </Button>
      </div>
    </div>
  );
}

/** Examen du motif de non-réalisation déclaré par le responsable. */
export function MotifReviewPanel({ instanceId }: { instanceId: string }) {
  const [commentaire, setCommentaire] = useState("");
  const { run, isPending } = useAction(reviewNotRealizedMotif, { successMessage: "Décision enregistrée." });
  const needsComment = commentaire.trim().length < 3;
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Label htmlFor="commentaireMotif">Commentaire</Label>
        <Textarea
          id="commentaireMotif"
          rows={2}
          value={commentaire}
          onChange={(e) => setCommentaire(e.target.value)}
          placeholder="Obligatoire pour refuser le motif ou rouvrir l'activité"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button disabled={isPending} onClick={() => run({ instanceId, decision: "ACCEPTE", commentaire })}>
          <CheckCircle2 className="mr-1.5 h-4 w-4" />
          Accepter le motif
        </Button>
        <Button variant="outline" disabled={isPending || needsComment} onClick={() => run({ instanceId, decision: "REFUSE", commentaire })}>
          <XCircle className="mr-1.5 h-4 w-4" />
          Refuser (non justifiée)
        </Button>
        <Button variant="outline" disabled={isPending || needsComment} onClick={() => run({ instanceId, decision: "ROUVRIR", commentaire })}>
          <RotateCcw className="mr-1.5 h-4 w-4" />
          Rouvrir l&apos;activité
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Refuser laisse l&apos;activité non réalisée, comptée comme non justifiée. Rouvrir la remet à faire par son responsable.
      </p>
    </div>
  );
}

/** Changer la personne ou l'équipe en charge, et le superviseur. */
export function ReassignDialog({
  instanceId,
  users,
  teams,
  initial,
  allowTeam,
}: {
  instanceId: string;
  users: Option[];
  teams: Option[];
  initial: { responsableId: string; equipeId: string; superviseurId: string };
  /** Une activité à corriger ne peut être confiée qu'à une personne. */
  allowTeam: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(initial);
  const [motif, setMotif] = useState("");
  const { run, isPending } = useAction(reassignActivityInstance, { successMessage: "Activité réaffectée." });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setValue(initial);
          setMotif("");
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <UserCog className="mr-1.5 h-4 w-4" />
          Réaffecter
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader className="flex-col items-start gap-1">
          <DialogTitle>Réaffecter l&apos;activité</DialogTitle>
          <DialogDescription>
            Les réponses déjà saisies sont conservées ; la nouvelle personne ou équipe est prévenue.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <AssigneeFields
            responsableId={value.responsableId}
            equipeId={value.equipeId}
            users={users}
            teams={allowTeam ? teams : []}
            onChange={(v) => setValue((prev) => ({ ...prev, ...v }))}
          />
          <div className="space-y-2">
            <Label>Superviseur / validateur</Label>
            <OptionSelect
              value={value.superviseurId}
              onChange={(v) => setValue((prev) => ({ ...prev, superviseurId: v }))}
              options={users}
              noneLabel="Responsables du département"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="motifReaffectation">Motif</Label>
            <Textarea id="motifReaffectation" rows={2} value={motif} onChange={(e) => setMotif(e.target.value)} />
          </div>
          <div className="flex justify-end">
            <Button
              disabled={isPending || motif.trim().length < 3 || (!value.responsableId && !value.equipeId)}
              onClick={async () => {
                const r = await run({ instanceId, ...value, motif });
                if (r.ok) setOpen(false);
              }}
            >
              Réaffecter
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
