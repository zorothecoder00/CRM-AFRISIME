"use client";

import { useState } from "react";
import { Ban, CheckCircle2, Play, RotateCcw, XCircle } from "lucide-react";
import { useAction } from "@/hooks/use-action";
import {
  cancelActivityInstance,
  decideActivityInstance,
  declareActivityNotRealized,
  startActivityInstance,
} from "@/actions/activity-execution.actions";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MotifDialog } from "@/components/activities/motif-dialog";

export function StartInstanceButton({ instanceId, claim = false }: { instanceId: string; claim?: boolean }) {
  const { run, isPending } = useAction(startActivityInstance, {
    successMessage: claim ? "Activité prise en charge : vous en êtes maintenant le responsable." : "Activité démarrée.",
  });
  return (
    <Button disabled={isPending} onClick={() => run(instanceId)}>
      <Play className="mr-1.5 h-4 w-4" />
      {claim ? "Prendre en charge et démarrer" : "Démarrer l'activité"}
    </Button>
  );
}

export function NotRealizedButton({ instanceId }: { instanceId: string }) {
  const { run, isPending } = useAction(declareActivityNotRealized, { successMessage: "Activité déclarée non réalisée." });
  return (
    <MotifDialog
      title="Déclarer l'activité non réalisée"
      description="L'activité sera clôturée comme non réalisée. Le motif est conservé et visible par le superviseur."
      confirmLabel="Déclarer non réalisée"
      destructive
      pending={isPending}
      onConfirm={async (motif) => (await run({ instanceId, motif })).ok}
      trigger={
        <Button variant="outline" size="sm">
          <XCircle className="mr-1.5 h-4 w-4" />
          Non réalisée
        </Button>
      }
    />
  );
}

export function CancelInstanceButton({ instanceId }: { instanceId: string }) {
  const { run, isPending } = useAction(cancelActivityInstance, { successMessage: "Occurrence annulée." });
  return (
    <MotifDialog
      title="Annuler cette occurrence"
      description="Elle sortira des listes à faire et des taux de réalisation (comptée à part comme annulée)."
      confirmLabel="Annuler l'occurrence"
      destructive
      pending={isPending}
      onConfirm={async (motif) => (await run({ instanceId, motif })).ok}
      trigger={
        <Button variant="outline" size="sm">
          <Ban className="mr-1.5 h-4 w-4" />
          Annuler
        </Button>
      }
    />
  );
}

/** Contrôle de la dernière soumission, au niveau en cours du circuit de validation. */
export function DecisionPanel({
  instanceId,
  steps,
  nextLevelLabel,
  autoValidation = false,
}: {
  instanceId: string;
  steps: { id: string; ordre: number; intitule: string }[];
  /** Niveau suivant du circuit, s'il y en a un : la validation lui est transmise. */
  nextLevelLabel?: string;
  /** Sa propre activité, au titre d'une délégation : valider seulement. */
  autoValidation?: boolean;
}) {
  const [commentaire, setCommentaire] = useState("");
  const [stepComments, setStepComments] = useState<Record<string, string>>({});
  const [showStepComments, setShowStepComments] = useState(false);
  const { run, isPending } = useAction(decideActivityInstance, {
    successMessage: (r) =>
      r.transmisAuNiveau ? `Validée au niveau ${r.niveau}, transmise au niveau ${r.transmisAuNiveau}.` : "Décision enregistrée.",
  });

  function decide(decision: "VALIDEE" | "A_CORRIGER") {
    return run({
      instanceId,
      decision,
      commentaire,
      commentairesEtapes: Object.entries(stepComments)
        .filter(([, c]) => c.trim())
        .map(([stepId, c]) => ({ stepId, commentaire: c })),
    });
  }

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Label htmlFor="commentaireDecision">Commentaire global</Label>
        <Textarea
          id="commentaireDecision"
          rows={3}
          value={commentaire}
          onChange={(e) => setCommentaire(e.target.value)}
          placeholder="Obligatoire pour demander une correction"
        />
      </div>
      {steps.length > 0 && (
        <div className="space-y-2">
          <button type="button" className="text-sm text-primary hover:underline" onClick={() => setShowStepComments((v) => !v)}>
            {showStepComments ? "Masquer les commentaires par étape" : "Commenter des étapes précises"}
          </button>
          {showStepComments &&
            steps.map((s) => (
              <div key={s.id} className="space-y-1">
                <Label className="text-xs">
                  {s.ordre}. {s.intitule}
                </Label>
                <Textarea
                  rows={1}
                  value={stepComments[s.id] ?? ""}
                  onChange={(e) => setStepComments((prev) => ({ ...prev, [s.id]: e.target.value }))}
                />
              </div>
            ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button disabled={isPending} onClick={() => decide("VALIDEE")}>
          <CheckCircle2 className="mr-1.5 h-4 w-4" />
          {nextLevelLabel ? "Valider et transmettre" : "Valider"}
        </Button>
        {!autoValidation && (
          <Button variant="outline" disabled={isPending || commentaire.trim().length < 3} onClick={() => decide("A_CORRIGER")}>
            <RotateCcw className="mr-1.5 h-4 w-4" />
            Demander une correction
          </Button>
        )}
      </div>
      {autoValidation && (
        <p className="text-xs text-muted-foreground">
          Vous validez votre propre activité au titre d&apos;une délégation : la décision sera marquée « auto-validée » et la
          personne qui vous l&apos;a accordée en sera informée.
        </p>
      )}
      {nextLevelLabel && (
        <p className="text-xs text-muted-foreground">
          Après votre validation, l&apos;activité passe au niveau suivant : {nextLevelLabel}. Elle ne sera validée qu&apos;au dernier niveau.
        </p>
      )}
    </div>
  );
}
