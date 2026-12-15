import { cn } from "@/lib/utils";

// Petites visualisations du tableau de bord, une seule série et une seule
// teinte (la couleur primaire) : la valeur est toujours écrite en texte à
// côté de la marque, et chaque marque porte une info-bulle de détail.

/** Barre horizontale 0-100 % ancrée à gauche, valeur écrite à droite. */
export function RateBar({ rate, title, className }: { rate: number | null; title?: string; className?: string }) {
  return (
    <div className={cn("flex items-center gap-2", className)} title={title}>
      <div className="h-2 w-24 shrink-0 overflow-hidden rounded-full bg-muted" aria-hidden>
        {rate !== null && <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(rate, 2)}%` }} />}
      </div>
      <span className="w-10 text-right text-sm tabular-nums">{rate === null ? "—" : `${rate} %`}</span>
    </div>
  );
}

/** Barre de part (valeur ÷ maximum du groupe), valeur écrite à droite. */
export function ShareBar({ value, max, label }: { value: number; max: number; label: string }) {
  const width = max === 0 ? 0 : (value / max) * 100;
  return (
    <div className="flex items-center gap-2" title={`${label} : ${value}`}>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className="h-full rounded-full bg-primary/80" style={{ width: `${Math.max(width, value > 0 ? 2 : 0)}%` }} />
      </div>
      <span className="w-8 text-right text-sm tabular-nums">{value}</span>
    </div>
  );
}

export type EvolutionPoint = { key: string; label: string; rate: number | null; detail: string };

/**
 * Évolution du taux de réalisation sur les périodes précédentes : colonnes
 * 0-100 % sur une ligne de base commune, valeur au-dessus de chaque colonne,
 * détail au survol. Une période sans occurrence échue affiche « — ».
 */
export function EvolutionChart({ points }: { points: EvolutionPoint[] }) {
  return (
    <figure className="space-y-2">
      <div className="flex items-end gap-2 border-b border-border" role="img" aria-label="Évolution du taux de réalisation">
        {points.map((p) => (
          <div key={p.key} className="group flex flex-1 flex-col items-center gap-1" title={`${p.label} — ${p.detail}`}>
            <span className="text-xs tabular-nums text-muted-foreground group-hover:text-foreground">
              {p.rate === null ? "—" : `${p.rate} %`}
            </span>
            {/* Zone de tracé de hauteur fixe : la colonne y est ancrée en bas. */}
            <div className="flex h-32 w-full items-end justify-center">
              {p.rate !== null && (
                <div
                  className="w-full max-w-10 rounded-t-[4px] bg-primary transition-opacity group-hover:opacity-80"
                  style={{ height: `${Math.max(p.rate, 1)}%` }}
                />
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        {points.map((p) => (
          <span key={p.key} className="flex-1 truncate text-center text-xs text-muted-foreground">
            {p.label}
          </span>
        ))}
      </div>
    </figure>
  );
}
