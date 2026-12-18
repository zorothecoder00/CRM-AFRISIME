import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  PDV_ENTREPRISE,
  PERIODES,
  PERIODE_LABELS,
  filtersToSearchParams,
  shiftPeriod,
  type ActivityFilters,
} from "@/lib/activities/reporting";
import { DISPLAY_STATUS_LABELS, PRIORITE_LABELS } from "@/lib/activities/status";
import { MobileCollapsible } from "@/components/activities/mobile-collapsible";

const SELECT_CLASS = "h-9 rounded-md border bg-background px-2 text-sm";

type Option = { id: string; label: string };

/**
 * Filtres du tableau de bord et des rapports (période, département,
 * superviseur, collaborateur, catégorie, priorité, statut, programmation et,
 * pour les rapports, recherche) — formulaire GET rendu côté serveur, sur une
 * seule ligne au-dessus des résultats.
 */
export function ActivityFiltersBar({
  action,
  filters,
  periodLabel,
  departments,
  users,
  schedules,
  categories,
  pointsDeVente,
  showSearch = false,
}: {
  action: string;
  filters: ActivityFilters;
  periodLabel: string;
  departments: Option[];
  users: Option[];
  schedules: Option[];
  categories: Option[];
  /**
   * Points de vente AfriGes des modèles. Le filtre n'apparaît que si au moins une
   * activité est rattachée à un point de vente (ou si le filtre est déjà actif) :
   * sans point de vente, il n'aurait que « tous » et « toute l'entreprise ».
   */
  pointsDeVente?: Option[];
  showSearch?: boolean;
}) {
  // Filtres actifs (hors période), signalés sur le bouton replié du téléphone.
  const activeCount = [
    filters.departement,
    filters.collaborateur,
    filters.superviseur,
    filters.categorie,
    filters.priorite,
    filters.type,
    filters.statut,
    filters.programmation,
    filters.pdv,
    filters.q,
  ].filter(Boolean).length;
  const nav = (date: string) => `${action}?${filtersToSearchParams({ ...filters, date, du: undefined, au: undefined }).toString()}`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {filters.periode !== "perso" && (
          <>
            <Button asChild variant="outline" size="icon" className="h-8 w-8">
              <Link href={nav(shiftPeriod(filters, -1))} aria-label="Période précédente">
                <ChevronLeft className="h-4 w-4" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="icon" className="h-8 w-8">
              <Link href={nav(shiftPeriod(filters, 1))} aria-label="Période suivante">
                <ChevronRight className="h-4 w-4" />
              </Link>
            </Button>
          </>
        )}
        <p className="text-sm font-medium first-letter:uppercase">{periodLabel}</p>
      </div>

      <MobileCollapsible label="Filtres" activeCount={activeCount}>
      <form action={action} className="flex flex-wrap items-center gap-2">
        <select name="periode" defaultValue={filters.periode} className={SELECT_CLASS} aria-label="Période">
          {PERIODES.map((p) => (
            <option key={p} value={p}>
              {PERIODE_LABELS[p]}
            </option>
          ))}
        </select>
        {filters.periode === "perso" ? (
          <>
            <Input type="date" name="du" defaultValue={filters.du} className="h-9 w-40" aria-label="Du" />
            <Input type="date" name="au" defaultValue={filters.au} className="h-9 w-40" aria-label="Au" />
          </>
        ) : (
          <Input type="date" name="date" defaultValue={filters.date} className="h-9 w-40" aria-label="Date de référence" />
        )}
        <select name="departement" defaultValue={filters.departement ?? ""} className={SELECT_CLASS} aria-label="Département">
          <option value="">Tous départements</option>
          <option value="aucun">Sans département</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>
        <select name="collaborateur" defaultValue={filters.collaborateur ?? ""} className={SELECT_CLASS} aria-label="Collaborateur">
          <option value="">Tous collaborateurs</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.label}
            </option>
          ))}
        </select>
        <select name="superviseur" defaultValue={filters.superviseur ?? ""} className={SELECT_CLASS} aria-label="Superviseur">
          <option value="">Tous superviseurs</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.label}
            </option>
          ))}
        </select>
        <select name="categorie" defaultValue={filters.categorie ?? ""} className={SELECT_CLASS} aria-label="Catégorie">
          <option value="">Toutes catégories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <select name="priorite" defaultValue={filters.priorite ?? ""} className={SELECT_CLASS} aria-label="Priorité">
          <option value="">Toutes priorités</option>
          {Object.entries(PRIORITE_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select name="type" defaultValue={filters.type ?? ""} className={SELECT_CLASS} aria-label="Type d'activité">
          <option value="">Tous types</option>
          <option value="RECURRENTE">Récurrentes</option>
          <option value="PONCTUELLE">Ponctuelles</option>
        </select>
        <select name="statut" defaultValue={filters.statut ?? ""} className={SELECT_CLASS} aria-label="Statut">
          <option value="">Tous statuts</option>
          {Object.entries(DISPLAY_STATUS_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        {schedules.length > 0 && (
          <select name="programmation" defaultValue={filters.programmation ?? ""} className={`${SELECT_CLASS} max-w-64`} aria-label="Programmation">
            <option value="">Toutes programmations</option>
            {schedules.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        )}
        {((pointsDeVente?.length ?? 0) > 0 || filters.pdv) && (
          <select name="pdv" defaultValue={filters.pdv ?? ""} className={`${SELECT_CLASS} max-w-64`} aria-label="Point de vente">
            <option value="">Tous points de vente</option>
            <option value={PDV_ENTREPRISE}>{"Toute l'entreprise (sans point de vente)"}</option>
            {(pointsDeVente ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        )}
        {showSearch && (
          <Input name="q" defaultValue={filters.q} placeholder="Code, intitulé, collaborateur, département" className="h-9 w-64" />
        )}
        <Button type="submit" variant="secondary" size="sm">
          Appliquer
        </Button>
        <Button asChild variant="ghost" size="sm">
          <Link href={action}>Réinitialiser</Link>
        </Button>
      </form>
      </MobileCollapsible>
    </div>
  );
}
