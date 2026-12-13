// Vocabulaire relu de l'espace enfant (liste fermée) : chaque mot des textes de l'espace enfant
// doit figurer ici. Un mot nouveau fait échouer test/textesEnfant.test.js tant qu'il n'a pas été relu :
//  - mot bienveillant ou neutre → l'ajouter ci-dessous (ordre alphabétique) ;
//  - mot décourageant → le retirer du texte et ajouter sa famille à FAMILLES_NEGATIVES (motsNegatifs.js).
// Ainsi, même un mot décourageant absent de FAMILLES_NEGATIVES ne peut pas passer sans relecture.
// Contient aussi des identifiants techniques présents dans les chaînes (classes CSS, attributs SVG…).
export const MOTS_RELUS = [
  'a', 'à', 'accueil', 'achète', 'acquis', 'acquise', 'action', 'actions', 'addition', 'aile', 'ajoute', 'ajouter',
  'album', 'aleatoire', 'app', 'apparait', 'application', 'arbre', 'arc', 'argent', 'article', 'articles', 'as',
  'assemblage', 'astuce', 'autocollant', 'autocollants', 'avec', 'b', 'ballon', 'bandeau', 'barre', 'barres', 'bien',
  'bienvenue', 'biscuit', 'bold', 'bonbon', 'bonne', 'boolean', 'boucle', 'boutique', 'bouton', 'bravo', 'briques',
  'bulle', 'button', 'c', 'ça', 'cache', 'cadenas', 'cahier', 'calcul', 'carte', 'case', 'ce', 'central', 'ceux',
  'chacun', 'champion', 'chaque', 'chat', 'chercher', 'chien', 'chiffre', 'choisir', 'choisirmessage', 'choisis',
  'cible', 'ciel', 'ciseaux', 'classname', 'coccinelle', 'coche', 'combien', 'compose', 'composer', 'compte',
  'compter', 'compteur', 'const', 'construis', 'content', 'continue', 'continuer', 'contre', 'corps', 'correcte',
  'correction', 'coucou', 'couleur', 'courage', 'couronne', 'crayon', 'cube', 'cubes', 'd', 'dans', 'dauphin', 'de',
  'débloqué', 'decomposer', 'décomposer', 'decor', 'decouvrir', 'découvrir', 'des', 'dessin', 'destinataires',
  'devient', 'dinosaure', 'division', 'dix', 'dizaine', 'dizaines', 'donnes', 'droite', 'du', 'e', 'echange',
  'échange', 'echangee', 'égales', 'en', 'encore', 'encourage', 'enfant', 'enfants', 'enleve', 'enlève', 'enlever',
  'enonce', 'ensemble', 'entre', 'envois', 'es', 'espace', 'essayé', 'est', 'et', 'etape', 'etoile', 'étoile',
  'etoiles', 'excellent', 'exercice', 'explication', 'expliquer', 'f', 'fais', 'fait', 'false', 'feedback', 'fleche',
  'fleur', 'fois', 'font', 'foot', 'fraise', 'function', 'fusée', 'gagne', 'gagné', 'gain', 'gateau', 'gâteau',
  'gauche', 'génial', 'grand', 'grille', 'group', 'groupe', 'guitare', 'haut', 'hibou', 'hidden', 'i', 'icone', 'id',
  'idée', 'if', 'il', 'illustration', 'img', 'inconnu', 'inconnue', 'index', 'indice', 'indisponible', 'isfinite',
  'isinteger', 'jeu', 'joie', 'join', 'jouant', 'joué', 'jouer', 'jouet', 'js', 'json', 'jus', 'juste', 'k', 'l',
  'la', 'lapin', 'le', 'les', 'libelle', 'licorne', 'ligne', 'lire', 'lis', 'livre', 'logique', 'lune', 'm', 'maison',
  'mascotte', 'maths', 'mes', 'middle', 'min', 'mini', 'mode', 'modes', 'mon', 'monnaie', 'monte', 'morceau',
  'multiplication', 'n', 'neutre', 'niveau', 'nom', 'nombre', 'nombres', 'none', 'notion', 'nouveau', 'nouvelle',
  'null', 'number', 'object', 'objet', 'obtenu', 'on', 'online', 'operation', 'opération', 'operations', 'ou', 'page',
  'panda', 'panier', 'papillon', 'paquet', 'parent', 'parents', 'part', 'partage', 'partager', 'partagés', 'parti',
  'parts', 'paye', 'peluche', 'petite', 'phrase', 'piece', 'pièce', 'pilou', 'planète', 'plateau', 'point', 'poisson',
  'pomme', 'porte', 'posées', 'poser', 'posés', 'pour', 'pousse', 'premier', 'presentation', 'présentation',
  'presentations', 'presente', 'presque', 'prix', 'progres', 'progrès', 'progresses', 'progression', 'props', 'puis',
  'put', 'q', 'quel', 'question', 'qui', 'reçoit', 'recu', 'réessayer', 'regard', 'regarde', 'regardons', 'regroupe',
  'regroupement', 'rejoue', 'rejouer', 'renard', 'rends', 'reponse', 'réponse', 'reponses', 'réponses', 'reprendre',
  'reserve', 'réserve', 'reste', 'restent', 'resultat', 'retenue', 'retirer', 'retour', 'return', 'revoir', 'robot',
  'root', 'rotate', 'round', 'scene', 'second', 'secondaire', 'serie', 'série', 'setsolutionvue', 'signe',
  'silhouette', 'soleil', 'solution', 'solutionvue', 'sommet', 'soustraction', 'store', 'string', 'suivant', 'super',
  'sur', 'tableau', 'taille', 'tas', 'termes', 'terminée', 'tes', 'titre', 'ton', 'tortue', 'total', 'tous', 'tout',
  'trophee', 'trottinette', 'trouve', 'trouvé', 'trouver', 'true', 'tu', 'type', 'un', 'une', 'unite', 'unité',
  'unites', 'unités', 'usestate', 'v', 'valeur', 'valider', 'vaut', 'visage', 'visibilitychange', 'visuellement',
  'vitrine', 'voici', 'voyons', 'x', 'youpi', 'yoyo', 'z', 'zone',
];
