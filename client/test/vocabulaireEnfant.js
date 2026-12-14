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
  'a', 'à', 'accueil', 'achète', 'acquis', 'acquise', 'addition', 'ajoute', 'ajouter', 'album', 'arbre', 'arc',
  'argent', 'articles', 'as', 'astuce', 'autocollant', 'autocollants', 'avec', 'b', 'ballon', 'barre', 'barres',
  'bien', 'bienvenue', 'biscuit', 'bonbon', 'bonne', 'boucle', 'boutique', 'bravo', 'briques', 'c', 'ça', 'cadenas',
  'cahier', 'calcul', 'ce', 'ceux', 'chacun', 'champion', 'chaque', 'chat', 'chercher', 'chien', 'chiffre', 'choisir',
  'choisis', 'ciel', 'ciseaux', 'coccinelle', 'coche', 'combien', 'compose', 'composer', 'compte', 'compter',
  'construis', 'continue', 'continuer', 'contre', 'correction', 'coucou', 'couleur', 'courage', 'couronne', 'crayon',
  'cube', 'cubes', 'd', 'dans', 'dauphin', 'de', 'débloqué', 'decomposer', 'décomposer', 'decouvrir', 'découvrir',
  'des', 'devient', 'dinosaure', 'division', 'dix', 'dizaine', 'dizaines', 'donnes', 'du', 'échange', 'égales', 'en',
  'encore', 'encourage', 'enfant', 'enfants', 'enleve', 'enlève', 'enlever', 'ensemble', 'entre', 'es', 'essayé',
  'est', 'et', 'etoile', 'étoile', 'excellent', 'exercice', 'fais', 'fait', 'fleche', 'fleur', 'fois', 'font', 'foot',
  'fraise', 'fusée', 'gagné', 'gateau', 'gâteau', 'génial', 'grand', 'groupe', 'guitare', 'haut', 'hibou', 'idée',
  'il', 'illustration', 'inconnu', 'inconnue', 'indice', 'indisponible', 'jeu', 'joie', 'join', 'jouant', 'joué',
  'jouer', 'jus', 'juste', 'l', 'la', 'lapin', 'le', 'les', 'licorne', 'lire', 'lis', 'livre', 'lune', 'maison',
  'mascotte', 'maths', 'mes', 'mini', 'mode', 'modes', 'mon', 'monnaie', 'monte', 'multiplication', 'neutre',
  'niveau', 'nombre', 'nombres', 'nouveau', 'objet', 'obtenu', 'on', 'operation', 'opération', 'ou', 'panda',
  'panier', 'papillon', 'parents', 'part', 'partage', 'partager', 'partagés', 'parti', 'parts', 'peluche', 'petite',
  'piece', 'pièce', 'pilou', 'planète', 'plateau', 'poisson', 'pomme', 'porte', 'posées', 'poser', 'posés', 'pour',
  'pousse', 'premier', 'présentation', 'presente', 'presque', 'progrès', 'progresses', 'puis', 'quel', 'qui',
  'reçoit', 'réessayer', 'regard', 'regarde', 'regardons', 'regroupe', 'rejoue', 'rejouer', 'renard', 'rends',
  'réponse', 'réponses', 'reprendre', 'réserve', 'reste', 'restent', 'retenue', 'retirer', 'retour', 'revoir',
  'robot', 'second', 'série', 'silhouette', 'soleil', 'solution', 'sommet', 'soustraction', 'suivant', 'super', 'sur',
  'termes', 'terminée', 'tes', 'ton', 'tortue', 'total', 'tous', 'tout', 'trophee', 'trottinette', 'trouve', 'trouvé',
  'trouver', 'tu', 'un', 'une', 'unite', 'unité', 'unites', 'unités', 'valider', 'vaut', 'voici', 'voyons', 'x',
  'youpi', 'yoyo',
];
