// Annexe A du cahier des charges : exemples d'activités récurrentes à
// préconfigurer. Importées en BROUILLON — les fréquences sont des
// propositions de départ que la Direction doit confirmer avant activation.

type Preset = {
  intitule: string;
  categorie:
    | "FINANCE"
    | "CAISSE"
    | "COMMERCIAL"
    | "APPROVISIONNEMENT"
    | "STOCK"
    | "LOGISTIQUE"
    | "CREDIT"
    | "RH"
    | "ADMINISTRATION"
    | "MARKETING"
    | "DEVELOPPEMENT"
    | "RELATION_CLIENT"
    | "DIRECTION";
  frequenceIndicative: string;
  livrables: string;
  prioriteDefaut?: "BASSE" | "NORMALE" | "ELEVEE" | "URGENTE";
  indicateurs?: string;
  circuitValidation?: string;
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
  },
  { intitule: "Contrôle des pièces et opérations de la journée", categorie: "FINANCE", frequenceIndicative: "Quotidienne", livrables: "Pièces contrôlées et anomalies signalées." },
  { intitule: "Rapprochement bancaire et Mobile Money", categorie: "FINANCE", frequenceIndicative: "Hebdomadaire ou mensuelle", livrables: "État de rapprochement." },
  { intitule: "Clôture financière mensuelle", categorie: "FINANCE", frequenceIndicative: "Mensuelle", livrables: "Situation financière et rapport mensuel.", prioriteDefaut: "ELEVEE" },
  { intitule: "Préparation des tournées de recouvrement", categorie: "CREDIT", frequenceIndicative: "Quotidienne", livrables: "Liste des clients et échéances à visiter." },
  { intitule: "Contrôle des encaissements de recouvrement", categorie: "CREDIT", frequenceIndicative: "Quotidienne", livrables: "État des sommes collectées et reversées.", prioriteDefaut: "ELEVEE" },
  { intitule: "Analyse des créances et retards", categorie: "CREDIT", frequenceIndicative: "Hebdomadaire", livrables: "État des créances et plan de suivi." },
  { intitule: "Analyse des besoins de réapprovisionnement", categorie: "APPROVISIONNEMENT", frequenceIndicative: "Hebdomadaire", livrables: "Liste des besoins et propositions de commandes." },
  { intitule: "Suivi des commandes fournisseurs", categorie: "APPROVISIONNEMENT", frequenceIndicative: "Hebdomadaire", livrables: "État des commandes et livraisons attendues." },
  { intitule: "Contrôle des entrées et sorties de stock", categorie: "STOCK", frequenceIndicative: "Quotidienne", livrables: "Mouvements vérifiés et anomalies." },
  { intitule: "Inventaire tournant", categorie: "STOCK", frequenceIndicative: "Hebdomadaire", livrables: "Fiche d'inventaire et écarts." },
  { intitule: "Inventaire général", categorie: "STOCK", frequenceIndicative: "Mensuelle ou selon calendrier", livrables: "État de stock physique rapproché." },
  { intitule: "Suivi des ventes et commandes", categorie: "COMMERCIAL", frequenceIndicative: "Quotidienne", livrables: "Rapport des ventes et commandes." },
  { intitule: "Prospection et fidélisation", categorie: "COMMERCIAL", frequenceIndicative: "Hebdomadaire", livrables: "Comptes rendus et nouveaux prospects." },
  { intitule: "Suivi des réclamations", categorie: "RELATION_CLIENT", frequenceIndicative: "Quotidienne", livrables: "Réclamations traitées ou escaladées." },
  { intitule: "Suivi des présences et absences", categorie: "RH", frequenceIndicative: "Quotidienne", livrables: "État de présence." },
  { intitule: "Réunion de coordination", categorie: "ADMINISTRATION", frequenceIndicative: "Hebdomadaire", livrables: "Compte rendu et décisions." },
  { intitule: "Planification des actions commerciales", categorie: "MARKETING", frequenceIndicative: "Mensuelle", livrables: "Calendrier des campagnes et bilan." },
  { intitule: "Revue de performance des départements", categorie: "DIRECTION", frequenceIndicative: "Mensuelle", livrables: "Compte rendu, décisions et plan d'action." },
  { intitule: "Suivi des partenariats et opportunités", categorie: "DEVELOPPEMENT", frequenceIndicative: "Mensuelle", livrables: "Pipeline et rapport de prospection." },
];
