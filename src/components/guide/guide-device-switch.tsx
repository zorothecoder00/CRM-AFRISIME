"use client";

import { useState, type ReactNode } from "react";
import { Monitor, Smartphone } from "lucide-react";
import { cn } from "@/lib/utils";

/** Bascule « Sur ordinateur / Sur téléphone » entre deux captures d'un même écran. */
export function GuideDeviceSwitch({ desktop, phone }: { desktop: ReactNode; phone: ReactNode }) {
  const [device, setDevice] = useState<"desktop" | "phone">("desktop");
  const options = [
    { value: "desktop" as const, label: "Sur ordinateur", icon: Monitor },
    { value: "phone" as const, label: "Sur téléphone", icon: Smartphone },
  ];
  return (
    <div className="space-y-2">
      <div role="radiogroup" aria-label="Appareil" className="inline-flex rounded-md border bg-muted p-0.5 text-sm">
        {options.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={device === value}
            onClick={() => setDevice(value)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded px-3 py-1 text-muted-foreground transition-colors",
              device === value && "bg-background font-medium text-foreground shadow-sm",
            )}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {label}
          </button>
        ))}
      </div>
      {device === "desktop" ? desktop : <div className="mx-auto max-w-sm">{phone}</div>}
    </div>
  );
}
