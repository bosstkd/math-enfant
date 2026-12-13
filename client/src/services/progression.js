import { OPERATIONS } from '../data/operations.js';
import {
  NIVEAU_MIN,
  TAILLE_SERIE,
  niveauValide,
  serieLaPlusRecente,
  serieValide,
  totauxLesPlusAvances,
  totauxValides,
} from '../logique/progression.js';

// Progression de l'enfant, par profil anonyme et par opération.
// - Le profil est un identifiant aléatoire (UUID) gardé dans le navigateur : aucun nom, aucune donnée personnelle.
// - Les niveaux sont gardés localement (affichage immédiat, fonctionne sans réseau) et envoyés à l'API.
// - Un niveau ne descend jamais : on garde toujours le plus haut connu.

export const CLE_PROFIL = 'maths-en-jouant.profil';
export const CLE_NIVEAUX = 'maths-en-jouant.niveaux';
export const CLE_SERIES = 'maths-en-jouant.series'; // dernière série par opération : { niveau, bonnes, le }
export const CLE_TOTAUX = 'maths-en-jouant.totaux'; // cumul par opération : { bonnes, exercices } (mode parent)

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

function nouvelUuid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const octets = new Uint8Array(16);
  globalThis.crypto.getRandomValues(octets);
  octets[6] = (octets[6] & 0x0f) | 0x40;
  octets[8] = (octets[8] & 0x3f) | 0x80;
  const h = [...octets].map((o) => o.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// Identifiant du profil anonyme ; créé au premier appel puis réutilisé.
export function obtenirProfil() {
  const existant = lire(CLE_PROFIL);
  if (existant && FORMAT_UUID.test(existant)) return existant;
  const id = nouvelUuid();
  ecrire(CLE_PROFIL, id);
  return id;
}

export function niveauxLocaux() {
  let brut = {};
  try {
    brut = JSON.parse(lire(CLE_NIVEAUX) ?? '{}') ?? {};
  } catch {
    brut = {};
  }
  return Object.fromEntries(OPERATIONS.map((op) => [op.id, niveauValide(brut[op.id] ?? NIVEAU_MIN)]));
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
  return Object.fromEntries(OPERATIONS.map((op) => [op.id, serieValide(brut[op.id])]));
}

// Garde la plus récente des deux séries ; `remplacer` : la série vient d'être jouée, elle remplace la précédente.
function retenirSerie(operation, serie, remplacer = false) {
  const series = seriesLocales();
  const nouvelle = serieValide(serie);
  const retenue = remplacer && nouvelle ? nouvelle : serieLaPlusRecente(series[operation], nouvelle);
  ecrire(CLE_SERIES, JSON.stringify({ ...series, [operation]: retenue }));
  return retenue;
}

// Cumul des réponses par opération ({ bonnes: 0, exercices: 0 } si jamais jouée).
export function totauxLocaux() {
  let brut = {};
  try {
    brut = JSON.parse(lire(CLE_TOTAUX) ?? '{}') ?? {};
  } catch {
    brut = {};
  }
  return Object.fromEntries(OPERATIONS.map((op) => [op.id, totauxValides(brut[op.id])]));
}

function ecrireTotaux(operation, totaux) {
  ecrire(CLE_TOTAUX, JSON.stringify({ ...totauxLocaux(), [operation]: totaux }));
}

export const progressionLocale = () => ({ niveaux: niveauxLocaux(), series: seriesLocales(), totaux: totauxLocaux() });

export const BASE_API_PROFILS = `${BASE_API}/profils`;
const urlProgression = (profil) => `${BASE_API}/profils/${profil}/progression`;

// Récupère la progression enregistrée sur le serveur et la fusionne avec celle du navigateur
// (niveau : le plus haut ; dernière série : la plus récente ; cumul : le plus avancé). En cas d'échec réseau, renvoie la progression locale.
export async function synchroniserProgression() {
  try {
    const rep = await fetch(urlProgression(obtenirProfil()), { headers: { Accept: 'application/json' } });
    if (!rep.ok) return progressionLocale();
    const { niveaux = {}, series = {}, totaux = {} } = (await rep.json()) ?? {};
    const locaux = totauxLocaux();
    for (const op of OPERATIONS) {
      if (totaux?.[op.id] != null) ecrireTotaux(op.id, totauxLesPlusAvances(locaux[op.id], totaux[op.id]));
      if (niveaux?.[op.id] != null) retenirLocal(op.id, niveaux[op.id]);
      if (series?.[op.id] != null) retenirSerie(op.id, series[op.id]);
    }
  } catch {
    // hors ligne ou API indisponible : on continue avec la progression locale
  }
  return progressionLocale();
}

export async function synchroniserNiveaux() {
  return (await synchroniserProgression()).niveaux;
}

// Enregistre le niveau atteint et, si fourni, le bilan de la série jouée `{ niveau, bonnes }`
// (localement tout de suite, puis sur le serveur).
export async function enregistrerNiveau(operation, niveau, serie) {
  const retenu = retenirLocal(operation, niveau);
  const corps = { niveau: retenu };
  if (serie) {
    retenirSerie(operation, { ...serie, le: new Date().toISOString() }, true);
    const t = totauxLocaux()[operation];
    ecrireTotaux(operation, { bonnes: t.bonnes + serie.bonnes, exercices: t.exercices + TAILLE_SERIE });
    corps.serie = { niveau: serie.niveau, bonnes: serie.bonnes };
  }
  try {
    await fetch(`${urlProgression(obtenirProfil())}/${operation}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corps),
    });
  } catch {
    // sera renvoyé à la prochaine fin de série (le serveur garde le maximum)
  }
  return retenu;
}
