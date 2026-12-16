import Link from "next/link";
import { redirect } from "next/navigation";
import { getAppSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TemplateFormDialog } from "@/components/activities/template-form-dialog";
import { ImportAnnexButton } from "@/components/activities/template-status-actions";
import {
  canManageAllActivities,
  canDoActivitySomewhere,
  canReadAllActivities,
} from "@/lib/activities/access";
import {
  PRIORITE_LABELS,
  TEMPLATE_STATUT_LABELS,
  TEMPLATE_STATUT_TONES,
} from "@/lib/activities/status";
import { categoryLabelMap, categoryOptions, getActivityCategories } from "@/lib/activities/categories";
import { teamOptions } from "@/lib/activities/teams";

const SELECT_CLASS = "h-9 rounded-md border bg-background px-2 text-sm";

export default async function ActivityLibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; categorie?: string; statut?: string; departement?: string; type?: string }>;
}) {
  const filters = await searchParams;
  const session = await getAppSession();
  const user = session!.user;
  if (!canReadAllActivities(user)) redirect("/activites/mes-activites");

  const manageAll = canManageAllActivities(user);
  const canCreate = canDoActivitySomewhere(user, "create");

  const where: Prisma.ActivityTemplateWhereInput = {
    // Les archivés n'apparaissent que si on les demande explicitement.
    statut: filters.statut ? (filters.statut as Prisma.ActivityTemplateWhereInput["statut"]) : { not: "ARCHIVE" },
    ...(filters.categorie ? { categorie: filters.categorie } : {}),
    ...(filters.type === "RECURRENTE" || filters.type === "PONCTUELLE" ? { nature: filters.type } : {}),
    ...(filters.departement ? { departmentId: filters.departement === "aucun" ? null : filters.departement } : {}),
    ...(filters.q
      ? {
          OR: [
            { code: { contains: filters.q, mode: "insensitive" } },
            { intitule: { contains: filters.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [templates, departments, users, teams, categories] = await Promise.all([
    prisma.activityTemplate.findMany({
      where,
      include: {
        department: { select: { name: true } },
        _count: { select: { schedules: true } },
      },
      orderBy: { code: "asc" },
    }),
    prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    canCreate
      ? prisma.user.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } })
      : Promise.resolve([]),
    canCreate ? teamOptions() : Promise.resolve([]),
    getActivityCategories(),
  ]);
  const categoryLabels = categoryLabelMap(categories);

  const formDepartments = (manageAll ? departments : departments.filter((d) => d.id === user.departmentId)).map((d) => ({
    id: d.id,
    label: d.name,
  }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <form className="flex flex-wrap items-center gap-2" action="/activites/bibliotheque">
          <Input name="q" defaultValue={filters.q} placeholder="Code ou intitulé" className="h-9 w-48" />
          <select name="categorie" defaultValue={filters.categorie ?? ""} className={SELECT_CLASS} aria-label="Catégorie">
            <option value="">Toutes catégories</option>
            {categories.map((c) => (
              <option key={c.code} value={c.code}>
                {c.libelle}
              </option>
            ))}
          </select>
          <select name="type" defaultValue={filters.type ?? ""} className={SELECT_CLASS} aria-label="Type">
            <option value="">Récurrentes et ponctuelles</option>
            <option value="RECURRENTE">Récurrentes</option>
            <option value="PONCTUELLE">Ponctuelles</option>
          </select>
          <select name="statut" defaultValue={filters.statut ?? ""} className={SELECT_CLASS} aria-label="Statut">
            <option value="">Non archivés</option>
            {Object.entries(TEMPLATE_STATUT_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select name="departement" defaultValue={filters.departement ?? ""} className={SELECT_CLASS} aria-label="Département">
            <option value="">Tous départements</option>
            <option value="aucun">Sans département</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <Button type="submit" variant="secondary" size="sm">
            Filtrer
          </Button>
        </form>
        {canCreate && (
          <div className="flex flex-wrap gap-2">
            {manageAll && canCreate && <ImportAnnexButton />}
            <TemplateFormDialog
              departments={formDepartments}
              users={users.map((u) => ({ id: u.id, label: u.name }))}
              teams={teams}
              categories={categoryOptions(categories)}
              allowNoDepartment={manageAll}
            />
          </div>
        )}
      </div>

      {templates.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Aucun modèle{Object.values(filters).some(Boolean) ? " pour ces filtres" : ""}.
          {manageAll && !Object.values(filters).some(Boolean) && " Vous pouvez importer les modèles de référence pour démarrer."}
        </p>
      ) : (
        <ul className="divide-y rounded-md border">
          {templates.map((t) => (
            <li key={t.id}>
              <Link
                href={`/activites/bibliotheque/${t.id}`}
                className="flex flex-col gap-1 px-3 py-2.5 hover:bg-muted/50 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    <span className="mr-2 font-mono text-xs text-muted-foreground">{t.code}</span>
                    {t.intitule}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {categoryLabels[t.categorie] ?? t.categorie} · {t.department?.name ?? "Sans département"} ·{" "}
                    {t.nature === "PONCTUELLE" ? "une seule occurrence" : `${t._count.schedules} programmation(s)`} · priorité{" "}
                    {PRIORITE_LABELS[t.prioriteDefaut].toLowerCase()}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  {t.nature === "PONCTUELLE" && <Badge variant="violet">Ponctuelle</Badge>}
                  {t.preconfigure && t.statut === "BROUILLON" && <Badge variant="info">Référence à confirmer</Badge>}
                  <Badge variant={TEMPLATE_STATUT_TONES[t.statut]}>{TEMPLATE_STATUT_LABELS[t.statut]}</Badge>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
