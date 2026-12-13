// Référentiel commun au client (client/src/data/) et au serveur (server/src/) : source unique des identifiants.
// Aucune dépendance, JavaScript pur (ES module) : importé tel quel par Vite, Vitest et Node.
// Images Docker : construites depuis la racine du dépôt, ce dossier y est copié (voir client/ et server/Dockerfile).

// Les quatre opérations (réglages parent, URL /operation/:id), dans l'ordre canonique.
export const IDS_OPERATIONS = Object.freeze(['addition', 'soustraction', 'multiplication', 'division']);

// Jeu « Dizaines et unités » : notion de progression à part entière, mais pas une opération (aucun réglage propre).
export const ID_DIZAINES = 'dizaines';

// Notions suivies dans la progression (clés de niveaux / séries / totaux) : les opérations puis les dizaines.
export const IDS_NOTIONS = Object.freeze([...IDS_OPERATIONS, ID_DIZAINES]);

// Les 24 autocollants de l'album (identifiants stables : stockage local, API, base).
export const IDS_AUTOCOLLANTS = Object.freeze([
  'soleil', 'arc-en-ciel', 'etoile', 'lune', 'fusee', 'planete', 'chat', 'chien', 'lapin', 'panda', 'renard', 'tortue',
  'papillon', 'coccinelle', 'poisson', 'dauphin', 'licorne', 'dinosaure', 'fleur', 'arbre', 'fraise', 'gateau', 'ballon',
  'couronne',
]);
