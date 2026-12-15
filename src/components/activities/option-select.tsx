"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const NONE = "__aucun__";

export type Option = { id: string; label: string };

/**
 * Select à valeur chaîne avec option « aucun » facultative (Radix n'accepte
 * pas de valeur vide : une valeur sentinelle est convertie en "").
 */
export function OptionSelect({
  value,
  onChange,
  options,
  noneLabel,
  placeholder = "Choisir…",
  disabled,
  id,
}: {
  value: string | undefined;
  onChange: (value: string) => void;
  options: Option[];
  /** Présent = propose une option vide avec ce libellé. */
  noneLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
}) {
  return (
    <Select
      value={value ? value : noneLabel ? NONE : undefined}
      onValueChange={(v) => onChange(v === NONE ? "" : v)}
      disabled={disabled}
    >
      <SelectTrigger id={id} className="w-full">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {noneLabel && <SelectItem value={NONE}>{noneLabel}</SelectItem>}
        {options.map((o) => (
          <SelectItem key={o.id} value={o.id}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
