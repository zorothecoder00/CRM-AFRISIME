import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "@/lib/permissions";
import { decidableInstancesWhere, type ActivityUser } from "@/lib/activities/access";
import {
  afterValidation,
  canDecideAtLevel,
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
