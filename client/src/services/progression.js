import { niveauxReussis } from '../../../partage/niveaux.js';
import { NOTIONS } from '../data/operations.js';
import {
  ENVOIS_MAX,
  NIVEAU_MIN,
  TAILLE_SERIE,
  additionnerTotaux,
  compacterEnvois,
  totauxEnvoi,
  fusionnerTotaux,
  niveauValide,
  fusionnerSerie,
  serieValide,
  totauxValides,
} from '../logique/progression.js';
import { compteDeLEnvoi, compteDuProfil, echecTransitoire, envoiPermis, suiteEnvoi } from './compteAppareil.js';
import { profilJoue } from './joueurs.js';
import { cleDuProfil, ecrire, lire } from './stockage.js';

// Progression de l'enfant, PAR PROFIL D'ENFANT (story #258) et par notion (les 4 opérations + « Dizaines et
// unités », `NOTIONS`).
// - Profil : celui de l'enfant actif (`profilJoue`, écran des avatars) dans l'espace enfant ; celui choisi par le
//   parent dans le tableau du mode parent (paramètre `profil` de chaque fonction). Aucun nom, aucune donnée
//   personnelle : un identifiant de profil du compte parent.
// - Chaque donnée locale est rangée sous `cleDuProfil(clé, profil)` ; sans profil (null), sous la clé de base :
//   données de l'appareil sans profil, jamais envoyées, rattachées au premier profil du compte à la connexion.
// - Les niveaux sont gardés localement (affichage immédiat, fonctionne sans réseau) et envoyés à l'API
//   (/api/profils/{profil}/…, session du compte parent exigée par le serveur).
// - Un niveau ne descend jamais : on garde toujours le plus haut connu.

export const CLE_NIVEAUX = 'maths-en-jouant.niveaux';
export const CLE_SERIES = 'maths-en-jouant.series'; // dernière série par opération : { niveau, bonnes, le }
export const CLE_TOTAUX = 'maths-en-jouant.totaux'; // cumul par opération : { bonnes, exercices } (mode parent)
// Envois pas encore reçus par le serveur : [{ id, profil, compte, operation, niveau, serie?: { niveau, bonnes, numero,
// le, cumul? } }] (ordre de jeu ; `profil`/`compte` = profil et compte parent qui ont produit la série, story #259). Au-delà de ENVOIS_MAX, les plus anciens sont fusionnés (`compacterEnvois`), jamais perdus.
export const CLE_ENVOIS = 'maths-en-jouant.envois';
export { ENVOIS_MAX };
// Compteur des séries jouées (numéro croissant envoyé avec chaque série : anti-doublon exact côté serveur).
export const CLE_NUMERO_SERIE = 'maths-en-jouant.numero-serie';
// Clés locales rangées par profil (rattachées ensemble par la migration de l'appareil).
export const CLES_PROGRESSION = Object.freeze([CLE_NIVEAUX, CLE_SERIES, CLE_TOTAUX, CLE_ENVOIS, CLE_NUMERO_SERIE]);

export { cleDuProfil, ecrire, lire, profilJoue };

// Chemin relatif au préfixe de l'application (BASE_HREF), jamais d'URL absolue.
const BASE_API = `${import.meta.env.BASE_URL}api`;
export const BASE_API_PROFILS = `${BASE_API}/profils`;

const FORMAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function nouvelUuid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const octets = new Uint8Array(16);
  globalThis.crypto.getRandomValues(octets);
  octets[6] = (octets[6] & 0x0f) | 0x40;
  octets[8] = (octets[8] & 0x3f) | 0x80;
  const h = [...octets].map((o) => o.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// Requête vers une ressource d'un profil d'enfant (`progression…`, `reglages`, `album…`). Le serveur exige la
// session du compte parent et refuse (403) un profil qui n'est pas à ce compte. Rejette si hors ligne.
export function requeteProfil(profil, chemin, options = {}) {
  return fetch(`${BASE_API_PROFILS}/${profil}/${chemin}`, options);
}

const lireJson = (cle, defaut) => {
  try {
    return JSON.parse(lire(cle) ?? 'null') ?? defaut;
  } catch {
    return defaut;
  }
};

function prochainNumeroSerie(profil) {
  const cle = cleDuProfil(CLE_NUMERO_SERIE, profil);
  const dernier = Number(lire(cle));
  const numero = Number.isSafeInteger(dernier) && dernier > 0 ? dernier + 1 : 1;
  ecrire(cle, String(numero));
  return numero;
}

export function niveauxLocaux(profil = profilJoue()) {
  const brut = lireJson(cleDuProfil(CLE_NIVEAUX, profil), {});
  return Object.fromEntries(NOTIONS.map((op) => [op.id, niveauValide(brut[op.id] ?? NIVEAU_MIN)]));
}

export function niveauLocal(operation, profil = profilJoue()) {
  return niveauxLocaux(profil)[operation] ?? NIVEAU_MIN;
}

// Garde le plus haut des deux niveaux (jamais de rétrogradation). Renvoie le niveau retenu.
function retenirLocal(profil, operation, niveau) {
  const niveaux = niveauxLocaux(profil);
  const retenu = Math.max(niveaux[operation] ?? NIVEAU_MIN, niveauValide(niveau));
  ecrire(cleDuProfil(CLE_NIVEAUX, profil), JSON.stringify({ ...niveaux, [operation]: retenu }));
  return retenu;
}

// Dernière série jouée pour chaque opération (null si jamais jouée).
export function seriesLocales(profil = profilJoue()) {
  const brut = lireJson(cleDuProfil(CLE_SERIES, profil), {});
  return Object.fromEntries(NOTIONS.map((op) => [op.id, serieValide(brut[op.id])]));
}

function ecrireSerie(profil, operation, serie) {
  ecrire(cleDuProfil(CLE_SERIES, profil), JSON.stringify({ ...seriesLocales(profil), [operation]: serieValide(serie) }));
}

// Cumul des réponses par opération ({ bonnes: 0, exercices: 0 } si jamais jouée).
export function totauxLocaux(profil = profilJoue()) {
  const brut = lireJson(cleDuProfil(CLE_TOTAUX, profil), {});
  return Object.fromEntries(NOTIONS.map((op) => [op.id, totauxValides(brut[op.id])]));
}

function ecrireTotaux(profil, operation, totaux) {
  ecrire(cleDuProfil(CLE_TOTAUX, profil), JSON.stringify({ ...totauxLocaux(profil), [operation]: totaux }));
}

// File des envois en attente du profil (illisible → vide).
export function envoisEnAttente(profil = profilJoue()) {
  const brut = lireJson(cleDuProfil(CLE_ENVOIS, profil), []);
  if (!Array.isArray(brut)) return [];
  return brut.filter(
    (e) => e && FORMAT_UUID.test(e.id) && NOTIONS.some((op) => op.id === e.operation) && (!e.serie || serieValide(e.serie)),
  );
}

const ecrireEnvois = (profil, envois) => ecrire(cleDuProfil(CLE_ENVOIS, profil), JSON.stringify(compacterEnvois(envois)));

// Cumul des séries en attente pour une opération (séries regroupées comprises).
function totauxEnAttente(profil, operation) {
  return envoisEnAttente(profil)
    .filter((e) => e.operation === operation)
    .reduce((t, e) => additionnerTotaux(t, totauxEnvoi(e)), { bonnes: 0, exercices: 0 });
}

export const progressionLocale = (profil = profilJoue()) => ({
  niveaux: niveauxLocaux(profil),
  series: seriesLocales(profil),
  totaux: totauxLocaux(profil),
});

// Corps envoyé pour une série : numéro (anti-doublon), date de jeu, cumul et niveaux réussis des séries regroupées.
function corpsSerie(envoi) {
  const { niveau, bonnes, numero, le, cumul } = envoi.serie;
  const reussis = niveauxReussis({ niveauxReussis: envoi.serie.niveauxReussis });
  const serie = { niveau, bonnes, id: envoi.id };
  if (Number.isSafeInteger(numero) && numero > 0) serie.numero = numero;
  if (typeof le === 'string' && !Number.isNaN(Date.parse(le))) serie.le = le;
  if (cumul && totauxValides(cumul).exercices > 0) serie.cumul = totauxValides(cumul);
  if (reussis.length) serie.niveauxReussis = reussis;
  return serie;
}

// Envoie les envois en attente du profil, dans l'ordre. Chaque série porte un numéro croissant : le serveur ignore
// un renvoi déjà reçu (réponse perdue), elle n'est donc jamais comptée deux fois. Story #259 : la file d'un profil
// n'est envoyée que sous le compte parent qui l'a produite (`envoiPermis`) ; sinon elle attend le retour de ce compte.
// Arrêt au premier échec transitoire (réseau, 5xx, 408, 429, 401 session absente ou expirée → « Reconnexion
// nécessaire ») : l'envoi reste en file (renvoyé dès que le parent s'est reconnecté) ; 403/404 sous le bon compte =
// profil supprimé → toute la file du profil est abandonnée ; un autre refus 4xx (donnée invalide) retire l'envoi.
// Sans profil (données de l'appareil) : rien n'est envoyé.
export { echecTransitoire };
const envoisEnCours = new Map(); // profil → promesse
async function viderEnvois(profil) {
  for (;;) {
    const [envoi] = envoisEnAttente(profil);
    if (!envoi) return;
    const compte = envoi.compte ?? compteDuProfil(profil);
    if (!envoiPermis(compte)) return; // autre compte connecté : la file attend le sien
    const corps = { niveau: envoi.niveau };
    if (envoi.serie) corps.serie = corpsSerie(envoi);
    let rep;
    try {
      rep = await requeteProfil(profil, `progression/${envoi.operation}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(corps),
      });
    } catch {
      return; // hors ligne : on réessaiera
    }
    const suite = await suiteEnvoi(rep.status, compte, profil);
    if (suite === 'garder') return;
    if (suite === 'abandonner') {
      ecrireEnvois(profil, []);
      return;
    }
    ecrireEnvois(profil, envoisEnAttente(profil).filter((e) => e.id !== envoi.id));
  }
}
export function envoyerEnAttente(profil = profilJoue()) {
  if (!profil) return Promise.resolve();
  if (!envoisEnCours.has(profil)) {
    envoisEnCours.set(
      profil,
      viderEnvois(profil).finally(() => envoisEnCours.delete(profil)),
    );
  }
  return envoisEnCours.get(profil);
}

// Récupère la progression du profil enregistrée sur le serveur et la fusionne avec celle du navigateur
// (niveau : le plus haut ; dernière série : `fusionnerSerie`, sans comparer d'horloges ; cumul : celui du serveur
// + les séries en attente). Les comptes locaux sont lus avant d'écrire le cumul fusionné.
// Renvoie `{ progression, horsConnexion }` : `horsConnexion` vrai si la sauvegarde du serveur n'a pas pu être lue
// (réseau absent, échec transitoire, ou aucun profil d'enfant actif) ; la progression locale est alors renvoyée.
export async function chargerProgression(profil = profilJoue()) {
  if (!profil) return { progression: progressionLocale(null), horsConnexion: true };
  try {
    await envoyerEnAttente(profil);
    const rep = await requeteProfil(profil, 'progression', { headers: { Accept: 'application/json' } });
    if (!rep.ok) return { progression: progressionLocale(profil), horsConnexion: echecTransitoire(rep.status) };
    const { niveaux = {}, series = {}, totaux = {} } = (await rep.json()) ?? {};
    const locaux = totauxLocaux(profil);
    const seriesLoc = seriesLocales(profil);
    for (const op of NOTIONS) {
      const enAttente = totauxEnAttente(profil, op.id);
      if (series?.[op.id] != null) {
        const comptes = { totalLocal: locaux[op.id], totalServeur: totaux?.[op.id], enAttente };
        ecrireSerie(profil, op.id, fusionnerSerie(seriesLoc[op.id], series[op.id], comptes));
      }
      if (totaux?.[op.id] != null) ecrireTotaux(profil, op.id, fusionnerTotaux(locaux[op.id], totaux[op.id], enAttente));
      if (niveaux?.[op.id] != null) retenirLocal(profil, op.id, niveaux[op.id]);
    }
  } catch {
    // hors ligne ou API indisponible : on continue avec la progression locale
    return { progression: progressionLocale(profil), horsConnexion: true };
  }
  return { progression: progressionLocale(profil), horsConnexion: false };
}

export async function synchroniserProgression(profil = profilJoue()) {
  return (await chargerProgression(profil)).progression;
}

export async function synchroniserNiveaux(profil = profilJoue()) {
  return (await synchroniserProgression(profil)).niveaux;
}

// Enregistre le niveau atteint et, si fourni, le bilan de la série jouée `{ niveau, bonnes }` pour le profil actif
// (localement tout de suite, puis sur le serveur via la file d'envois : rien n'est perdu hors ligne).
export async function enregistrerNiveau(operation, niveau, serie, profil = profilJoue()) {
  const retenu = retenirLocal(profil, operation, niveau);
  const envoi = { id: nouvelUuid(), profil, compte: profil ? compteDeLEnvoi(profil) : null, operation, niveau: retenu };
  if (serie) {
    const le = new Date().toISOString(); // date de jeu, envoyée au serveur ; informative, jamais comparée
    ecrireSerie(profil, operation, { ...serie, le });
    const t = totauxLocaux(profil)[operation];
    ecrireTotaux(profil, operation, { bonnes: t.bonnes + serie.bonnes, exercices: t.exercices + TAILLE_SERIE });
    envoi.serie = { niveau: serie.niveau, bonnes: serie.bonnes, numero: prochainNumeroSerie(profil), le };
  }
  ecrireEnvois(profil, [...envoisEnAttente(profil), envoi]);
  await envoyerEnAttente(profil);
  return retenu;
}
