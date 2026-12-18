// Catalogue (sans dépendance serveur) des liaisons AfriGes des activités
// récurrentes : libellés des sources et chiffres numériques qu'une étape de
// checklist peut reprendre en pré-remplissage. Les clés `cle` sont celles du
// contrat d'AfriGes (lib/afriflow.ts côté AfriGes) : ne pas les renommer d'un
// seul côté.

export type AfrigesLien =
  | "AFRIGES_CAISSE"
  | "AFRIGES_VENTES"
  | "AFRIGES_STOCK"
  | "AFRIGES_CREDIT"
  | "AFRIGES_LIVRAISONS"
  | "AFRIGES_REAPPRO"
  | "AFRIGES_COMPTA"
  | "AFRIGES_RECLAMATIONS";

export const AFRIGES_LIENS: readonly AfrigesLien[] = [
  "AFRIGES_CAISSE",
  "AFRIGES_VENTES",
  "AFRIGES_STOCK",
  "AFRIGES_CREDIT",
  "AFRIGES_LIVRAISONS",
  "AFRIGES_REAPPRO",
  "AFRIGES_COMPTA",
  "AFRIGES_RECLAMATIONS",
];

export function isAfrigesLien(type: string | null | undefined): type is AfrigesLien {
  return !!type && (AFRIGES_LIENS as readonly string[]).includes(type);
}

/** Chiffres qu'une étape « Nombre » peut reprendre d'AfriGes, par source. */
export const AFRIGES_CHIFFRES: Record<AfrigesLien, { cle: string; label: string }[]> = {
  AFRIGES_CAISSE: [
    { cle: "ecart_total", label: "Écart total de caisse (réel − théorique)" },
    { cle: "solde_theorique", label: "Solde théorique" },
    { cle: "solde_reel", label: "Solde réel compté" },
    { cle: "encaissements", label: "Encaissements" },
    { cle: "decaissements", label: "Dépenses / décaissements" },
    { cle: "ventes_cloturees", label: "Ventes des clôtures" },
    { cle: "clotures_avec_ecart", label: "Clôtures avec écart" },
    { cle: "clotures_non_comptees", label: "Clôtures sans comptage réel" },
    { cle: "sessions_non_cloturees", label: "Caisses ouvertes depuis plus de 24 h" },
  ],
  AFRIGES_VENTES: [
    { cle: "chiffre_affaires", label: "Chiffre d'affaires" },
    { cle: "nombre_ventes", label: "Nombre de ventes" },
    { cle: "panier_moyen", label: "Panier moyen" },
    { cle: "ventes_credit", label: "Ventes à crédit" },
    { cle: "ventes_annulees", label: "Ventes annulées" },
    { cle: "ca_ria", label: "Chiffre d'affaires — communauté RIA" },
    { cle: "ca_ordinaire", label: "Chiffre d'affaires — clients ordinaires enregistrés" },
    { cle: "ca_passage", label: "Chiffre d'affaires — clients de passage" },
    { cle: "part_ria", label: "Part du chiffre d'affaires avec la communauté RIA" },
    { cle: "part_clients_enregistres", label: "Part des ventes à des clients enregistrés" },
  ],
  AFRIGES_STOCK: [
    { cle: "lignes_en_ecart", label: "Produits en écart d'inventaire" },
    { cle: "ecart_quantite", label: "Écart cumulé d'inventaire" },
    { cle: "ruptures", label: "Produits en rupture" },
    { cle: "sous_seuil", label: "Produits sous le seuil d'alerte" },
    { cle: "anomalies_ouvertes", label: "Anomalies de stock non traitées" },
  ],
  AFRIGES_CREDIT: [
    { cle: "montant_en_retard", label: "Montant des échéances en retard" },
    { cle: "credits_en_retard", label: "Crédits en retard" },
    { cle: "remboursements", label: "Remboursements encaissés" },
    { cle: "montant_du_jour", label: "Montant à collecter aujourd'hui" },
    { cle: "taux_collecte", label: "Taux de collecte des tournées (%)" },
  ],
  AFRIGES_LIVRAISONS: [
    { cle: "livrees", label: "Commandes livrées" },
    { cle: "en_retard", label: "Livraisons en retard" },
    { cle: "anomalies", label: "Livraisons en anomalie" },
    { cle: "a_preparer", label: "Commandes à préparer" },
  ],
  AFRIGES_REAPPRO: [
    { cle: "produits_a_commander", label: "Produits à commander" },
    { cle: "montant_estimatif", label: "Montant estimatif de la proposition" },
  ],
  AFRIGES_COMPTA: [
    { cle: "ecritures_a_valider", label: "Écritures en attente de validation" },
    { cle: "controles_bloquants", label: "Erreurs bloquantes (contrôles de cohérence)" },
    { cle: "anomalies", label: "Anomalies signalées par les contrôles" },
    { cle: "compte_attente_lignes", label: "Lignes du compte d'attente à imputer" },
    { cle: "compte_attente_montant", label: "Montant du compte d'attente à imputer" },
    { cle: "releve_non_rapproche", label: "Lignes de relevé bancaire non rapprochées" },
    { cle: "releve_non_rapproche_montant", label: "Montant des lignes de relevé non rapprochées" },
    { cle: "ecritures_banque_non_rapprochees", label: "Écritures de banque de la période sans ligne de relevé" },
    { cle: "rapprochements_en_cours", label: "États de rapprochement non validés" },
    { cle: "ecart_dernier_rapprochement", label: "Écart du dernier état de rapprochement" },
    { cle: "factures_non_rapprochees", label: "Factures fournisseurs non rapprochées" },
    { cle: "resultat", label: "Résultat de la période" },
    { cle: "tva_nette", label: "TVA nette de la période" },
    { cle: "solde_caisse_comptable", label: "Solde comptable des caisses" },
    { cle: "solde_banque_comptable", label: "Solde comptable des banques" },
  ],
  AFRIGES_RECLAMATIONS: [
    { cle: "recues", label: "Réclamations reçues sur la période" },
    { cle: "ouvertes", label: "Réclamations ouvertes" },
    { cle: "non_prises_en_charge", label: "Réclamations non prises en charge" },
    { cle: "ouvertes_anciennes", label: "Réclamations ouvertes depuis plus de 7 jours" },
    { cle: "urgentes", label: "Réclamations urgentes ou prioritaires ouvertes" },
    { cle: "resolues", label: "Réclamations résolues sur la période" },
    { cle: "delai_prise_en_charge", label: "Délai moyen de prise en charge (jours)" },
    { cle: "delai_traitement", label: "Délai moyen de traitement (jours)" },
    { cle: "litiges_ouverts", label: "Litiges clients ouverts (toute l'entreprise)" },
  ],
};

export function afrigesChiffreLabel(source: string | null | undefined, cle: string | null | undefined): string | null {
  if (!cle || !isAfrigesLien(source)) return null;
  return AFRIGES_CHIFFRES[source].find((c) => c.cle === cle)?.label ?? cle;
}
