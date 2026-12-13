// Limite de requêtes (protection contre les abus), en mémoire, sans dépendance.
// Fenêtre fixe par clé (adresse IP, profil…) : au-delà de `max` requêtes dans la fenêtre, refus (429) jusqu'à la
// fin de celle-ci. Le client traite 429 comme un échec transitoire : l'envoi reste en file et repart plus tard
// (renvoi périodique), rien n'est perdu. Mémoire bornée : au plus `clesMax` clés suivies (les plus anciennes
// fenêtres sont oubliées d'abord).

// Limites par défaut. Un enfant joue une série (5 calculs) en bien plus de 20 s : un usage normal en reste loin.
export const LIMITES = Object.freeze({
  // toutes les routes /api/profils/… , par adresse IP (une classe derrière la même adresse reste en dessous)
  ip: Object.freeze({ max: 600, fenetreMs: 60_000 }),
  // toutes les routes d'un même profil (lectures comprises)
  profil: Object.freeze({ max: 120, fenetreMs: 60_000 }),
  // séries envoyées (PUT progression) par profil
  progression: Object.freeze({ max: 60, fenetreMs: 10 * 60_000 }),
  // autocollants ajoutés (PUT album, route ouverte) par profil
  album: Object.freeze({ max: 30, fenetreMs: 10 * 60_000 }),
});

export const CLES_MAX = 10_000;

export function creerLimiteur({ max, fenetreMs, horloge = Date.now, clesMax = CLES_MAX }) {
  const fenetres = new Map(); // clé → { debut, nombre } (ordre d'insertion = ordre d'ouverture des fenêtres)

  function faireDeLaPlace(maintenant) {
    for (const [cle, f] of fenetres) if (maintenant - f.debut >= fenetreMs) fenetres.delete(cle);
    while (fenetres.size >= clesMax) fenetres.delete(fenetres.keys().next().value);
  }

  return {
    /** `{ accepte: true }` ou `{ accepte: false, attente }` (secondes avant la prochaine fenêtre). */
    accepter(cle) {
      const maintenant = horloge();
      let f = fenetres.get(cle);
      if (!f || maintenant - f.debut >= fenetreMs) {
        fenetres.delete(cle);
        if (fenetres.size >= clesMax) faireDeLaPlace(maintenant);
        f = { debut: maintenant, nombre: 0 };
        fenetres.set(cle, f);
      }
      if (f.nombre >= max) return { accepte: false, attente: Math.max(1, Math.ceil((f.debut + fenetreMs - maintenant) / 1000)) };
      f.nombre += 1;
      return { accepte: true };
    },
    get taille() {
      return fenetres.size;
    },
  };
}
