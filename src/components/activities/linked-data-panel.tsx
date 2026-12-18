import Link from "next/link";
import { formatLomeDate } from "@/lib/activities/time";
import type { LinkedData, LinkedDataSnapshot, LinkedItem } from "@/lib/activities/linked-data";
import { cn } from "@/lib/utils";

/** Éléments visibles d'emblée ; la suite se déplie (listes de clients à relancer, à livrer…). */
const VISIBLE = 10;

function ItemList({ items }: { items: LinkedItem[] }) {
  return (
    <ul className="divide-y rounded-md border">
      {items.map((item, idx) => (
        <li key={`${item.label}-${idx}`} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-3 py-1.5">
          {item.href ? (
            <Link href={item.href} className="min-w-0 hover:underline">
              {item.label}
            </Link>
          ) : (
            <span className="min-w-0">{item.label}</span>
          )}
          {item.detail && <span className={cn("text-xs", item.warn ? "text-destructive" : "text-muted-foreground")}>{item.detail}</span>}
        </li>
      ))}
    </ul>
  );
}

/** Données d'un autre module (CRM, demandes) ou d'AfriGes pour l'occurrence, depuis la précédente. */
export function LinkedDataPanel({ data }: { data: LinkedData }) {
  return (
    <div className="space-y-4 text-sm">
      <p className="text-xs text-muted-foreground">
        Depuis le {formatLomeDate(data.du)} (occurrence précédente) jusqu&apos;à maintenant
        {data.moduleHref &&
          (data.external ? (
            <>
              {" · "}
              <a href={data.moduleHref} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                Ouvrir AfriGes
              </a>
            </>
          ) : (
            <>
              {" · "}
              <Link href={data.moduleHref} className="text-primary hover:underline">
                Ouvrir le module
              </Link>
            </>
          ))}
      </p>
      {data.erreur && (
        <p className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
          {data.erreur} Les justificatifs restent à joindre en pièces jointes ; la soumission n&apos;est pas bloquée.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {data.indicators.map((i) => (
          <div key={i.label} className="min-w-0">
            <p className="text-xs text-muted-foreground">{i.label}</p>
            <p className={cn("font-semibold tabular-nums", i.warn && "text-destructive")}>{i.value}</p>
          </div>
        ))}
      </div>
      {data.lists.map((list) => {
        const shown = list.items.slice(0, VISIBLE);
        const rest = list.items.slice(VISIBLE);
        const total = list.total ?? list.items.length;
        return (
          <div key={list.title} className="space-y-1.5">
            <p className="font-medium">
              {list.title}
              {total > 0 && <span className="ml-1.5 text-xs font-normal text-muted-foreground">({total})</span>}
              {list.keep && <span className="ml-1.5 text-xs font-normal text-muted-foreground">· gardé dans la soumission</span>}
            </p>
            {list.items.length === 0 ? (
              <p className="text-xs text-muted-foreground">{list.empty}</p>
            ) : (
              <>
                <ItemList items={shown} />
                {rest.length > 0 && (
                  <details className="group">
                    <summary className="cursor-pointer text-xs text-primary hover:underline">
                      <span className="group-open:hidden">Voir les {rest.length} autres</span>
                      <span className="hidden group-open:inline">Masquer</span>
                    </summary>
                    <div className="mt-1.5">
                      <ItemList items={rest} />
                    </div>
                  </details>
                )}
                {total > list.items.length && (
                  <p className="text-xs text-muted-foreground">
                    {list.items.length} affichés sur {total} : la liste complète est dans le module source.
                  </p>
                )}
              </>
            )}
          </div>
        );
      })}
      {data.note && <p className="text-xs text-muted-foreground">{data.note}</p>}
    </div>
  );
}

/** Indicateurs enregistrés au moment d'une soumission. */
export function LinkedDataSnapshotView({ snapshot }: { snapshot: LinkedDataSnapshot }) {
  return (
    <div className="space-y-1 rounded-md border p-2">
      <p className="text-xs text-muted-foreground">
        {snapshot.titre} à la soumission (depuis le {formatLomeDate(new Date(snapshot.du))})
      </p>
      {snapshot.erreur ? (
        <p className="text-xs text-muted-foreground">Non enregistrées : {snapshot.erreur}</p>
      ) : (
        <p className="text-xs">{snapshot.indicateurs.map((i) => `${i.label} : ${i.value}`).join(" · ")}</p>
      )}
      {snapshot.listes?.map((l) => (
        <details key={l.titre} className="group text-xs">
          <summary className="cursor-pointer text-primary hover:underline">
            {l.titre} ({l.total ?? l.elements.length}) <span className="text-muted-foreground">— tel qu&apos;à la soumission</span>
          </summary>
          {l.elements.length === 0 ? (
            <p className="mt-1 text-muted-foreground">Aucun élément.</p>
          ) : (
            <div className="mt-1">
              <ItemList items={l.elements} />
            </div>
          )}
        </details>
      ))}
    </div>
  );
}
