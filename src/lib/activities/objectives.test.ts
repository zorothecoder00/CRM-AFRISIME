import { describe, expect, it } from "vitest";
import {
  countObjectives,
  describeObjective,
  evaluateObjective,
  hasObjective,
  objectiveRate,
  parseNumber,
  type Objective,
} from "@/lib/activities/objectives";

const none: Objective = { objectifOperateur: null, objectifValeur: null, objectifValeur2: null, objectifUnite: null, objectifReponse: null };
const num = (o: Partial<Objective>): Objective => ({ ...none, ...o });

describe("evaluateObjective", () => {
  it("compare une valeur numérique à sa cible", () => {
    expect(evaluateObjective("NOMBRE", num({ objectifOperateur: "EGAL", objectifValeur: 0 }), "0")).toBe(true);
    expect(evaluateObjective("NOMBRE", num({ objectifOperateur: "EGAL", objectifValeur: 0 }), "1500")).toBe(false);
    expect(evaluateObjective("NOMBRE", num({ objectifOperateur: "AU_MOINS", objectifValeur: 90 }), "92,5")).toBe(true);
    expect(evaluateObjective("NOMBRE", num({ objectifOperateur: "AU_PLUS", objectifValeur: 5000 }), "5 000")).toBe(true);
    expect(evaluateObjective("NOMBRE", num({ objectifOperateur: "ENTRE", objectifValeur: 10, objectifValeur2: 20 }), "21")).toBe(false);
    expect(evaluateObjective("NOMBRE", num({ objectifOperateur: "ENTRE", objectifValeur: 20, objectifValeur2: 10 }), "15")).toBe(true);
  });

  it("compare une réponse oui/non ou à choix à la réponse attendue", () => {
    expect(evaluateObjective("OUI_NON", num({ objectifReponse: "OUI" }), "OUI")).toBe(true);
    expect(evaluateObjective("OUI_NON", num({ objectifReponse: "OUI" }), "NON")).toBe(false);
    expect(evaluateObjective("CHOIX", num({ objectifReponse: "Conforme" }), "Écart justifié")).toBe(false);
  });

  it("ne juge rien sans objectif ou sans réponse", () => {
    expect(evaluateObjective("NOMBRE", none, "12")).toBeNull();
    expect(evaluateObjective("NOMBRE", num({ objectifOperateur: "AU_MOINS", objectifValeur: 90 }), "")).toBeNull();
    expect(evaluateObjective("NOMBRE", num({ objectifOperateur: "AU_MOINS", objectifValeur: 90 }), "abc")).toBeNull();
    expect(evaluateObjective("TEXTE", num({ objectifReponse: "x" }), "x")).toBeNull();
    expect(hasObjective("NOMBRE", num({ objectifOperateur: "ENTRE", objectifValeur: 1 }))).toBe(false);
  });
});

describe("affichage et taux", () => {
  it("décrit la cible", () => {
    expect(describeObjective("NOMBRE", num({ objectifOperateur: "AU_PLUS", objectifValeur: 0, objectifUnite: "FCFA" }))).toBe("≤ 0 FCFA");
    expect(describeObjective("NOMBRE", num({ objectifOperateur: "ENTRE", objectifValeur: 10, objectifValeur2: 20.5 }))).toBe("entre 10 et 20,5");
    expect(describeObjective("OUI_NON", num({ objectifReponse: "OUI" }))).toBe("Oui");
    expect(describeObjective("CHOIX", num({ objectifReponse: "Conforme" }))).toBe("« Conforme »");
  });

  it("compte les objectifs évalués et atteints", () => {
    const c = countObjectives([{ objectifAtteint: true }, { objectifAtteint: false }, { objectifAtteint: null }, { objectifAtteint: true }]);
    expect(c).toEqual({ evalues: 3, atteints: 2 });
    expect(objectiveRate(c)).toBe(67);
    expect(objectiveRate({ evalues: 0, atteints: 0 })).toBeNull();
  });

  it("lit les nombres saisis à la française", () => {
    expect(parseNumber("1 250,5")).toBe(1250.5);
    expect(parseNumber("")).toBeNull();
  });
});
