/**
 * Captures d'ecran du guide d'utilisation (public/guide/<id>.jpg) et
 * legendes de leurs reperes numerotes. Les reperes sont poses par
 * scripts/capture-guide-screenshots.ts, dans le meme ordre que `markers`
 * ci-dessous : modifier l'un impose de relancer le script.
 * Donnees affichees = comptes et donnees de demonstration locaux.
 */

export type GuideScreenshot = {
  title: string;
  caption: string;
  markers: string[];
  /** Capture prise sur un écran de téléphone (390 × 844, en double résolution). */
  device?: "phone";
};

export const GUIDE_SCREENSHOT_SIZE = { width: 1440, height: 900 };
export const GUIDE_PHONE_SCREENSHOT_SIZE = { width: 780, height: 1688 };

export const GUIDE_SCREENSHOTS: Record<string, GuideScreenshot> = {
  connexion: {
    title: "Page de connexion",
    caption: "Première page affichée tant que vous n'êtes pas connecté.",
    markers: ["E-mail professionnel", "Mot de passe (l'œil permet de l'afficher)", "Mot de passe oublié : voir la procédure ci-dessous", "Se connecter"],
  },
  "espace-personnel": {
    title: "Espace personnel",
    caption: "Page d'accueil après connexion, ici pour un compte Collaborateur.",
    markers: [
      "« Pour vous » : raccourcis choisis selon votre rôle",
      "Raccourcis avec compteurs : demandes, messagerie, courrier, notifications",
      "Menu profil : paramètres, guide, déconnexion",
      "Briefing du jour et actions prioritaires",
    ],
  },
  taches: {
    title: "Liste des tâches",
    caption: "Les tâches d'un projet, filtrables et affichables de plusieurs façons.",
    markers: ["Filtres : projet, priorité, statut, période", "Changer de vue : Liste, Kanban, Gantt, Mind Map…", "Créer une tâche", "Statut et priorité modifiables directement dans la liste"],
  },
  "fiche-tache": {
    title: "Fiche d'une tâche en révision",
    caption: "Une tâche soumise à validation, vue par son premier approbateur.",
    markers: [
      "Statut de la tâche (ici « En révision »)",
      "Demander un report de l'échéance",
      "Circuit de validation : chaque étape et son état",
      "Approuver : passe à l'étape suivante, ou termine la tâche",
      "Refuser : la tâche revient à son créateur",
    ],
  },
  "fiche-projet": {
    title: "Fiche projet",
    caption: "En-tête et onglets d'un projet.",
    markers: ["Statut du projet, modifiable", "Supprimer : le projet part dans la corbeille", "Ouvrir Project Studio", "Les 18 onglets du projet"],
  },
  "project-studio": {
    title: "Project Studio",
    caption: "La boîte à outils méthodologique d'un projet, organisée en 8 familles.",
    markers: ["Les familles d'outils, de la conception à la capitalisation", "Outil ouvert (ici « Vues »)", "Les différents affichages des tâches du projet"],
  },
  "planning-personnel": {
    title: "Planning personnel",
    caption: "L'agenda de travail individuel, relié aux tâches.",
    markers: [
      "Demander un créneau à un collègue",
      "Ajouter une activité, ou capturer une idée en un clic",
      "Vues : semaine, jour, mois, agenda, liste, timeline",
      "Tâches sans créneau : à glisser dans la grille",
      "Bilan de fin de journée",
    ],
  },
  demande: {
    title: "Demande administrative",
    caption: "Détail d'une demande de recrutement et de son circuit de validation.",
    markers: ["Statut de la demande", "Circuit : qui doit valider, et où en est chaque étape"],
  },
  pipeline: {
    title: "Pipeline commercial",
    caption: "Les opportunités, colonne par étape. On les fait glisser d'une étape à l'autre.",
    markers: ["Une colonne par étape, avec le montant total", "Une opportunité : organisation, montant, responsable", "Créer une opportunité"],
  },
  "tableaux-de-bord": {
    title: "Tableaux de bord",
    caption: "Indicateurs clés de l'organisation, vus par la Direction.",
    markers: ["Recherche globale", "Choisir les widgets affichés", "Un widget : ici les tâches en retard"],
  },
  portail: {
    title: "Portail externe",
    caption: "Ce que voit un partenaire externe connecté à son portail.",
    markers: ["Menu du portail, adapté au profil du contact", "Uniquement les projets et opportunités qui le concernent", "Déconnexion"],
  },
  "activites-mes-activites": {
    title: "Mes activités",
    caption: "L'espace d'un collaborateur dans le module Activités récurrentes.",
    markers: [
      "Onglets du module (ils dépendent de vos droits)",
      "Filtres par statut, avec le nombre d'activités dans chacun",
      "Une activité à faire : cliquez pour l'ouvrir",
    ],
  },
  "activites-execution": {
    title: "Exécuter une activité",
    caption: "Une activité démarrée, en cours de renseignement par le collaborateur.",
    markers: [
      "Statut de l'occurrence",
      "Étape renseignée (coche verte) ; l'astérisque signale une étape obligatoire",
      "Joindre une pièce justificative à l'étape",
      "Soumettre au superviseur : les éléments manquants s'affichent si la soumission est refusée",
    ],
  },
  "activites-validation": {
    title: "Contrôler une activité soumise",
    caption: "Ce que voit le superviseur sur une activité qui attend sa décision. Les versions soumises et les décisions restent consultables plus bas sur la fiche.",
    markers: [
      "Signalée en retard de validation au-delà du délai de contrôle (24 h par défaut)",
      "Commentaire global, obligatoire pour demander une correction ; le lien en dessous permet de commenter des étapes précises",
      "Valider (l'activité est clôturée et verrouillée) ou demander une correction",
    ],
  },
  "activites-modele": {
    title: "Fiche d'un modèle d'activité",
    caption: "Un modèle de la Bibliothèque, vu par la Direction.",
    markers: [
      "Statut du modèle : seul un modèle actif génère des occurrences",
      "Checklist d'exécution : étapes, réponses attendues, pièces exigées",
      "Programmer : fréquence, heures, responsable et superviseur",
      "Programmation en place et prochaine occurrence",
    ],
  },
  "activites-tableau-de-bord": {
    title: "Tableau de bord des activités",
    caption: "Les indicateurs de la Direction pour le mois en cours.",
    markers: [
      "Filtres : période, département, collaborateur, superviseur, catégorie, priorité, type, statut, programmation",
      "Exports PDF et Excel des données filtrées",
      "Chiffres clés de la période",
      "Indicateurs, avec le détail de leur calcul",
    ],
  },
  "activites-indicateurs": {
    title: "Indicateurs consolidés",
    caption: "Les chiffres d'AfriGes tels que validés dans les activités, pour le mois en cours.",
    markers: [
      "Filtres : période, département, collaborateur, superviseur, catégorie, priorité, type, statut, programmation",
      "Exports PDF et Excel",
      "Une carte par domaine : dernières valeurs validées et objectifs atteints",
      "Chaque indicateur : valeur validée, objectif, évolution, écart avec AfriGes, date et valideur",
      "Indicateurs hors objectif (et chiffres périmés si une activité est en retard)",
    ],
  },
  "activites-ponctuelle": {
    title: "Créer une activité ponctuelle",
    caption: "Le formulaire ouvert par le bouton « Activité ponctuelle », en haut du module.",
    markers: [
      "Intitulé de l'activité exceptionnelle",
      "Début et échéance, à l'heure de Lomé",
      "Confier l'activité à une personne ou à une équipe",
      "Créer : le responsable (ou toute l'équipe) est prévenu",
    ],
  },
  "activites-equipe": {
    title: "Une activité confiée à une équipe",
    caption: "Ce que voit un membre de l'équipe tant que personne n'a pris l'activité en charge.",
    markers: [
      "Confiée à l'équipe, pas encore prise en charge",
      "Le premier membre qui clique en devient le responsable",
    ],
  },
  "activites-motif": {
    title: "Examiner un motif de non-réalisation",
    caption: "Ce que voit le superviseur quand un collaborateur déclare une activité non réalisée.",
    markers: [
      "Le motif déclaré, en attente d'examen",
      "Commentaire : obligatoire pour refuser le motif ou rouvrir l'activité",
      "Accepter, refuser (non-réalisation non justifiée) ou rouvrir l'activité",
    ],
  },
  "activites-circuit": {
    title: "Validation à plusieurs niveaux",
    caption: "Une dépense validée par la superviseure (niveau 1), en attente de la Direction (niveau 2), vue par le DG.",
    markers: [
      "Niveau en cours du circuit et validateur attendu",
      "Valider : au dernier niveau, l'activité est validée ; avant, elle passe au niveau suivant",
      "Le circuit et sa progression : qui a validé, ce qui reste",
    ],
  },
  "activites-delegations": {
    title: "Délégations d'auto-validation",
    caption: "Onglet Délégations, vu par le DG : qui peut valider lui-même ses activités, sur quel périmètre et jusqu'à quand.",
    markers: [
      "Accorder une délégation : bénéficiaire, activité ou département, période, motif",
      "Bénéficiaire, périmètre, période, auteur et motif",
      "Délégation en vigueur (et nombre d'auto-validations faites à ce titre)",
      "Révoquer à tout moment, avec un motif",
    ],
  },
  "activites-donnees-liees": {
    title: "Données liées et demandes",
    caption: "Une activité de prospection en cours : les données du CRM depuis l'occurrence précédente, et une demande créée depuis l'activité.",
    markers: [
      "Données liées : ici le pipeline CRM (opportunités, montants, étapes)",
      "Opportunités à relancer et clôtures prévues, avec un lien vers chacune",
      "Créer une demande (d'achat par défaut), qui suit le circuit du module Demandes",
      "Demandes créées depuis l'activité, avec leur statut",
    ],
  },
  "activites-afriges-prefill": {
    title: "Étapes pré-remplies par AfriGes",
    caption: "Le contrôle des pièces de la journée, lié à la comptabilité d'AfriGes : les étapes chiffrées arrivent pré-remplies, le collaborateur vérifie puis enregistre.",
    markers: [
      "Objectif mesurable de l'étape (ici : aucune écriture en attente)",
      "Valeur pré-remplie avec le chiffre AfriGes du moment",
      "Enregistrer l'étape : si la valeur saisie diffère d'AfriGes, l'écart est signalé",
      "Chaque étape « Nombre » peut reprendre un chiffre AfriGes différent",
    ],
  },
  "activites-afriges-compta": {
    title: "Chiffres AfriGes : la comptabilité",
    caption: "Plus bas sur la même fiche : la comptabilité d'AfriGes, pour toute l'entreprise, sans ressaisie.",
    markers: [
      "Données liées : comptabilité d'AfriGes, depuis l'occurrence précédente",
      "Écritures en attente, contrôles, compte d'attente, rapprochements, résultat, TVA et soldes (en rouge : à traiter)",
      "Anomalies signalées par les contrôles de cohérence, à examiner une à une",
      "État de la déclaration de TVA du mois précédent",
    ],
  },
  "activites-afriges-livraisons": {
    title: "Suivi des livraisons : la checklist",
    caption: "Un suivi des livraisons en cours : retards, anomalies et commandes à préparer arrivent pré-remplis depuis AfriGes.",
    markers: [
      "Objectif de l'étape : aucune livraison en retard",
      "Valeur pré-remplie avec le chiffre AfriGes, à vérifier puis enregistrer",
      "Chaque étape chiffrée reprend un chiffre AfriGes différent (ici les livraisons en anomalie)",
      "Le collaborateur explique chaque retard ou anomalie et la suite donnée",
    ],
  },
  "activites-afriges-livraisons-donnees": {
    title: "Suivi des livraisons : les chiffres AfriGes",
    caption: "Plus bas sur la même fiche : les commandes et tournées d'AfriGes, sans ressaisie.",
    markers: [
      "Données liées : livraisons d'AfriGes depuis l'occurrence précédente",
      "Indicateurs (en rouge : à traiter), dont les livraisons en retard",
      "Livraisons en anomalie : arrêt non effectué ou incident de tournée, avec le motif",
      "Commandes à préparer, avec client, montant, lieu et date souhaitée",
    ],
  },
  "activites-anomalie": {
    title: "Anomalies signalées sur une activité",
    caption: "Une clôture de caisse validée, contrôlée après coup, vue par la Direction.",
    markers: [
      "Signaler une anomalie (contrôleur, auditeur, Direction)",
      "Anomalie ouverte, avec sa gravité et sa description",
      "Prendre en traitement, puis clôturer avec une réponse",
    ],
  },
  "activites-mobile-mes-activites": {
    device: "phone",
    title: "Mes activités sur téléphone",
    caption: "La liste du collaborateur, filtrée par statut.",
    markers: ["Filtres par statut, avec leur nombre", "Une activité : touchez pour l'ouvrir"],
  },
  "activites-mobile-execution": {
    device: "phone",
    title: "Renseigner une activité sur téléphone",
    caption: "La checklist s'affiche en pleine largeur ; les preuves peuvent être prises en photo.",
    markers: ["Étape renseignée", "Joindre une pièce (photo, PDF…)"],
  },
  "activites-mobile-equipe": {
    device: "phone",
    title: "Prendre en charge une activité d'équipe",
    caption: "Un membre de l'équipe ouvre l'activité depuis la notification.",
    markers: ["Le premier qui touche ce bouton en devient le responsable"],
  },
  "activites-mobile-tableau-de-bord": {
    device: "phone",
    title: "Tableau de bord sur téléphone",
    caption: "Les filtres sont repliés pour laisser voir les chiffres.",
    markers: ["Ouvrir les filtres (le nombre de filtres actifs s'affiche)", "Exports PDF et Excel", "Chiffres clés de la période"],
  },
  // Versions téléphone des captures des autres chapitres (affichées via le
  // sélecteur « Sur ordinateur / Sur téléphone » de GuideFigure).
  "connexion-mobile": {
    device: "phone",
    title: "Page de connexion sur téléphone",
    caption: "Même formulaire, en pleine largeur.",
    markers: ["E-mail professionnel", "Mot de passe (l'œil permet de l'afficher)", "Mot de passe oublié", "Se connecter"],
  },
  "espace-personnel-mobile": {
    device: "phone",
    title: "Espace personnel sur téléphone",
    caption: "Le menu de gauche est replié derrière le bouton ☰.",
    markers: [
      "Menu : toutes les sections de l'application",
      "Raccourcis avec compteurs : demandes, messagerie, courrier, notifications",
      "Menu profil : paramètres, guide, déconnexion",
      "Briefing du jour et actions prioritaires",
    ],
  },
  "taches-mobile": {
    device: "phone",
    title: "Liste des tâches sur téléphone",
    caption: "Le tableau défile horizontalement pour voir toutes les colonnes.",
    markers: ["Filtres : projet, priorité, statut, période", "Changer de vue : Liste, Kanban, Gantt…", "Créer une tâche"],
  },
  "fiche-tache-mobile": {
    device: "phone",
    title: "Valider une tâche sur téléphone",
    caption: "Le bloc Validation de la fiche, vu par le premier approbateur.",
    markers: ["Bloc Validation : chaque étape du circuit", "Approuver", "Refuser (avec un commentaire)"],
  },
  "fiche-projet-mobile": {
    device: "phone",
    title: "Fiche projet sur téléphone",
    caption: "Les onglets défilent horizontalement.",
    markers: ["Statut du projet, modifiable directement", "Supprimer (vers la corbeille)", "Ouvrir le Project Studio", "Onglets du projet"],
  },
  "project-studio-mobile": {
    device: "phone",
    title: "Project Studio sur téléphone",
    caption: "Les sections sont regroupées par étape du cycle de projet.",
    markers: ["Une étape (ici Conception) et ses sections", "Exécution & pilotage : vues du projet (Kanban, Gantt…), exécution, EVM, KPI"],
  },
  "planning-personnel-mobile": {
    device: "phone",
    title: "Planning personnel sur téléphone",
    caption: "Le planning a son propre menu (☰), avec Ma journée, l'agenda et les bilans.",
    markers: ["Demander un créneau à un collègue", "Nouvelle activité", "Changer de vue : semaine, jour, mois…", "Bilan de ma journée"],
  },
  "demande-mobile": {
    device: "phone",
    title: "Demande sur téléphone",
    caption: "Une demande en attente, vue par un approbateur.",
    markers: ["Statut de la demande", "Circuit de validation et étape en cours"],
  },
  "pipeline-mobile": {
    device: "phone",
    title: "Pipeline commercial sur téléphone",
    caption: "Une colonne par étape ; faites défiler horizontalement pour voir les suivantes.",
    markers: ["Une étape du pipeline, avec son montant total", "Une opportunité et son montant", "Nouvelle opportunité"],
  },
  "tableaux-de-bord-mobile": {
    device: "phone",
    title: "Tableaux de bord sur téléphone",
    caption: "Les widgets s'empilent sur une colonne.",
    markers: ["Recherche (la loupe remplace la barre de recherche)", "Configurer ses widgets", "Un widget : les tâches en retard"],
  },
  "portail-mobile": {
    device: "phone",
    title: "Portail externe sur téléphone",
    caption: "Ce que voit un partenaire externe connecté depuis son téléphone.",
    markers: ["Menu du portail, adapté au profil du contact", "Uniquement les projets et opportunités qui le concernent", "Déconnexion"],
  },
};
