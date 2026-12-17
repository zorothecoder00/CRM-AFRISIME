import { notFound, redirect } from "next/navigation";
import { getAppSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BackLink } from "@/components/ui/back-link";
import { TemplateFormDialog } from "@/components/activities/template-form-dialog";
import { TemplateStatusActions } from "@/components/activities/template-status-actions";
import { ScheduleFormDialog, type ScheduleFormValues } from "@/components/activities/schedule-form-dialog";
import { ScheduleActiveToggle } from "@/components/activities/schedule-active-toggle";
import { InstanceList } from "@/components/activities/instance-list";
import { ChecklistEditor } from "@/components/activities/checklist-editor";
import { ExceptionalOccurrenceDialog } from "@/components/activities/punctual-dialogs";
import {
  canDoActivity,
  canManageAllActivities,
  canReadAllActivities,
} from "@/lib/activities/access";
import {
  PRIORITE_LABELS,
  TEMPLATE_STATUT_LABELS,
  TEMPLATE_STATUT_TONES,
  describeSchedule,
} from "@/lib/activities/status";
import { getActivitySettings } from "@/lib/activities/engine";
import { teamOptions } from "@/lib/activities/teams";
import { categoryLabelMap, categoryOptions, getActivityCategories } from "@/lib/activities/categories";
import { levelLabel, parseCircuit } from "@/lib/activities/validation-circuit";
import { LIEN_DONNEES_LABELS } from "@/lib/activities/linked-data";
import { describeObjective, objectiveRate } from "@/lib/activities/objectives";
import { assigneeLabel } from "@/lib/activities/access";
import { civilKey, formatCivilDate, todayCivil, toLomeLocalInput } from "@/lib/activities/time";

export default async function ActivityTemplatePage({ params }: { params: Promise<{ templateId: string }> }) {
  const { templateId } = await params;
  const session = await getAppSession();
  const user = session!.user;
  if (!canReadAllActivities(user)) redirect("/activites/mes-activites");

  const now = new Date();
  const template = await prisma.activityTemplate.findUnique({
    where: { id: templateId },
    include: {
      department: { select: { name: true } },
      responsable: { select: { name: true } },
      superviseur: { select: { name: true } },
      createdBy: { select: { name: true } },
      checklist: { orderBy: { ordre: "asc" } },
      schedules: {
        include: { responsable: { select: { name: true } }, equipe: { select: { nom: true } }, superviseur: { select: { name: true } } },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!template) notFound();

  // Droits par action (§12) : modifier la fiche/checklist/statut, ou programmer.
  const canUpdate = canDoActivity(user, "update", template.departmentId) && template.statut !== "ARCHIVE";
  const canSchedule = canDoActivity(user, "schedule", template.departmentId) && template.statut !== "ARCHIVE";
  const canManage = canUpdate || canSchedule;
  const manageAll = canManageAllActivities(user);

  const [upcoming, recent, departments, users, teams, settings, nextBySchedule, categories] = await Promise.all([
    prisma.activityInstance.findMany({
      where: { templateId, statut: { not: "ANNULEE" }, echeanceLe: { gte: now } },
      include: { template: { select: { code: true, intitule: true } }, responsable: { select: { name: true } } },
      orderBy: { debutLe: "asc" },
      take: 10,
    }),
    prisma.activityInstance.findMany({
      where: { templateId, echeanceLe: { lt: now } },
      include: { template: { select: { code: true, intitule: true } }, responsable: { select: { name: true } } },
      orderBy: { debutLe: "desc" },
      take: 10,
    }),
    canManage
      ? prisma.department.findMany({
          where: manageAll ? {} : { id: user.departmentId ?? "__aucun__" },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        })
      : Promise.resolve([]),
    canManage
      ? prisma.user.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } })
      : Promise.resolve([]),
    canManage ? teamOptions() : Promise.resolve([]),
    getActivitySettings(),
    prisma.activityInstance.groupBy({
      by: ["scheduleId"],
      where: { templateId, statut: "PLANIFIEE", debutLe: { gte: now } },
      _min: { debutLe: true },
    }),
    getActivityCategories(),
  ]);

  const userOptions = users.map((u) => ({ id: u.id, label: u.name }));
  // Indicateurs mesurables : taux d'atteinte de chaque objectif sur les
  // occurrences validées (les étapes sont copiées dans l'occurrence avec leur
  // intitulé, qui sert de clé).
  const objectiveSteps = template.checklist.filter((c) => describeObjective(c.typeReponse, c));
  const objectiveStats =
    objectiveSteps.length > 0
      ? await prisma.activityInstanceStep.groupBy({
          by: ["intitule", "objectifAtteint"],
          where: { instance: { templateId: template.id, statut: "VALIDEE" }, objectifAtteint: { not: null } },
          _count: { _all: true },
        })
      : [];
  const statFor = (intitule: string) => {
    const rows = objectiveStats.filter((g) => g.intitule === intitule);
    const evalues = rows.reduce((n, g) => n + g._count._all, 0);
    const atteints = rows.filter((g) => g.objectifAtteint).reduce((n, g) => n + g._count._all, 0);
    return { evalues, atteints };
  };
  const circuit = parseCircuit(template.niveauxValidation);
  const circuitIds = circuit.flatMap((l) => (l.userId ? [l.userId] : []));
  const circuitNames = new Map(
    circuitIds.length > 0
      ? (await prisma.user.findMany({ where: { id: { in: circuitIds } }, select: { id: true, name: true } })).map((u) => [u.id, u.name])
      : []
  );
  const punctual = template.nature === "PONCTUELLE";
  const nextHour = new Date(Math.ceil(now.getTime() / 3_600_000) * 3_600_000);
  const nextOccurrence = new Map(nextBySchedule.map((g) => [g.scheduleId, g._min.debutLe]));
  const newScheduleDefaults: ScheduleFormValues = {
    frequence: "QUOTIDIENNE",
    joursSemaine: [],
    regleMensuelle: "JOUR_FIXE",
    dateDebut: civilKey(todayCivil(now)),
    dateFin: "",
    heureDebut: settings.heureDebutDefaut,
    heureEcheance: settings.heureEcheanceDefaut,
    delaiEcheanceJours: 0,
    regleJourNonOuvre: "REPORTER",
    priorite: template.prioriteDefaut,
    responsableId: template.responsableId ?? "",
    equipeId: template.equipeId ?? "",
    superviseurId: template.superviseurId ?? "",
  };

  return (
    <div className="space-y-6">
      <BackLink href="/activites/bibliotheque" label="Retour à la bibliothèque" />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="font-mono text-xs text-muted-foreground">{template.code}</p>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold">{template.intitule}</h2>
            <Badge variant={TEMPLATE_STATUT_TONES[template.statut]}>{TEMPLATE_STATUT_LABELS[template.statut]}</Badge>
            {punctual && <Badge variant="violet">Ponctuelle</Badge>}
          </div>
          <p className="text-sm text-muted-foreground">
            {categoryLabelMap(categories)[template.categorie] ?? template.categorie} · {template.department?.name ?? "Sans département"} · priorité{" "}
            {PRIORITE_LABELS[template.prioriteDefaut].toLowerCase()}
          </p>
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            {canUpdate && (
            <TemplateFormDialog
              template={{
                id: template.id,
                intitule: template.intitule,
                description: template.description ?? "",
                categorie: template.categorie,
                departmentId: template.departmentId ?? "",
                prioriteDefaut: template.prioriteDefaut,
                responsableId: template.responsableId ?? "",
                equipeId: template.equipeId ?? "",
                superviseurId: template.superviseurId ?? "",
                livrables: template.livrables ?? "",
                indicateurs: template.indicateurs ?? "",
                circuitValidation: template.circuitValidation ?? "",
                niveauxValidation: parseCircuit(template.niveauxValidation),
                donneesLiees: template.donneesLiees,
                afrigesPointDeVente: template.afrigesPointDeVente ?? "",
              }}
              departments={departments.map((d) => ({ id: d.id, label: d.name }))}
              users={userOptions}
              teams={teams}
              categories={categoryOptions(categories, template.categorie)}
              allowNoDepartment={manageAll}
            />
            )}
            {canSchedule && !punctual && template.statut === "ACTIF" && (
              <ExceptionalOccurrenceDialog
                templateId={template.id}
                users={userOptions}
              teams={teams}
                defaults={{
                  debut: toLomeLocalInput(nextHour),
                  echeance: toLomeLocalInput(new Date(nextHour.getTime() + 48 * 3_600_000)),
                  responsableId: template.responsableId ?? "",
                  equipeId: template.equipeId ?? "",
                  superviseurId: template.superviseurId ?? "",
                  priorite: template.prioriteDefaut,
                }}
              />
            )}
            {canUpdate && (
              <TemplateStatusActions templateId={template.id} statut={template.statut} scheduleCount={template.schedules.length} />
            )}
          </div>
        )}
      </div>

      {punctual && (
        <p className="rounded-md border border-violet-400/40 bg-violet-500/5 p-3 text-sm">
          Activité ponctuelle : elle n&apos;a qu&apos;une seule occurrence, sans programmation. Ajoutez sa checklist avant que le responsable ne la
          démarre.
        </p>
      )}
      {template.statut === "BROUILLON" && (
        <p className="rounded-md border border-info/40 bg-info/5 p-3 text-sm">
          Modèle en brouillon : ses programmations ne génèrent aucune occurrence tant qu&apos;il n&apos;est pas activé.
        </p>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Checklist d&apos;exécution</CardTitle>
            </CardHeader>
            <CardContent>
              <ChecklistEditor
                templateId={template.id}
                canManage={canUpdate}
                donneesLiees={template.donneesLiees}
                steps={template.checklist.map((c) => ({
                  id: c.id,
                  ordre: c.ordre,
                  intitule: c.intitule,
                  consigne: c.consigne,
                  obligatoire: c.obligatoire,
                  typeReponse: c.typeReponse,
                  choix: c.choix,
                  pieceJointeRequise: c.pieceJointeRequise,
                  formatsAutorises: c.formatsAutorises,
                  objectifOperateur: c.objectifOperateur,
                  objectifValeur: c.objectifValeur,
                  objectifValeur2: c.objectifValeur2,
                  objectifUnite: c.objectifUnite,
                  objectifReponse: c.objectifReponse,
                  cleAfriges: c.cleAfriges,
                }))}
              />
            </CardContent>
          </Card>

          {objectiveSteps.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Indicateurs mesurables</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <ul className="divide-y rounded-md border">
                  {objectiveSteps.map((c) => {
                    const st = statFor(c.intitule);
                    const rate = objectiveRate(st);
                    return (
                      <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                        <span className="min-w-0">
                          {c.intitule} <span className="text-muted-foreground">· objectif {describeObjective(c.typeReponse, c)}</span>
                        </span>
                        <span className="shrink-0 tabular-nums">
                          {rate === null ? (
                            <span className="text-muted-foreground">pas encore de résultat</span>
                          ) : (
                            <>
                              <span className={rate < 100 ? "font-semibold text-destructive" : "font-semibold"}>{rate} %</span>
                              <span className="text-muted-foreground"> atteint ({st.atteints} / {st.evalues})</span>
                            </>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <p className="text-xs text-muted-foreground">Sur les occurrences validées de cette activité.</p>
              </CardContent>
            </Card>
          )}

          {!punctual && (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Programmations</CardTitle>
              {canSchedule && (
                <ScheduleFormDialog templateId={template.id} initial={newScheduleDefaults} users={userOptions} teams={teams} />
              )}
            </CardHeader>
            <CardContent>
              {template.schedules.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Aucune programmation. Programmez ce modèle pour générer automatiquement ses occurrences.
                </p>
              ) : (
                <ul className="space-y-3">
                  {template.schedules.map((s) => {
                    const next = nextOccurrence.get(s.id);
                    return (
                      <li key={s.id} className="space-y-1 rounded-md border p-3 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-medium">{describeSchedule(s)}</p>
                          <div className="flex items-center gap-1">
                            <Badge variant={s.actif ? "success" : "warning"}>{s.actif ? "Active" : "Suspendue"}</Badge>
                            <Badge variant="outline">v{s.version}</Badge>
                          </div>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Du {formatCivilDate(s.dateDebut)}
                          {s.dateFin ? ` au ${formatCivilDate(s.dateFin)}` : " (sans date de fin)"} · Responsable :{" "}
                          {assigneeLabel(s)}
                          {s.superviseur ? ` · Superviseur : ${s.superviseur.name}` : ""} · Priorité{" "}
                          {PRIORITE_LABELS[s.priorite].toLowerCase()}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Prochaine occurrence :{" "}
                          {next ? new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Lome", dateStyle: "full", timeStyle: "short" }).format(next) : "—"}
                        </p>
                        {canSchedule && (
                          <div className="flex gap-1 pt-1">
                            <ScheduleFormDialog
                              templateId={template.id}
                              scheduleId={s.id}
                              users={userOptions}
              teams={teams}
                              initial={{
                                frequence: s.frequence,
                                joursSemaine: s.joursSemaine,
                                regleMensuelle: s.regleMensuelle,
                                jourDuMois: s.jourDuMois ?? undefined,
                                moisReference: s.moisReference ?? undefined,
                                intervalle: s.intervalle ?? undefined,
                                uniteIntervalle: s.uniteIntervalle ?? undefined,
                                dateDebut: civilKey(s.dateDebut),
                                dateFin: s.dateFin ? civilKey(s.dateFin) : "",
                                heureDebut: s.heureDebut,
                                heureEcheance: s.heureEcheance,
                                delaiEcheanceJours: s.delaiEcheanceJours,
                                regleJourNonOuvre: s.regleJourNonOuvre,
                                priorite: s.priorite,
                                responsableId: s.responsableId ?? "",
                                equipeId: s.equipeId ?? "",
                                superviseurId: s.superviseurId ?? "",
                              }}
                            />
                            <ScheduleActiveToggle scheduleId={s.id} actif={s.actif} />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">{punctual ? "Occurrence" : "Prochaines occurrences"}</CardTitle>
            </CardHeader>
            <CardContent>
              <InstanceList instances={upcoming} showResponsable now={now} emptyLabel="Aucune occurrence à venir." />
            </CardContent>
          </Card>

          {recent.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Dernières occurrences</CardTitle>
              </CardHeader>
              <CardContent>
                <InstanceList instances={recent} showResponsable now={now} />
              </CardContent>
            </Card>
          )}
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Fiche</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <Field label="Description / procédure" value={template.description} />
            <Field label="Livrables attendus" value={template.livrables} />
            <Field label="Indicateurs / critères" value={template.indicateurs} />
            <Field
              label="Circuit de validation"
              value={circuit.map((l, i) => `${circuit.length > 1 ? `${i + 1}. ` : ""}${levelLabel(l, circuitNames)}`).join("\n")}
            />
            <Field label="Règles de contrôle" value={template.circuitValidation} />
            <Field
              label="Données liées"
              value={
                template.donneesLiees.startsWith("AFRIGES_")
                  ? `${LIEN_DONNEES_LABELS[template.donneesLiees]} · ${template.afrigesPointDeVente ? `point de vente ${template.afrigesPointDeVente}` : "toute l'entreprise"}`
                  : LIEN_DONNEES_LABELS[template.donneesLiees]
              }
            />
            <Field label="Responsable par défaut" value={template.responsable?.name} />
            <Field label="Superviseur par défaut" value={template.superviseur?.name} />
            <Field label="Créé par" value={`${template.createdBy.name}, le ${template.createdAt.toLocaleDateString("fr-FR")}`} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="whitespace-pre-wrap">{value || "—"}</p>
    </div>
  );
}
