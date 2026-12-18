// Annexe A du cahier des charges : exemples d'activités récurrentes à
// préconfigurer. Importées en BROUILLON — les fréquences sont des
// propositions de départ que la Direction doit confirmer avant activation.

// Catégories d'origine (créées par la migration), avec leur libellé initial :
// si l'une d'elles a été supprimée depuis, l'import de l'annexe la recrée.
export const PRESET_CATEGORY_LABELS = {
  FINANCE: "Finance",
  CAISSE: "Caisse",
  COMMERCIAL: "Commercial",
  APPROVISIONNEMENT: "Approvisionnement",
  STOCK: "Stock",
  LOGISTIQUE: "Logistique",
  CREDIT: "Crédit / recouvrement",
  RH: "Ressources humaines",
  ADMINISTRATION: "Administration",
  MARKETING: "Marketing",
  DEVELOPPEMENT: "Développement",
  RELATION_CLIENT: "Relation clientèle",
  DIRECTION: "Direction",
} as const;

type Preset = {
  intitule: string;
  categorie: keyof typeof PRESET_CATEGORY_LABELS;
  frequenceIndicative: string;
  livrables: string;
  prioriteDefaut?: "BASSE" | "NORMALE" | "ELEVEE" | "URGENTE";
  indicateurs?: string;
  circuitValidation?: string;
  /** Données d'un autre module affichées sur l'occurrence (§10). */
  donneesLiees?: "CRM_PIPELINE" | "CRM_RECLAMATIONS" | "DEMANDES_ACHAT" | "AFRIGES_CAISSE" | "AFRIGES_VENTES" | "AFRIGES_STOCK" | "AFRIGES_CREDIT" | "AFRIGES_LIVRAISONS" | "AFRIGES_REAPPRO" | "AFRIGES_COMPTA" | "AFRIGES_RECLAMATIONS";
};

export const ANNEX_A_PRESETS: Preset[] = [
  {
    intitule: "Clôture journalière des caisses",
    categorie: "CAISSE",
    frequenceIndicative: "Quotidienne, selon les jours d'ouverture — échéance 18 h",
    livrables: "Journal de caisse clôturé ; état des encaissements ; état des dépenses ; justification des écarts.",
    prioriteDefaut: "ELEVEE",
    indicateurs: "Toutes les caisses ouvertes sont clôturées et rapprochées ; tout écart est justifié.",
    circuitValidation: "Contrôle par le responsable financier.",
    donneesLiees: "AFRIGES_CAISSE",
  },
  { intitule: "Contrôle des pièces et opérations de la journée", categorie: "FINANCE", frequenceIndicative: "Quotidienne", livrables: "Pièces contrôlées et anomalies signalées.", donneesLiees: "AFRIGES_COMPTA" },
  { intitule: "Rapprochement bancaire et Mobile Money", categorie: "FINANCE", frequenceIndicative: "Hebdomadaire ou mensuelle", livrables: "État de rapprochement.", donneesLiees: "AFRIGES_COMPTA" },
  { intitule: "Clôture financière mensuelle", categorie: "FINANCE", frequenceIndicative: "Mensuelle", livrables: "Situation financière et rapport mensuel.", prioriteDefaut: "ELEVEE", donneesLiees: "AFRIGES_COMPTA" },
  { intitule: "Préparation des tournées de recouvrement", categorie: "CREDIT", frequenceIndicative: "Quotidienne", livrables: "Liste des clients et échéances à visiter.", donneesLiees: "AFRIGES_CREDIT" },
  { intitule: "Contrôle des encaissements de recouvrement", categorie: "CREDIT", frequenceIndicative: "Quotidienne", livrables: "État des sommes collectées et reversées.", prioriteDefaut: "ELEVEE", donneesLiees: "AFRIGES_CREDIT" },
  { intitule: "Analyse des créances et retards", categorie: "CREDIT", frequenceIndicative: "Hebdomadaire", livrables: "État des créances et plan de suivi.", donneesLiees: "AFRIGES_CREDIT" },
  { intitule: "Analyse des besoins de réapprovisionnement", categorie: "APPROVISIONNEMENT", frequenceIndicative: "Hebdomadaire", livrables: "Liste des besoins et propositions de commandes.", donneesLiees: "AFRIGES_REAPPRO" },
  { intitule: "Suivi des commandes fournisseurs", categorie: "APPROVISIONNEMENT", frequenceIndicative: "Hebdomadaire", livrables: "État des commandes et livraisons attendues.", donneesLiees: "DEMANDES_ACHAT" },
  { intitule: "Contrôle des entrées et sorties de stock", categorie: "STOCK", frequenceIndicative: "Quotidienne", livrables: "Mouvements vérifiés et anomalies.", donneesLiees: "AFRIGES_STOCK" },
  { intitule: "Inventaire tournant", categorie: "STOCK", frequenceIndicative: "Hebdomadaire", livrables: "Fiche d'inventaire et écarts.", donneesLiees: "AFRIGES_STOCK" },
  { intitule: "Inventaire général", categorie: "STOCK", frequenceIndicative: "Mensuelle ou selon calendrier", livrables: "État de stock physique rapproché.", donneesLiees: "AFRIGES_STOCK" },
  { intitule: "Suivi des ventes et commandes", categorie: "COMMERCIAL", frequenceIndicative: "Quotidienne", livrables: "Rapport des ventes et commandes.", donneesLiees: "AFRIGES_VENTES" },
  { intitule: "Prospection et fidélisation", categorie: "COMMERCIAL", frequenceIndicative: "Hebdomadaire", livrables: "Comptes rendus et nouveaux prospects.", donneesLiees: "CRM_PIPELINE" },
  { intitule: "Suivi des réclamations", categorie: "RELATION_CLIENT", frequenceIndicative: "Quotidienne", livrables: "Réclamations traitées ou escaladées.", donneesLiees: "CRM_RECLAMATIONS" },
  { intitule: "Suivi des présences et absences", categorie: "RH", frequenceIndicative: "Quotidienne", livrables: "État de présence." },
  { intitule: "Réunion de coordination", categorie: "ADMINISTRATION", frequenceIndicative: "Hebdomadaire", livrables: "Compte rendu et décisions." },
  { intitule: "Planification des actions commerciales", categorie: "MARKETING", frequenceIndicative: "Mensuelle", livrables: "Calendrier des campagnes et bilan." },
  { intitule: "Revue de performance des départements", categorie: "DIRECTION", frequenceIndicative: "Mensuelle", livrables: "Compte rendu, décisions et plan d'action." },
  { intitule: "Suivi des partenariats et opportunités", categorie: "DEVELOPPEMENT", frequenceIndicative: "Mensuelle", livrables: "Pipeline et rapport de prospection.", donneesLiees: "CRM_PIPELINE" },
];
