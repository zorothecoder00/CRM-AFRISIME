import { formatHours, formatRate, type GroupKpi } from "@/lib/activities/kpi";
import { RateBar, ShareBar } from "@/components/activities/kpi-charts";

/** Indicateurs par groupe (département, collaborateur) : tableau lisible, une barre de taux par ligne. */
export function GroupKpiTable({ groups, groupLabel, empty }: { groups: GroupKpi[]; groupLabel: string; empty: string }) {
  if (groups.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            <th className="py-2 pr-3 font-medium">{groupLabel}</th>
            <th className="px-2 py-2 text-right font-medium">Prévues</th>
            <th className="px-2 py-2 text-right font-medium">Échues</th>
            <th className="px-2 py-2 font-medium">Taux de réalisation</th>
            <th className="px-2 py-2 text-right font-medium">Dans les délais</th>
            <th className="px-2 py-2 text-right font-medium">En retard</th>
            <th className="px-2 py-2 text-right font-medium">Non réalisées</th>
            <th className="px-2 py-2 text-right font-medium">Annulées</th>
            <th className="px-2 py-2 text-right font-medium">Délai de validation</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <tr key={g.key} className="border-b last:border-0">
              <td className="py-2 pr-3">{g.label}</td>
              <td className="px-2 py-2 text-right tabular-nums">{g.kpis.prevues}</td>
              <td className="px-2 py-2 text-right tabular-nums">{g.kpis.echues}</td>
              <td className="px-2 py-2">
                <RateBar rate={g.kpis.tauxRealisation} title={`${g.kpis.valideesEchues} validée(s) sur ${g.kpis.echues} échue(s)`} />
              </td>
              <td className="px-2 py-2 text-right tabular-nums">{formatRate(g.kpis.tauxSoumissionDansLesDelais)}</td>
              <td className="px-2 py-2 text-right tabular-nums">{g.kpis.enRetard}</td>
              <td className="px-2 py-2 text-right tabular-nums">{g.kpis.nonRealisees}</td>
              <td className="px-2 py-2 text-right tabular-nums text-muted-foreground">{g.kpis.annulees}</td>
              <td className="px-2 py-2 text-right tabular-nums">{formatHours(g.kpis.delaiMoyenValidationHeures)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Répartition du volume prévu par modalité (priorité, catégorie). */
export function DistributionList({ groups }: { groups: GroupKpi[] }) {
  const max = Math.max(0, ...groups.map((g) => g.kpis.prevues));
  if (groups.length === 0) return <p className="text-sm text-muted-foreground">Aucune donnée.</p>;
  return (
    <ul className="space-y-2">
      {groups.map((g) => (
        <li key={g.key} className="grid grid-cols-[minmax(0,9rem)_1fr] items-center gap-3 text-sm">
          <span className="truncate">{g.label}</span>
          <ShareBar value={g.kpis.prevues} max={max} label={g.label} />
        </li>
      ))}
    </ul>
  );
}
