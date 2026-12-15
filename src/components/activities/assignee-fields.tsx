"use client";

import { useState } from "react";
import { Label } from "@/components/ui/label";
import { OptionSelect, type Option } from "@/components/activities/option-select";
import { cn } from "@/lib/utils";

/**
 * Affectation d'une activité : à une personne (responsable d'exécution) ou à
 * une équipe — dont le premier membre qui démarre l'occurrence devient le
 * responsable. Exactement l'un des deux est renseigné.
 */
export function AssigneeFields({
  responsableId,
  equipeId,
  users,
  teams,
  onChange,
  error,
  noneLabel,
}: {
  responsableId: string | undefined;
  equipeId: string | undefined;
  users: Option[];
  teams: Option[];
  onChange: (value: { responsableId: string; equipeId: string }) => void;
  error?: string;
  /** Présent = autorise « aucun » (valeur par défaut d'un modèle). */
  noneLabel?: string;
}) {
  const [mode, setMode] = useState<"personne" | "equipe">(equipeId ? "equipe" : "personne");

  function switchTo(next: "personne" | "equipe") {
    setMode(next);
    onChange({ responsableId: "", equipeId: "" });
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label>Responsable d&apos;exécution</Label>
        <div className="flex rounded-md border p-0.5 text-xs">
          {(["personne", "equipe"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => switchTo(m)}
              disabled={m === "equipe" && teams.length === 0}
              className={cn(
                "rounded px-2 py-0.5 disabled:opacity-40",
                mode === m ? "bg-muted font-medium" : "text-muted-foreground"
              )}
            >
              {m === "personne" ? "Une personne" : "Une équipe"}
            </button>
          ))}
        </div>
      </div>
      {mode === "personne" ? (
        <OptionSelect
          value={responsableId}
          onChange={(v) => onChange({ responsableId: v, equipeId: "" })}
          options={users}
          noneLabel={noneLabel}
        />
      ) : (
        <>
          <OptionSelect
            value={equipeId}
            onChange={(v) => onChange({ responsableId: "", equipeId: v })}
            options={teams}
            noneLabel={noneLabel}
          />
          <p className="text-xs text-muted-foreground">
            Tous les membres sont prévenus ; le premier qui démarre l&apos;activité en devient le responsable.
          </p>
        </>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
