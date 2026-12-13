// Modèle d'accès de l'API (décision assumée, testée par test/acces.test.js et documentée dans docs/04-api.md).
// - `ouvert` : aucune authentification ; quiconque connaît l'UUID du profil peut lire ou ajouter des autocollants
//   (album). Acceptable : aucune donnée personnelle ni score, UUID v4 aléatoire jamais affiché ni partagé.
// - `cle-parent` : en-tête X-Cle-Parent exigé = clé du profil (secret aléatoire du navigateur, envoyé dès sa
//   première requête : la première clé reçue protège le profil, toute autre est refusée en 403).
//   Progression (lecture et envoi de séries) et réglages (lecture et modification).
// Toute nouvelle route doit être classée ici (le test échoue sinon).

export const OUVERT = 'ouvert';
export const CLE_PARENT = 'cle-parent';

export const ACCES_ROUTES = Object.freeze({
  'GET /api/sante': OUVERT,
  'GET /api/profils/:profilId/progression': CLE_PARENT,
  'PUT /api/profils/:profilId/progression/:operation': CLE_PARENT,
  'GET /api/profils/:profilId/reglages': CLE_PARENT,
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
