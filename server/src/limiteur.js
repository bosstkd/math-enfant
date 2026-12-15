// Limite de requêtes (protection contre les abus).
// Fenêtre fixe par clé (adresse IP, profil…) : au-delà de `max` requêtes dans la fenêtre, refus (429) jusqu'à la
// fin de celle-ci. Le client traite 429 comme un échec transitoire : l'envoi reste en file et repart plus tard
// (renvoi périodique), rien n'est perdu.
// - `creerLimiteurPartage` (utilisé par l'API) : compteurs tenus par le dépôt (`compterRequete`, collection MongoDB
//   `limites`), donc communs à toutes les instances de l'API et conservés à leur redémarrage. Fenêtres alignées
//   sur l'horloge (début = multiple de `fenetreMs`) : toutes les instances comptent dans la même fenêtre.
// - `creerLimiteur` : compteurs en mémoire, mémoire bornée (au plus `clesMax` clés, les plus anciennes fenêtres
//   oubliées d'abord) ; secours du limiteur partagé tant que la base n'est pas connectée ou si elle échoue.
//   Pendant ce secours, chaque instance compte de son côté : sa limite est divisée par le nombre d'instances de
//   l'API (`INSTANCES_API`, défaut 1) pour que le total de toutes les instances ne dépasse pas la limite commune
//   (jamais de refus faute de base, mais plus de limite multipliée pendant la coupure).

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
export const INSTANCES_MAX = 1000;

/** Nombre d'instances de l'API (variable INSTANCES_API) : entier de 1 à INSTANCES_MAX, sinon 1. */
export function instancesApi(valeur) {
  const n = Number(valeur);
  return Number.isInteger(n) && n >= 1 && n <= INSTANCES_MAX ? n : 1;
}

/** Limite d'une instance en secours (comptage local) : part de la limite commune, au moins 1. */
export const maxSecours = (max, instances = 1) => Math.max(1, Math.floor(max / instancesApi(instances)));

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

/** Début de la fenêtre (alignée) contenant l'instant `maintenant`. */
export const debutFenetre = (maintenant, fenetreMs) => Math.floor(maintenant / fenetreMs) * fenetreMs;

/** Clé du compteur partagé : nom de la limite, clé (IP, profil) et début de fenêtre (une fenêtre = un compteur). */
export const cleCompteur = (nom, cle, debut) => `${nom}|${cle}|${debut}`;

// Limiteur partagé : `obtenirCompteur()` renvoie le dépôt (méthode `compterRequete(cle, fin)` → nombre de requêtes
// comptées dans la fenêtre, celle-ci comprise ; le compteur expire après `fin`) ou null (base pas encore connectée).
// Sans dépôt ou en cas d'échec de la base : limiteur en mémoire de secours (jamais de refus faute de base).
export function creerLimiteurPartage({ nom, max, fenetreMs, horloge = Date.now, obtenirCompteur = () => null, secours, journal = console, instances = 1 }) {
  const local = secours ?? creerLimiteur({ max: maxSecours(max, instances), fenetreMs, horloge });
  let signale = false;
  return {
    async accepter(cle) {
      const compteur = obtenirCompteur();
      if (!compteur?.compterRequete) return local.accepter(cle);
      const maintenant = horloge();
      const debut = debutFenetre(maintenant, fenetreMs);
      let nombre;
      try {
        nombre = await compteur.compterRequete(cleCompteur(nom, cle, debut), debut + fenetreMs);
        signale = false;
      } catch (err) {
        if (!signale) journal.warn?.(`Limites de requêtes : base indisponible, compteurs en mémoire (${err?.message ?? err})`);
        signale = true;
        return local.accepter(cle);
      }
      if (nombre > max) return { accepte: false, attente: Math.max(1, Math.ceil((debut + fenetreMs - maintenant) / 1000)) };
      return { accepte: true };
    },
  };
}
