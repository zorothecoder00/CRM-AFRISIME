import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "@/lib/permissions";
import { decidableInstancesWhere, type ActivityUser } from "@/lib/activities/access";
import {
  afterValidation,
  canDecideAtLevel,
  canGrantDelegation,
  canSelfValidate,
  delegationCovers,
  currentLevel,
  DEFAULT_CIRCUIT,
  expectedValidatorId,
  parseCircuit,
  type NiveauValidation,
} from "@/lib/activities/validation-circuit";

const P = PERMISSIONS;
const user = (id: string, permissions: string[] = [], departmentId: string | null = "dep-a"): ActivityUser => ({ id, permissions, departmentId });

const superviseur = user("sup");
const chefDepA = user("chef-a", [P.ACTIVITY_MANAGE, P.ACTIVITY_VALIDATE]);
const chefDepB = user("chef-b", [P.ACTIVITY_MANAGE, P.ACTIVITY_VALIDATE], "dep-b");
const dg = user("dg", [P.ACTIVITY_MANAGE_ALL, P.ACTIVITY_VALIDATE], null);
const admin = user("admin", [P.ACTIVITY_MANAGE_ALL, P.ACTIVITY_SETTINGS], null);

const instance = { responsableId: "collab", superviseurId: "sup", departmentId: "dep-a" };

describe("parseCircuit", () => {
  it("revient au circuit par défaut si le JSON est vide ou invalide", () => {
    expect(parseCircuit(null)).toEqual(DEFAULT_CIRCUIT);
    expect(parseCircuit([])).toEqual(DEFAULT_CIRCUIT);
    expect(parseCircuit([{ type: "INCONNU" }])).toEqual(DEFAULT_CIRCUIT);
  });

  it("garde les niveaux valides, au plus trois, et écarte une personne sans identifiant", () => {
    expect(
      parseCircuit([{ type: "SUPERVISEUR" }, { type: "PERSONNE" }, { type: "PERSONNE", userId: "u1" }, { type: "DIRECTION" }, { type: "DIRECTION" }])
    ).toEqual([{ type: "SUPERVISEUR" }, { type: "PERSONNE", userId: "u1" }, { type: "DIRECTION" }]);
  });
});

describe("canDecideAtLevel", () => {
  const sup: NiveauValidation = { type: "SUPERVISEUR" };
  const dep: NiveauValidation = { type: "RESPONSABLE_DEPARTEMENT" };
  const dir: NiveauValidation = { type: "DIRECTION" };

  it("niveau superviseur : le superviseur désigné ou un responsable du département", () => {
    expect(canDecideAtLevel(superviseur, sup, instance, [])).toBe(true);
    expect(canDecideAtLevel(chefDepA, sup, instance, [])).toBe(true);
    expect(canDecideAtLevel(chefDepB, sup, instance, [])).toBe(false);
  });

  it("niveau département : pas le superviseur s'il n'a pas le droit de valider", () => {
    expect(canDecideAtLevel(superviseur, dep, instance, [])).toBe(false);
    expect(canDecideAtLevel(chefDepA, dep, instance, [])).toBe(true);
    expect(canDecideAtLevel(chefDepB, dep, instance, [])).toBe(false);
  });

  it("niveau Direction : droit de valider sur tous les départements, pas le paramétrage technique", () => {
    expect(canDecideAtLevel(dg, dir, instance, [])).toBe(true);
    expect(canDecideAtLevel(chefDepA, dir, instance, [])).toBe(false);
    expect(canDecideAtLevel(admin, dir, instance, [])).toBe(false);
  });

  it("personne désignée ; si c'est le responsable, un responsable du département la remplace", () => {
    expect(canDecideAtLevel(user("u1"), { type: "PERSONNE", userId: "u1" }, instance, [])).toBe(true);
    expect(canDecideAtLevel(user("u2"), { type: "PERSONNE", userId: "u1" }, instance, [])).toBe(false);
    expect(canDecideAtLevel(chefDepA, { type: "PERSONNE", userId: "collab" }, instance, [])).toBe(true);
  });

  it("jamais le responsable, jamais deux niveaux par la même personne", () => {
    const chefResponsable = { ...instance, responsableId: "chef-a" };
    expect(canDecideAtLevel(chefDepA, sup, chefResponsable, [])).toBe(false);
    expect(canDecideAtLevel(chefDepA, dep, instance, ["chef-a"])).toBe(false);
    expect(canDecideAtLevel(dg, dir, instance, ["sup", "chef-a"])).toBe(true);
  });
});

describe("progression", () => {
  const circuit: NiveauValidation[] = [{ type: "SUPERVISEUR" }, { type: "RESPONSABLE_DEPARTEMENT" }, { type: "DIRECTION" }];

  it("transmet au niveau suivant puis termine au dernier", () => {
    expect(afterValidation(circuit, 1)).toEqual({ final: false, next: 2 });
    expect(afterValidation(circuit, 3)).toEqual({ final: true });
    expect(afterValidation(DEFAULT_CIRCUIT, 1)).toEqual({ final: true });
  });

  it("borne le niveau en cours au circuit", () => {
    expect(currentLevel(circuit, 2)).toEqual({ type: "RESPONSABLE_DEPARTEMENT" });
    expect(currentLevel(DEFAULT_CIRCUIT, 3)).toEqual({ type: "SUPERVISEUR" });
  });

  it("désigne la personne attendue seulement pour un niveau nominatif", () => {
    expect(expectedValidatorId({ type: "PERSONNE", userId: "u1" })).toBe("u1");
    expect(expectedValidatorId({ type: "DIRECTION" })).toBeNull();
  });
});

describe("decidableInstancesWhere", () => {
  // Prisma 7 traduit OR: [..., {}] en « aucune ligne » : la Direction ne
  // voyait plus rien à contrôler. Le filtre ne doit jamais contenir d'objet vide.
  const hasEmptyObject = (v: unknown): boolean =>
    Array.isArray(v)
      ? v.some(hasEmptyObject)
      : !!v && typeof v === "object" && (Object.keys(v).length === 0 || Object.values(v).some(hasEmptyObject));

  it("Direction : toutes les occurrences sauf les siennes, sans objet vide", () => {
    const where = decidableInstancesWhere(dg);
    expect(hasEmptyObject(where)).toBe(false);
    expect(where).toEqual({ OR: [{ responsableId: null }, { responsableId: { not: "dg" } }] });
  });

  it("responsable de département et superviseur : leur périmètre seulement", () => {
    expect(hasEmptyObject(decidableInstancesWhere(chefDepA))).toBe(false);
    expect(JSON.stringify(decidableInstancesWhere(chefDepA))).toContain("dep-a");
    expect(JSON.stringify(decidableInstancesWhere(superviseur))).not.toContain("template");
  });
});

describe("délégation d'auto-validation", () => {
  const now = new Date("2026-12-16T10:00:00Z");
  const base = {
    beneficiaireId: "collab",
    templateId: null as string | null,
    departmentId: "dep-a" as string | null,
    debut: new Date("2026-12-01T00:00:00Z"),
    fin: new Date("2026-12-31T23:59:59Z"),
    revoqueeLe: null as Date | null,
  };
  const activity = { responsableId: "collab", templateId: "tpl-1", departmentId: "dep-a" };

  it("couvre les activités du bénéficiaire dans le périmètre et la période", () => {
    expect(delegationCovers(base, activity, now)).toBe(true);
    expect(delegationCovers({ ...base, templateId: "tpl-1", departmentId: null }, activity, now)).toBe(true);
    expect(delegationCovers({ ...base, templateId: "tpl-2", departmentId: null }, activity, now)).toBe(false);
    expect(delegationCovers({ ...base, departmentId: "dep-b" }, activity, now)).toBe(false);
  });

  it("ne couvre ni une autre personne, ni hors période, ni après révocation", () => {
    expect(delegationCovers(base, { ...activity, responsableId: "autre" }, now)).toBe(false);
    expect(delegationCovers(base, activity, new Date("2027-01-02T00:00:00Z"))).toBe(false);
    expect(delegationCovers({ ...base, revoqueeLe: new Date("2026-12-10") }, activity, now)).toBe(false);
    expect(delegationCovers({ ...base, templateId: null, departmentId: null }, activity, now)).toBe(false);
  });

  it("autorise l'auto-validation au premier niveau seulement", () => {
    const self = user("collab");
    expect(canSelfValidate(self, 1, activity, true)).toBe(true);
    expect(canSelfValidate(self, 2, activity, true)).toBe(false);
    expect(canSelfValidate(self, 1, activity, false)).toBe(false);
    expect(canSelfValidate(user("autre"), 1, activity, true)).toBe(false);
  });

  it("est accordée par qui peut valider sur le périmètre", () => {
    expect(canGrantDelegation(chefDepA, "dep-a")).toBe(true);
    expect(canGrantDelegation(chefDepA, "dep-b")).toBe(false);
    expect(canGrantDelegation(chefDepA, null)).toBe(false);
    expect(canGrantDelegation(dg, null)).toBe(true);
    expect(canGrantDelegation(admin, "dep-a")).toBe(false);
  });
});
