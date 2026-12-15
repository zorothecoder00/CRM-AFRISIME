"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

/** Bouton qui demande un motif obligatoire avant de confirmer une action. */
export function MotifDialog({
  trigger,
  title,
  description,
  confirmLabel,
  onConfirm,
  pending,
  destructive,
}: {
  trigger: React.ReactNode;
  title: string;
  description?: string;
  confirmLabel: string;
  onConfirm: (motif: string) => Promise<boolean>;
  pending?: boolean;
  destructive?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [motif, setMotif] = useState("");
  const valid = motif.trim().length >= 3;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setMotif("");
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader className="flex-col items-start gap-1">
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="motif">Motif</Label>
          <Textarea id="motif" rows={3} value={motif} onChange={(e) => setMotif(e.target.value)} />
          <p className="text-xs text-muted-foreground">Obligatoire, conservé dans l&apos;historique.</p>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Annuler
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            disabled={!valid || pending}
            onClick={async () => {
              if (await onConfirm(motif.trim())) setOpen(false);
            }}
          >
            {confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
