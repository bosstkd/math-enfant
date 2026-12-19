// Modèle d'accès de l'API (décision assumée, testée par test/acces.test.js et documentée dans docs/04-api.md).
// - `ouvert` : aucune authentification ; seulement la santé du service, la création de compte, la connexion
//   (story #255) et le mot de passe oublié (story #282 : demande de lien, nouveau mot de passe avec le lien).
// - `session` : cookie de session du compte parent exigé (401 sans session valide) : état de la session,
//   déconnexion, profils d'enfants du compte (story #256 : profil d'un autre compte → 403, inconnu → 404).
// - `session+profil` : session ET profil d'enfant appartenant au compte connecté (story #258, middleware
//   `profilDuCompteConnecte` d'app.js : profil d'un autre compte ou inconnu → 403) : progression, réglages, album,
//   rattachement des anciens progrès d'un appareil (story #298).
// Toute nouvelle route doit être classée ici (le test échoue sinon).

export const OUVERT = 'ouvert';
export const SESSION = 'session';
export const SESSION_PROFIL = 'session+profil';

export const ACCES_ROUTES = Object.freeze({
  'GET /api/sante': OUVERT,
  'POST /api/compte': OUVERT,
  'POST /api/session': OUVERT,
  'POST /api/compte/reinitialisation': OUVERT,
  'POST /api/compte/mot-de-passe': OUVERT,
  'GET /api/session': SESSION,
  'DELETE /api/session': SESSION,
  'GET /api/profils': SESSION,
  'POST /api/profils': SESSION,
  'PATCH /api/profils/:profilId': SESSION,
  'DELETE /api/profils/:profilId': SESSION,
  'GET /api/profils/:profilId/progression': SESSION_PROFIL,
  'PUT /api/profils/:profilId/progression/:operation': SESSION_PROFIL,
  'GET /api/profils/:profilId/reglages': SESSION_PROFIL,
  'PUT /api/profils/:profilId/reglages': SESSION_PROFIL,
  'GET /api/profils/:profilId/album': SESSION_PROFIL,
  'PUT /api/profils/:profilId/album/:autocollant': SESSION_PROFIL,
  'POST /api/profils/:profilId/rattachement': SESSION_PROFIL,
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
