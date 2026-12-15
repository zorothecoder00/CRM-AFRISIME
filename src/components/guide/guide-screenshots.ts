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
      "Filtres : période, département, collaborateur, superviseur, catégorie, priorité, statut, programmation",
      "Exports PDF et Excel des données filtrées",
      "Chiffres clés de la période",
      "Indicateurs, avec le détail de leur calcul",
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
};
