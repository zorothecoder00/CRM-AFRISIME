import { describe, expect, it } from "vitest";
import { buildConsolidated, domaineOf, summarize, type ValidatedPoint } from "./consolidated";

const day = (d: number) => new Date(Date.UTC(2026, 11, d, 18));
function point(over: Partial<ValidatedPoint>): ValidatedPoint {
  return {
    templateId: "t1", templateCode: "ACT-0001", templateIntitule: "Clôture", donneesLiees: "AFRIGES_CAISSE",
    instanceId: "i", echeanceLe: day(10), valideLe: day(10), valideur: "Fatou", cle: "ecart_total", intitule: "Écart",
    valeur: 0, valeurAfriges: 0, objectifOperateur: "EGAL", objectifValeur: 0, objectifValeur2: null, unite: "FCFA", objectifAtteint: true,
    ...over,
  };
}

describe("buildConsolidated", () => {
  it("garde la dernière valeur validée et l'évolution dans l'ordre chronologique", () => {
    const s = buildConsolidated([point({ echeanceLe: day(12), valeur: 5, objectifAtteint: false, instanceId: "b" }), point({ echeanceLe: day(10), valeur: 0, instanceId: "a" })], [], day(1));
    expect(s).toHaveLength(1);
    expect(s[0].last.instanceId).toBe("b");
    expect(s[0].evolution).toEqual([0, 5]);
    expect(s[0].manques).toBe(1);
    expect(s[0].manquesDeSuite).toBe(1);
  });

  it("ignore les valeurs non numériques et les séries hors période", () => {
    expect(buildConsolidated([point({ valeur: null })], [], day(1))).toHaveLength(0);
    expect(buildConsolidated([point({ echeanceLe: day(2) })], [], day(5))).toHaveLength(0);
  });

  it("marque périmée une série dont une occurrence plus récente est en retard, même hors période", () => {
    const overdue = [{ templateId: "t1", instanceId: "late", echeanceLe: day(9) }];
    const s = buildConsolidated([point({ echeanceLe: day(2) })], overdue, day(5));
    expect(s).toHaveLength(1);
    expect(s[0].perimee?.instanceId).toBe("late");
    // Une occurrence en retard plus ANCIENNE que le dernier point ne compte pas.
    expect(buildConsolidated([point({ echeanceLe: day(10) })], overdue, day(5))[0].perimee).toBeNull();
  });

  it("sépare la banque de la comptabilité et résume", () => {
    expect(domaineOf("AFRIGES_COMPTA", "rapprochements_en_cours")).toBe("Banque");
    expect(domaineOf("AFRIGES_COMPTA", "ecritures_a_valider")).toBe("Comptabilité");
    const s = buildConsolidated(
      [point({}), point({ cle: "clotures_avec_ecart", objectifAtteint: false, valeur: 2 }), point({ templateId: "t2", cle: "resolues", objectifOperateur: null, objectifValeur: null, objectifAtteint: null, donneesLiees: "AFRIGES_RECLAMATIONS" })],
      [],
      day(1)
    );
    expect(summarize(s)).toMatchObject({ suivis: 3, domaines: 2, activites: 2, avecObjectif: 2, atteints: 1, horsObjectif: 1, perimees: 0 });
  });
});
