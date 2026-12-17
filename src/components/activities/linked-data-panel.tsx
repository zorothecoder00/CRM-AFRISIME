import Link from "next/link";
import { formatLomeDate } from "@/lib/activities/time";
import type { LinkedData, LinkedDataSnapshot } from "@/lib/activities/linked-data";
import { cn } from "@/lib/utils";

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
      {data.lists.map((list) => (
        <div key={list.title} className="space-y-1.5">
          <p className="font-medium">{list.title}</p>
          {list.items.length === 0 ? (
            <p className="text-xs text-muted-foreground">{list.empty}</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {list.items.map((item, idx) => (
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
          )}
        </div>
      ))}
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
    </div>
  );
}
