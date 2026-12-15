import { describe, expect, it } from "vitest";
import { invalidValue, isStepAnswered, missingForSubmission, type StepState } from "@/lib/activities/execution";

function step(overrides: Partial<StepState>): StepState {
  return {
    id: "s1",
    ordre: 1,
    intitule: "Étape",
    obligatoire: true,
    typeReponse: "CASE",
    choix: [],
    pieceJointeRequise: false,
    fait: false,
    valeur: null,
    ...overrides,
  };
}

describe("invalidValue", () => {
  it("accepte un nombre avec virgule décimale et refuse du texte", () => {
    expect(invalidValue(step({ typeReponse: "NOMBRE" }), "12,5")).toBeNull();
    expect(invalidValue(step({ typeReponse: "NOMBRE" }), "douze")).not.toBeNull();
  });
  it("n'accepte que les choix proposés", () => {
    const s = step({ typeReponse: "CHOIX", choix: ["Conforme", "Écart"] });
    expect(invalidValue(s, "Écart")).toBeNull();
    expect(invalidValue(s, "Autre")).not.toBeNull();
  });
  it("une valeur vide reste enregistrable", () => {
    expect(invalidValue(step({ typeReponse: "DATE" }), "")).toBeNull();
  });
});

describe("missingForSubmission (scénario 7)", () => {
  it("bloque une étape obligatoire non renseignée et indique laquelle", () => {
    const missing = missingForSubmission(
      [step({ id: "a", intitule: "Compter la caisse" }), step({ id: "b", ordre: 2, obligatoire: false })],
      new Map()
    );
    expect(missing).toEqual(["Étape 1 « Compter la caisse » : réponse obligatoire."]);
  });

  it("bloque une pièce exigée absente, même si l'étape est cochée", () => {
    const s = step({ id: "a", fait: true, pieceJointeRequise: true, intitule: "Joindre le journal" });
    expect(missingForSubmission([s], new Map())).toEqual(["Étape 1 « Joindre le journal » : pièce justificative obligatoire."]);
    expect(missingForSubmission([s], new Map([["a", 1]]))).toEqual([]);
  });

  it("une valeur invalide ne compte pas comme renseignée", () => {
    expect(isStepAnswered(step({ typeReponse: "OUI_NON", valeur: "PEUT-ÊTRE" }))).toBe(false);
    expect(isStepAnswered(step({ typeReponse: "OUI_NON", valeur: "OUI" }))).toBe(true);
  });

  it("aucune checklist : soumission possible", () => {
    expect(missingForSubmission([], new Map())).toEqual([]);
  });
});
