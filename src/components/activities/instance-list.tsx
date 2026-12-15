import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import {
  DISPLAY_STATUS_LABELS,
  DISPLAY_STATUS_TONES,
  PRIORITE_LABELS,
  PRIORITE_TONES,
  displayStatus,
} from "@/lib/activities/status";
import { formatLomeDate, formatLomeDateTime, formatLomeTime } from "@/lib/activities/time";
import { assigneeLabel, teamLabel } from "@/lib/activities/access";

export type InstanceRow = {
  id: string;
  statut: "PLANIFIEE" | "EN_COURS" | "SOUMISE" | "A_CORRIGER" | "VALIDEE" | "NON_REALISEE" | "ANNULEE";
  debutLe: Date;
  echeanceLe: Date;
  reportee: boolean;
  priorite: string;
  nature?: string;
  template: { code: string; intitule: string };
  responsable?: { name: string } | null;
  equipe?: { nom: string } | null;
};

/** Liste d'occurrences (rendu serveur). */
export function InstanceList({
  instances,
  showResponsable = false,
  now = new Date(),
  emptyLabel = "Aucune activité.",
}: {
  instances: InstanceRow[];
  showResponsable?: boolean;
  now?: Date;
  emptyLabel?: string;
}) {
  if (instances.length === 0) {
    return <p className="text-sm text-muted-foreground">{emptyLabel}</p>;
  }
  return (
    <ul className="divide-y rounded-md border">
      {instances.map((i) => {
        const status = displayStatus(i, now);
        return (
          <li key={i.id}>
            <Link
              href={`/activites/occurrences/${i.id}`}
              className="flex flex-col gap-1 px-3 py-2.5 hover:bg-muted/50 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">
                  <span className="mr-2 font-mono text-xs text-muted-foreground">{i.template.code}</span>
                  {i.template.intitule}
                </p>
                <p className="text-xs text-muted-foreground">
                  {formatLomeDate(i.debutLe, { weekday: "short", day: "numeric", month: "short" })} ·{" "}
                  {formatLomeTime(i.debutLe)} → échéance {formatLomeDateTime(i.echeanceLe)}
                  {i.reportee && " · reportée (jour non ouvré)"}
                  {showResponsable && (i.responsable || i.equipe) && ` · ${assigneeLabel(i)}`}
                  {!i.responsable && i.equipe && !showResponsable && ` · ${teamLabel(i.equipe.nom)}, à prendre en charge`}
                </p>
              </div>
              <div className="flex shrink-0 gap-1.5">
                {i.nature === "PONCTUELLE" && <Badge variant="violet">Ponctuelle</Badge>}
                <Badge variant={PRIORITE_TONES[i.priorite] ?? "outline"}>{PRIORITE_LABELS[i.priorite] ?? i.priorite}</Badge>
                <Badge variant={DISPLAY_STATUS_TONES[status]}>{DISPLAY_STATUS_LABELS[status]}</Badge>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
