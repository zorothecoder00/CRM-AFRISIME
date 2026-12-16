"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FilePlus2 } from "lucide-react";
import { useAction } from "@/hooks/use-action";
import { createRequestFromActivity, type RequestFromActivityInput } from "@/actions/activity-links.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { OptionSelect } from "@/components/activities/option-select";

const TYPES: { id: RequestFromActivityInput["type"]; label: string }[] = [
  { id: "ACHAT", label: "Achat" },
  { id: "MATERIEL", label: "Matériel" },
  { id: "DECAISSEMENT", label: "Décaissement" },
  { id: "MISSION", label: "Mission" },
  { id: "AUTORISATION", label: "Autorisation" },
  { id: "RECRUTEMENT", label: "Recrutement" },
  { id: "AUTRE", label: "Autre" },
];

/** Créer, depuis l'activité en cours, une demande qui suit le circuit du module Demandes. */
export function CreateRequestDialog({ instanceId, defaultTitle }: { instanceId: string; defaultTitle: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<RequestFromActivityInput["type"]>("ACHAT");
  const [titre, setTitre] = useState(defaultTitle);
  const [description, setDescription] = useState("");
  const [montant, setMontant] = useState("");
  const { run, isPending } = useAction(createRequestFromActivity, { successMessage: "Demande créée et soumise au circuit de validation." });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const value = montant.trim() === "" ? undefined : Number(montant.replace(/\s/g, "").replace(",", "."));
    const result = await run({ instanceId, type, titre, description: description || undefined, montant: Number.isFinite(value) ? value : undefined });
    if (result.ok) {
      setOpen(false);
      router.refresh();
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setType("ACHAT");
          setTitre(defaultTitle);
          setDescription("");
          setMontant("");
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <FilePlus2 className="mr-1.5 h-4 w-4" />
          Créer une demande
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Créer une demande depuis cette activité</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label>Type</Label>
            <OptionSelect value={type} onChange={(v) => setType((v || "ACHAT") as RequestFromActivityInput["type"])} options={TYPES} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="titreDemande">Titre</Label>
            <Input id="titreDemande" value={titre} onChange={(e) => setTitre(e.target.value)} maxLength={200} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="descriptionDemande">Besoin (articles, quantités, justification)</Label>
            <Textarea id="descriptionDemande" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="montantDemande">Montant estimé (facultatif)</Label>
            <Input id="montantDemande" inputMode="decimal" value={montant} onChange={(e) => setMontant(e.target.value)} />
          </div>
          <p className="text-xs text-muted-foreground">
            La demande suit le circuit de validation habituel du module Demandes et reste rattachée à cette activité.
          </p>
          <div className="flex justify-end">
            <Button type="submit" disabled={isPending || titre.trim().length < 2}>
              Créer la demande
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
