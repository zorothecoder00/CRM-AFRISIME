"use client";

import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Sur téléphone, replie un bloc (les filtres) derrière un bouton pour que le
 * contenu de la page soit visible dès le premier écran. Dès 640 px, le bloc
 * est toujours affiché et le bouton disparaît.
 */
export function MobileCollapsible({
  label,
  activeCount = 0,
  children,
}: {
  label: string;
  activeCount?: number;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-2">
      <Button type="button" variant="outline" size="sm" className="sm:hidden" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <SlidersHorizontal className="mr-1.5 h-4 w-4" />
        {label}
        {activeCount > 0 && <span className="ml-1 rounded-full bg-primary px-1.5 text-xs text-primary-foreground">{activeCount}</span>}
      </Button>
      <div className={cn(!open && "max-sm:hidden")}>{children}</div>
    </div>
  );
}
