// Modèle d'accès de l'API (décision assumée, testée par test/acces.test.js et documentée dans docs/04-api.md).
// - `ouvert` : aucune authentification ; quiconque connaît l'UUID du profil peut lire ou ajouter des données de jeu
//   (progression, album). Acceptable : ces données ne contiennent aucune donnée personnelle (profil anonyme, aucun
//   nom, aucun score dans l'album), et l'UUID v4 aléatoire n'est jamais affiché ni partagé.
// - `cle-parent` : en-tête X-Cle-Parent exigé (modification des réglages de l'espace parent).
// Toute nouvelle route doit être classée ici (le test échoue sinon).

export const OUVERT = 'ouvert';
export const CLE_PARENT = 'cle-parent';

export const ACCES_ROUTES = Object.freeze({
  'GET /api/sante': OUVERT,
  'GET /api/profils/:profilId/progression': OUVERT,
  'PUT /api/profils/:profilId/progression/:operation': OUVERT,
  'GET /api/profils/:profilId/reglages': OUVERT,
  'PUT /api/profils/:profilId/reglages': CLE_PARENT,
  'GET /api/profils/:profilId/album': OUVERT,
  'PUT /api/profils/:profilId/album/:autocollant': OUVERT,
});

/** Routes réellement déclarées par une application Express 5 (« MÉTHODE /chemin »). */
export function routesDeclarees(app) {
  return app.router.stack
    .filter((couche) => couche.route)
    .flatMap((couche) =>
      Object.keys(couche.route.methods)
        .filter((m) => m !== '_all')
        .map((m) => `${m.toUpperCase()} ${couche.route.path}`),
    );
}
