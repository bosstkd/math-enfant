// Modèle d'accès de l'API (décision assumée, testée par test/acces.test.js et documentée dans docs/04-api.md).
// - `ouvert` : aucune authentification ; seulement la santé du service, la création de compte et la connexion
//   (story #255).
// - `session` : cookie de session du compte parent exigé (401 sans session valide) : album, état de la session,
//   déconnexion, profils d'enfants du compte (story #256 : profil d'un autre compte → 403).
// - `session+cle-parent` : session ET en-tête X-Cle-Parent = clé du profil (secret aléatoire du navigateur, la
//   première clé reçue protège le profil, toute autre est refusée en 403) : progression et réglages.
// Toute nouvelle route doit être classée ici (le test échoue sinon).

export const OUVERT = 'ouvert';
export const SESSION = 'session';
export const SESSION_CLE_PARENT = 'session+cle-parent';

export const ACCES_ROUTES = Object.freeze({
  'GET /api/sante': OUVERT,
  'POST /api/compte': OUVERT,
  'POST /api/session': OUVERT,
  'GET /api/session': SESSION,
  'DELETE /api/session': SESSION,
  'GET /api/profils': SESSION,
  'POST /api/profils': SESSION,
  'PATCH /api/profils/:profilId': SESSION,
  'DELETE /api/profils/:profilId': SESSION,
  'GET /api/profils/:profilId/progression': SESSION_CLE_PARENT,
  'PUT /api/profils/:profilId/progression/:operation': SESSION_CLE_PARENT,
  'GET /api/profils/:profilId/reglages': SESSION_CLE_PARENT,
  'PUT /api/profils/:profilId/reglages': SESSION_CLE_PARENT,
  'GET /api/profils/:profilId/album': SESSION,
  'PUT /api/profils/:profilId/album/:autocollant': SESSION,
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
