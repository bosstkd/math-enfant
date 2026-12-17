import { profilDepuisCle } from '../../../partage/profil.js';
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

// Progression de l'enfant, par profil anonyme et par notion (les 4 opérations + « Dizaines et unités », `NOTIONS`).
// - Le profil est un identifiant aléatoire (UUID) gardé dans le navigateur : aucun nom, aucune donnée personnelle.
// - Les niveaux sont gardés localement (affichage immédiat, fonctionne sans réseau) et envoyés à l'API.
// - Un niveau ne descend jamais : on garde toujours le plus haut connu.

export const CLE_PROFIL = 'maths-en-jouant.profil';
export const CLE_NIVEAUX = 'maths-en-jouant.niveaux';
export const CLE_SERIES = 'maths-en-jouant.series'; // dernière série par opération : { niveau, bonnes, le }
export const CLE_TOTAUX = 'maths-en-jouant.totaux'; // cumul par opération : { bonnes, exercices } (mode parent)
// Envois pas encore reçus par le serveur : [{ id, operation, niveau, serie?: { niveau, bonnes, numero, le, cumul? } }]
// (ordre de jeu). Au-delà de ENVOIS_MAX, les plus anciens sont fusionnés (`compacterEnvois`), jamais perdus.
export const CLE_ENVOIS = 'maths-en-jouant.envois';
export { ENVOIS_MAX };
// Compteur des séries jouées (numéro croissant envoyé avec chaque série : anti-doublon exact côté serveur).
export const CLE_NUMERO_SERIE = 'maths-en-jouant.numero-serie';
// Clé du profil (64 caractères hexadécimaux), envoyée dans l'en-tête X-Cle-Parent de chaque requête de
// progression et de réglages : la première reçue par le serveur protège le profil.
export const CLE_CLE_PARENT = 'maths-en-jouant.cle-parent';

// Chemin relatif au préfixe de l'application (BASE_HREF), jamais d'URL absolue.
const BASE_API = `${import.meta.env.BASE_URL}api`;

const memoire = new Map(); // repli si le stockage du navigateur est indisponible
function stockage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
export function lire(cle) {
  try {
    const s = stockage();
    return s ? s.getItem(cle) : (memoire.get(cle) ?? null);
  } catch {
    return memoire.get(cle) ?? null;
  }
}
export function ecrire(cle, valeur) {
  memoire.set(cle, valeur);
  try {
    stockage()?.setItem(cle, valeur);
  } catch {
    // stockage plein ou interdit : la mémoire suffit pour la session
  }
}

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

// Identifiant du profil anonyme ; créé au premier appel puis réutilisé. Il est dérivé de la clé du profil
// (`profilDepuisCle`, partage/profil.js) : le serveur ne laisse réserver un profil libre qu'à la clé dont il est
// dérivé, un tiers qui connaîtrait l'UUID ne peut donc pas le prendre avant ce navigateur. Un ancien profil
// (UUID aléatoire, d'avant la dérivation) est gardé tel quel.
export function obtenirProfil() {
  const existant = lire(CLE_PROFIL);
  if (existant && FORMAT_UUID.test(existant)) return existant;
  const id = profilDepuisCle(obtenirCleParent());
  ecrire(CLE_PROFIL, id);
  return id;
}

// Le serveur a refusé la clé (403) pour le profil `ancien`. Ancien profil (UUID non dérivé de la clé, jamais
// réservé) → profil dérivé de la même clé. Profil déjà dérivé de la clé (clé réservée ailleurs, cas
// improbable) → nouvelle clé et profil dérivé d'elle. Rien n'a été lu ni écrit sur `ancien` ; ce qui est en
// attente partira vers le nouveau profil. Sans effet si le profil a déjà changé entre-temps.
export function renouvelerProfil(ancien) {
  const actuel = obtenirProfil();
  if (actuel !== ancien) return actuel;
  let id = profilDepuisCle(obtenirCleParent());
  if (id === ancien) id = profilDepuisCle(nouvelleCleParent());
  ecrire(CLE_PROFIL, id);
  return id;
}

const FORMAT_CLE = /^[0-9a-f]{64}$/;
function nouvelleCleParent() {
  const octets = new Uint8Array(32);
  globalThis.crypto.getRandomValues(octets);
  const cle = [...octets].map((o) => o.toString(16).padStart(2, '0')).join('');
  ecrire(CLE_CLE_PARENT, cle);
  return cle;
}
// Clé du profil ; créée au premier appel puis réutilisée.
export function obtenirCleParent() {
  const existante = lire(CLE_CLE_PARENT);
  if (existante && FORMAT_CLE.test(existante)) return existante;
  return nouvelleCleParent();
}

// Requête vers une ressource du profil (`progression…`, `reglages`) signée par la clé du profil.
// Refus 403 (profil réservé par une autre clé, ou ancien profil non réservable) → nouveau profil
// (`renouvelerProfil`). Rejette si hors ligne.
export async function requeteProfil(chemin, options = {}) {
  const profil = obtenirProfil();
  const rep = await fetch(`${BASE_API}/profils/${profil}/${chemin}`, {
    ...options,
    headers: { ...options.headers, 'X-Cle-Parent': obtenirCleParent() },
  });
  if (rep.status === 403) renouvelerProfil(profil);
  return rep;
}

function prochainNumeroSerie() {
  const dernier = Number(lire(CLE_NUMERO_SERIE));
  const numero = Number.isSafeInteger(dernier) && dernier > 0 ? dernier + 1 : 1;
  ecrire(CLE_NUMERO_SERIE, String(numero));
  return numero;
}

export function niveauxLocaux() {
  let brut = {};
  try {
    brut = JSON.parse(lire(CLE_NIVEAUX) ?? '{}') ?? {};
  } catch {
    brut = {};
  }
  return Object.fromEntries(NOTIONS.map((op) => [op.id, niveauValide(brut[op.id] ?? NIVEAU_MIN)]));
}

export function niveauLocal(operation) {
  return niveauxLocaux()[operation] ?? NIVEAU_MIN;
}

// Garde le plus haut des deux niveaux (jamais de rétrogradation). Renvoie le niveau retenu.
function retenirLocal(operation, niveau) {
  const niveaux = niveauxLocaux();
  const retenu = Math.max(niveaux[operation] ?? NIVEAU_MIN, niveauValide(niveau));
  ecrire(CLE_NIVEAUX, JSON.stringify({ ...niveaux, [operation]: retenu }));
  return retenu;
}

// Dernière série jouée pour chaque opération (null si jamais jouée).
export function seriesLocales() {
  let brut = {};
  try {
    brut = JSON.parse(lire(CLE_SERIES) ?? '{}') ?? {};
  } catch {
    brut = {};
  }
  return Object.fromEntries(NOTIONS.map((op) => [op.id, serieValide(brut[op.id])]));
}

function ecrireSerie(operation, serie) {
  ecrire(CLE_SERIES, JSON.stringify({ ...seriesLocales(), [operation]: serieValide(serie) }));
}

// Cumul des réponses par opération ({ bonnes: 0, exercices: 0 } si jamais jouée).
export function totauxLocaux() {
  let brut = {};
  try {
    brut = JSON.parse(lire(CLE_TOTAUX) ?? '{}') ?? {};
  } catch {
    brut = {};
  }
  return Object.fromEntries(NOTIONS.map((op) => [op.id, totauxValides(brut[op.id])]));
}

function ecrireTotaux(operation, totaux) {
  ecrire(CLE_TOTAUX, JSON.stringify({ ...totauxLocaux(), [operation]: totaux }));
}

// File des envois en attente (illisible → vide).
export function envoisEnAttente() {
  try {
    const brut = JSON.parse(lire(CLE_ENVOIS) ?? '[]');
    if (!Array.isArray(brut)) return [];
    return brut.filter(
      (e) => e && FORMAT_UUID.test(e.id) && NOTIONS.some((op) => op.id === e.operation) && (!e.serie || serieValide(e.serie)),
    );
  } catch {
    return [];
  }
}

const ecrireEnvois = (envois) => ecrire(CLE_ENVOIS, JSON.stringify(compacterEnvois(envois)));

// Cumul des séries en attente pour une opération (séries regroupées comprises).
function totauxEnAttente(operation) {
  return envoisEnAttente()
    .filter((e) => e.operation === operation)
    .reduce((t, e) => additionnerTotaux(t, totauxEnvoi(e)), { bonnes: 0, exercices: 0 });
}

export const progressionLocale = () => ({ niveaux: niveauxLocaux(), series: seriesLocales(), totaux: totauxLocaux() });

export const BASE_API_PROFILS = `${BASE_API}/profils`;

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

// Envoie les envois en attente, dans l'ordre. Chaque série porte un numéro croissant : le serveur ignore un
// renvoi déjà reçu (réponse perdue), elle n'est donc jamais comptée deux fois. Arrêt au premier échec transitoire
// (réseau, 5xx, 408 délai dépassé, 429 trop de requêtes, 401 compte parent pas encore connecté sur cet appareil)
// : l'envoi reste en file (renvoyé dès que le parent s'est connecté, story #255) ; 403 (profil d'un autre) :
// nouveau profil puis nouvel essai ; un autre refus 4xx (donnée invalide) retire l'envoi.
export const echecTransitoire = (statut) => statut >= 500 || statut === 401 || statut === 408 || statut === 429;
let envoiEnCours = null;
async function viderEnvois() {
  let refus = 0;
  for (;;) {
    const [envoi] = envoisEnAttente();
    if (!envoi) return;
    const corps = { niveau: envoi.niveau };
    if (envoi.serie) corps.serie = corpsSerie(envoi);
    let rep;
    try {
      rep = await requeteProfil(`progression/${envoi.operation}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(corps),
      });
    } catch {
      return; // hors ligne : on réessaiera
    }
    if (echecTransitoire(rep.status)) return;
    if (rep.status === 403) {
      refus += 1;
      if (refus > 1) return; // nouveau profil refusé lui aussi : on réessaiera plus tard
      continue; // nouveau profil créé : même envoi, nouvel essai
    }
    ecrireEnvois(envoisEnAttente().filter((e) => e.id !== envoi.id));
  }
}
export function envoyerEnAttente() {
  if (!envoiEnCours) {
    envoiEnCours = viderEnvois().finally(() => {
      envoiEnCours = null;
    });
  }
  return envoiEnCours;
}

// Récupère la progression enregistrée sur le serveur et la fusionne avec celle du navigateur
// (niveau : le plus haut ; dernière série : `fusionnerSerie`, sans comparer d'horloges ; cumul : celui du serveur
// + les séries en attente). Les comptes locaux sont lus avant d'écrire le cumul fusionné.
// En cas d'échec réseau, renvoie la progression locale.
// Synchronise puis renvoie `{ progression, horsConnexion }` : `horsConnexion` vrai si la sauvegarde du serveur
// n'a pas pu être lue (réseau absent ou échec transitoire) ; la progression locale est alors renvoyée telle quelle.
export async function chargerProgression() {
  try {
    await envoyerEnAttente();
    const rep = await requeteProfil('progression', { headers: { Accept: 'application/json' } });
    if (!rep.ok) return { progression: progressionLocale(), horsConnexion: echecTransitoire(rep.status) };
    const { niveaux = {}, series = {}, totaux = {} } = (await rep.json()) ?? {};
    const locaux = totauxLocaux();
    const seriesLoc = seriesLocales();
    for (const op of NOTIONS) {
      const enAttente = totauxEnAttente(op.id);
      if (series?.[op.id] != null) {
        const comptes = { totalLocal: locaux[op.id], totalServeur: totaux?.[op.id], enAttente };
        ecrireSerie(op.id, fusionnerSerie(seriesLoc[op.id], series[op.id], comptes));
      }
      if (totaux?.[op.id] != null) ecrireTotaux(op.id, fusionnerTotaux(locaux[op.id], totaux[op.id], enAttente));
      if (niveaux?.[op.id] != null) retenirLocal(op.id, niveaux[op.id]);
    }
  } catch {
    // hors ligne ou API indisponible : on continue avec la progression locale
    return { progression: progressionLocale(), horsConnexion: true };
  }
  return { progression: progressionLocale(), horsConnexion: false };
}

export async function synchroniserProgression() {
  return (await chargerProgression()).progression;
}

export async function synchroniserNiveaux() {
  return (await synchroniserProgression()).niveaux;
}

// Enregistre le niveau atteint et, si fourni, le bilan de la série jouée `{ niveau, bonnes }`
// (localement tout de suite, puis sur le serveur via la file d'envois : rien n'est perdu hors ligne).
export async function enregistrerNiveau(operation, niveau, serie) {
  const retenu = retenirLocal(operation, niveau);
  const envoi = { id: nouvelUuid(), operation, niveau: retenu };
  if (serie) {
    const le = new Date().toISOString(); // date de jeu, envoyée au serveur ; informative, jamais comparée
    ecrireSerie(operation, { ...serie, le });
    const t = totauxLocaux()[operation];
    ecrireTotaux(operation, { bonnes: t.bonnes + serie.bonnes, exercices: t.exercices + TAILLE_SERIE });
    envoi.serie = { niveau: serie.niveau, bonnes: serie.bonnes, numero: prochainNumeroSerie(), le };
  }
  ecrireEnvois([...envoisEnAttente(), envoi]);
  await envoyerEnAttente();
  return retenu;
}
