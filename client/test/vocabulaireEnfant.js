// Vocabulaire relu de l'espace enfant (liste fermée) : chaque mot des textes de l'espace enfant
// doit figurer ici. Un mot nouveau fait échouer test/textesEnfant.test.js tant qu'il n'a pas été relu :
//  - mot bienveillant ou neutre → l'ajouter ci-dessous (ordre alphabétique `localeCompare('fr')`) ;
//  - mot décourageant → le retirer du texte et ajouter sa famille à FAMILLES_NEGATIVES (motsNegatifs.js).
// Ainsi, même un mot décourageant absent de FAMILLES_NEGATIVES ne peut pas passer sans relecture.
// Seuls les textes susceptibles d'être affichés sont relus : les chaînes techniques (classes, rôles, attributs de
// test, tracés SVG, identifiants camelCase/snake_case, chemins, comparaisons) sont écartées par `estTechnique`.
// Un mot qui n'apparaît plus dans aucun texte doit être retiré (testé) : la liste reste exactement le vocabulaire
// affiché. Le message d'échec du test donne la liste à jour à recopier après relecture.
export const MOTS_RELUS = [
  'a', 'à', 'accueil', 'achat', 'achète', 'acquis', 'acquise', 'actif', 'addition', 'ait', 'ajoute', 'ajouter',
  'album', 'ananas', 'arbre', 'arc', 'argent', 'arrière', 'arrive', 'articles', 'as', 'astuce', 'au', 'autant',
  'autocollant', 'autocollants', 'autre', 'avant', 'avatar', 'avec', 'avoir', 'b', 'baguette', 'balance', 'ballon',
  'banane', 'barre', 'barres', 'bien', 'bienvenue', 'bille', 'billet', 'biscuit', 'biscuits', 'bonbon', 'bonne',
  'boucle', 'boulangerie', 'bout', 'boutique', 'boutons', 'bravo', 'brioche', 'briques', 'c', 'ça', 'cadenas',
  'cahier', 'caisse', 'calcul', 'carotte', 'ce', 'ceux', 'chacun', 'champion', 'changer', 'chaque', 'chat', 'château',
  'chercher', 'chien', 'chiffre', 'choisie', 'choisir', 'choisis', 'ciel', 'ciseaux', 'citrouille', 'clic', 'client',
  'coccinelle', 'coche', 'combien', 'compose', 'composer', 'compte', 'compter', 'connexion', 'construis', 'contente',
  'contenu', 'continue', 'continuer', 'contre', 'cookie', 'correction', 'coucou', 'couleur', 'coupe', 'coupé',
  'courage', 'couronne', 'coûte', 'crayon', 'croissant', 'cube', 'cubes', 'curieuse', 'd', 'dans', 'dauphin', 'de',
  'débloqué', 'decomposer', 'décomposer', 'decouvrir', 'découvrir', 'des', 'devient', 'dinosaure', 'disponible',
  'division', 'dix', 'dizaine', 'dizaines', 'doit', 'doivent', 'donne', 'donner', 'donnes', 'droite', 'du', 'échange',
  'ecran', 'égales', 'elle', 'en', 'encore', 'encourage', 'encourageante', 'enfant', 'enfants', 'enleve', 'enlève',
  'enlever', 'ensemble', 'entre', 'equilibre', 'équilibre', 'es', 'essayé', 'est', 'et', 'etal', 'étal', 'étals',
  'etoile', 'étoile', 'être', 'excellent', 'exercice', 'fais', 'fait', 'fanfare', 'fleche', 'fleur', 'fois', 'fond',
  'font', 'foot', 'forêt', 'fraise', 'fraises', 'fruits', 'fusée', 'gagné', 'garder', 'gateau', 'gâteau', 'gauche',
  'génial', 'grand', 'grenouille', 'gros', 'groupe', 'guitare', 'haut', 'hibou', 'idée', 'il', 'île', 'illustration',
  'inconnu', 'inconnue', 'indice', 'indisponible', 'installee', 'instant', 'introuvable', 'ios', 'jeu', 'jeux',
  'join', 'jouant', 'joue', 'joué', 'jouer', 'jouets', 'joueur', 'joueurs', 'jus', 'jusqu', 'juste', 'l', 'la', 'là',
  'lapin', 'le', 'légumes', 'les', 'licorne', 'ligne', 'lire', 'lis', 'livre', 'lui', 'lune', 'maison', 'marche',
  'marché', 'mascotte', 'maths', 'mes', 'mets', 'mettre', 'mini', 'mode', 'modes', 'moins', 'mon', 'monde', 'monnaie',
  'mont', 'monte', 'multiplication', 'navigateur', 'neutre', 'niveau', 'nombre', 'nombres', 'nouveau', 'objet',
  'objets', 'obtenu', 'on', 'operation', 'opération', 'ou', 'où', 'paie', 'pain', 'panda', 'panier', 'papillon',
  'par', 'pareils', 'parents', 'pars', 'part', 'partage', 'partager', 'partagés', 'parti', 'parts', 'pas', 'pasteque',
  'pastèque', 'payé', 'peluche', 'personnage', 'petit', 'petite', 'piece', 'pièce', 'pilou', 'planète', 'plateau',
  'plus', 'poire', 'poisson', 'pomme', 'pommes', 'porte', 'posées', 'poser', 'posés', 'pour', 'pousse', 'premier',
  'présentation', 'presque', 'prix', 'progrès', 'progresses', 'puis', 'que', 'quel', 'qui', 'reçoit', 'réessayer',
  'regard', 'regarde', 'regardons', 'regroupe', 'rejoue', 'rejouer', 'remplis', 'renard', 'rendre', 'rends', 'rendue',
  'réponse', 'réponses', 'reprendre', 'réserve', 'reste', 'restent', 'retenue', 'retire', 'retirer', 'retour',
  'revoir', 'robot', 'sachet', 'sachets', 'salade', 'saut', 'saute', 'sauter', 'second', 'série', 'silhouette',
  'soit', 'soleil', 'solution', 'sommet', 'son', 'sont', 'soustraction', 'suivant', 'super', 'sur', 'tarte', 'termes',
  'terminée', 'tes', 'tiens', 'ton', 'tortue', 'total', 'touche', 'toujours', 'toupie', 'tour', 'tous', 'tout',
  'trophee', 'trottinette', 'trouve', 'trouvé', 'trouver', 'tu', 'un', 'une', 'unite', 'unité', 'unites', 'unités',
  'valider', 'vaut', 'vérifier', 'vers', 'voici', 'voiture', 'vont', 'voyons', 'x', 'y', 'youpi', 'yoyo',
];
