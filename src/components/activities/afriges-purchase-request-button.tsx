"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ShoppingCart } from "lucide-react";
import { toast } from "sonner";
import { createAfrigesPurchaseRequestFromActivity } from "@/actions/activity-links.actions";
import { Button } from "@/components/ui/button";

/**
 * Réapprovisionnement : crée dans AfriGes la demande d'achat proposée par son
 * MRP. Toujours sur clic et après confirmation ; la demande part en validation
 * dans AfriGes, une seule par occurrence.
 */
export function AfrigesPurchaseRequestButton({ instanceId, produits, montant }: { instanceId: string; produits: number; montant: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);

  function onClick() {
    if (
      !window.confirm(
        `Créer dans AfriGes la demande d'achat proposée (${produits} produit(s), ${montant} estimés) ?\n\nElle partira en validation dans le circuit achats d'AfriGes, qui pourra ajuster les quantités.`
      )
    )
      return;
    setErreur(null);
    startTransition(async () => {
      const r = await createAfrigesPurchaseRequestFromActivity(instanceId);
      if (!r.ok) {
        setErreur(r.erreur);
        toast.error(r.erreur);
        return;
      }
      toast.success(r.creee ? `Demande d'achat ${r.reference} créée dans AfriGes, en validation.` : `La demande ${r.reference} existait déjà pour cette activité.`);
      router.refresh();
    });
  }

  return (
    <div className="space-y-1.5">
      <Button size="sm" onClick={onClick} disabled={pending}>
        <ShoppingCart className="mr-1.5 h-4 w-4" />
        {pending ? "Création dans AfriGes…" : "Créer la demande d'achat dans AfriGes"}
      </Button>
      {erreur && <p className="text-xs text-destructive">{erreur}</p>}
    </div>
  );
}
