import Link from "next/link";
import { getAppSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { InstanceList } from "@/components/activities/instance-list";
import { assigneeLabel, decidableInstancesWhere, isValidationLate } from "@/lib/activities/access";
import { getActivitySettings } from "@/lib/activities/engine";
import { formatLomeDateTime } from "@/lib/activities/time";
import { canDecideAtLevel, currentLevel, levelLabel, parseCircuit } from "@/lib/activities/validation-circuit";

// Espace des superviseurs et responsables : soumissions à contrôler (avec le
// retard de validation, suivi séparément du retard d'exécution), activités
// renvoyées en correction, validations récentes.

const TABS = [
  { key: "a-controler", label: "À contrôler" },
  { key: "en-correction", label: "Renvoyées en correction" },
  { key: "motifs", label: "Motifs à examiner" },
  { key: "validees", label: "Validées (30 jours)" },
] as const;

export default async function ActivityValidationPage({ searchParams }: { searchParams: Promise<{ vue?: string }> }) {
  const { vue } = await searchParams;
  const session = await getAppSession();
  const user = session!.user;
  const now = new Date();
  const scope = decidableInstancesWhere(user);
  const tab = TABS.find((t) => t.key === vue) ?? TABS[0];
  const since = new Date(now.getTime() - 30 * 24 * 3600 * 1000);

  const include = {
    template: { select: { code: true, intitule: true } },
    responsable: { select: { name: true } },
    equipe: { select: { nom: true } },
  } as const;

  const [settings, soumises, enCorrection, validees, motifs] = await Promise.all([
    getActivitySettings(),
    prisma.activityInstance.findMany({
      where: { AND: [scope, { statut: "SOUMISE" }] },
      include: {
        ...include,
        template: { select: { code: true, intitule: true, departmentId: true } },
        submissions: { orderBy: { version: "desc" }, take: 1, select: { decisions: { select: { decideurId: true } } } },
      },
      orderBy: { soumiseLe: "asc" },
      take: 200,
    }),
    prisma.activityInstance.findMany({
      where: { AND: [scope, { statut: "A_CORRIGER" }] },
      include,
      orderBy: { echeanceLe: "asc" },
      take: 200,
    }),
    prisma.activityInstance.findMany({
      where: { AND: [scope, { statut: "VALIDEE", clotureLe: { gte: since } }] },
      include,
      orderBy: { clotureLe: "desc" },
      take: 200,
    }),
    // Non-réalisations déclarées par le responsable, motif à accepter ou refuser.
    prisma.activityInstance.findMany({
      where: { AND: [scope, { statut: "NON_REALISEE", motifStatut: "EN_ATTENTE" }] },
      include,
      orderBy: { clotureLe: "asc" },
      take: 200,
    }),
  ]);
  // Seulement celles dont le niveau en cours revient à l'utilisateur.
  const aControler = soumises
    .map((i) => {
      const circuit = parseCircuit(i.niveauxValidation);
      return { ...i, circuit, level: currentLevel(circuit, i.niveauEnCours) };
    })
    .filter((i) =>
      canDecideAtLevel(
        user,
        i.level,
        { responsableId: i.responsableId, superviseurId: i.superviseurId, departmentId: i.template.departmentId },
        i.submissions[0]?.decisions.map((d) => d.decideurId) ?? []
      )
    );
  const counts = {
    "a-controler": aControler.length,
    "en-correction": enCorrection.length,
    motifs: motifs.length,
    validees: validees.length,
  };
  const late = aControler.filter((i) => isValidationLate(i, settings.delaiValidationHeures, now));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/activites/validation?vue=${t.key}`}
            className={cn(
              "rounded-full border px-3 py-1 text-sm transition-colors",
              t.key === tab.key ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
            )}
          >
            {t.label} <span className="ml-1 tabular-nums opacity-80">{counts[t.key]}</span>
          </Link>
        ))}
      </div>

      {tab.key === "a-controler" && (
        <>
          {late.length > 0 && (
            <p className="text-sm">
              <Badge variant="warning" className="mr-2">
                {late.length} en retard de validation
              </Badge>
              soumises depuis plus de {settings.delaiValidationHeures} h.
            </p>
          )}
          {aControler.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune soumission en attente de contrôle.</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {aControler.map((i) => (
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
                        {assigneeLabel(i)} · soumise le {i.soumiseLe ? formatLomeDateTime(i.soumiseLe) : "—"} · échéance{" "}
                        {formatLomeDateTime(i.echeanceLe)}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1.5">
                      {i.soumiseLe && i.soumiseLe > i.echeanceLe && <Badge variant="outline">Soumise après l&apos;échéance</Badge>}
                      {isValidationLate(i, settings.delaiValidationHeures, now) && (
                        <Badge variant="warning">Retard de validation</Badge>
                      )}
                      {i.circuit.length > 1 && (
                        <Badge variant="outline">
                          Niveau {Math.min(i.niveauEnCours, i.circuit.length)}/{i.circuit.length} · {levelLabel(i.level)}
                        </Badge>
                      )}
                      <Badge variant="secondary">À contrôler</Badge>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {tab.key === "en-correction" && (
        <InstanceList instances={enCorrection} showResponsable now={now} emptyLabel="Aucune activité en correction." />
      )}
      {tab.key === "motifs" &&
        (motifs.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun motif de non-réalisation à examiner.</p>
        ) : (
          <ul className="divide-y rounded-md border">
            {motifs.map((i) => (
              <li key={i.id}>
                <Link href={`/activites/occurrences/${i.id}`} className="block px-3 py-2.5 hover:bg-muted/50">
                  <p className="truncate text-sm font-medium">
                    <span className="mr-2 font-mono text-xs text-muted-foreground">{i.template.code}</span>
                    {i.template.intitule}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {assigneeLabel(i)} · échéance {formatLomeDateTime(i.echeanceLe)} · motif : {i.motifNonRealisation}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        ))}
      {tab.key === "validees" && (
        <InstanceList instances={validees} showResponsable now={now} emptyLabel="Aucune validation sur les 30 derniers jours." />
      )}
    </div>
  );
}
