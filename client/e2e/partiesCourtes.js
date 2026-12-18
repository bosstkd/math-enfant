// Parcours courts pour les tests navigateur : au lieu de jouer toute une série (5 calculs, jusqu'à 40 touchers
// pour un partage), le test écrit dans le stockage local une partie « quittée » (comme l'enfant qui revient) placée
// au DERNIER calcul, ou un partage au plus petit nombre de parts. La fin de série, la reprise et le partage sont donc
// atteints en quelques touchers, sans délai allongé (aucun `test.slow()`, même sous WebKit avec tous les cœurs
// occupés). Parties construites avec les vrais générateurs (jamais codées en dur), acceptées par `partieValide`
// (vérifié par test/partiesCourtesE2e.test.js).
import { genererEnonceBoutique, genererSerieBoutique } from '../src/logique/boutique.js';
import { genererSerieDizaines } from '../src/logique/dizaines.js';
import { genererSerie } from '../src/logique/generateur.js';
import { genererSerieMarche, genererSerieMonnaie } from '../src/logique/marche.js';
import { genererSeriePanier } from '../src/logique/panier.js';
import { genererSerieGrenouille } from '../src/logique/grenouille.js';
import { bornesPlateau, genererEnonceBalance, genererSerieBalance } from '../src/logique/balance.js';

export const CLE_PARTIES = 'maths-en-jouant.parties';

// Hasard reproductible (mulberry32) : même graine → même suite de valeurs dans [0, 1[.
export function hasardGraine(graine) {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Partie `{ niveau, serie, index, premiers, brouillon }` reprise au calcul `index` (défaut : le dernier). */
export function partieAuCalcul(serie, niveau, index = serie.length - 1) {
  return { niveau, serie, index, premiers: Array.from({ length: index }, () => true), brouillon: null };
}

/** Série générée par `jeu` : `calcul`, `boutique`, `marche`, `monnaie`, `panier`, `grenouille`, `balance` ou `dizaines` (avec `cible` = opération, étal ou mode). */
export function serieDuJeu(jeu, cible, niveau = 1, aleatoire = Math.random) {
  if (jeu === 'calcul') return genererSerie(cible, niveau, aleatoire);
  if (jeu === 'boutique') return genererSerieBoutique(cible, niveau, aleatoire);
  if (jeu === 'marche') return genererSerieMarche(cible, niveau, aleatoire);
  if (jeu === 'monnaie') return genererSerieMonnaie(cible, niveau, aleatoire);
  if (jeu === 'panier') return genererSeriePanier(cible === 'sachets' ? 'multiplication' : 'division', niveau, aleatoire);
  if (jeu === 'grenouille') return genererSerieGrenouille(cible, niveau, aleatoire);
  if (jeu === 'balance') return genererSerieBalance(cible, niveau, aleatoire);
  if (jeu === 'dizaines') return genererSerieDizaines(cible, niveau, aleatoire);
  throw new Error(`Jeu inconnu : ${jeu}`);
}

/** Clé de la partie dans `maths-en-jouant.parties` (celle que passe chaque page à `<Exercice memoriser>`). */
export const clePartie = (jeu, cible) => `${jeu}-${cible}`;

/** Partie au dernier calcul : une seule réponse mène à la fin de série. */
export const partieDernierCalcul = (jeu, cible, niveau = 1, aleatoire = Math.random) =>
  partieAuCalcul(serieDuJeu(jeu, cible, niveau, aleatoire), niveau);

// Partage de la boutique (division) au moins (plusCourt) ou au plus de parts parmi `essais` énoncés reproductibles.
function partageChoisi(niveau, plusCourt, essais = 200) {
  let retenu = null;
  for (let graine = 1; graine <= essais; graine += 1) {
    const enonce = genererEnonceBoutique('division', niveau, hasardGraine(graine));
    const n = enonce.parts.length;
    if (!retenu || (plusCourt ? n < retenu.parts.length : n > retenu.parts.length)) retenu = enonce;
  }
  return retenu;
}

/** Partage au plus petit nombre de parts (le moins de touchers pour tout distribuer). */
export const partageCourt = (niveau = 1) => partageChoisi(niveau, true);
/** Partage au plus grand nombre de parts (mise en page la plus chargée). */
export const partageLong = (niveau = 1) => partageChoisi(niveau, false);

/** Destinataires d'un partage entièrement distribué (part i → enfant i mod n) : brouillon du composant Partage. */
export const partageDistribue = (exercice) => exercice.parts.map((_, i) => i % exercice.enfants);

/** Partie de boutique (division) dont le calcul `index` (défaut : le dernier) est le partage le plus court. */
export function partiePartageCourt(niveau = 1, index = 4, aleatoire = Math.random) {
  const serie = genererSerieBoutique('division', niveau, aleatoire);
  serie[index] = partageCourt(niveau);
  return partieAuCalcul(serie, niveau, index);
}

/** Partie de boutique (division) ouverte sur le partage le plus long, déjà entièrement distribué (sans toucher). */
export function partiePartageLongDistribue(niveau = 1, aleatoire = Math.random) {
  const serie = genererSerieBoutique('division', niveau, aleatoire);
  serie[0] = partageLong(niveau);
  return { ...partieAuCalcul(serie, niveau, 0), brouillon: partageDistribue(serie[0]) };
}

/** Plateau du porte-monnaie le plus chargé des tests (12 pièces de 1 € + 1 billet de 50 €, 62 € : jamais le total
 *  d'un achat du niveau 1, ≤ 20 €) : brouillon de la boutique, sans aucun toucher. */
export const PLATEAU_CHARGE = [...Array(12).fill(1), 50];

/** Partie de boutique (addition, soustraction ou multiplication) reprise au dernier calcul, plateau déjà rempli
 *  (`PLATEAU_CHARGE`) : la mise en page la plus chargée puis une réponse à revoir, en un seul toucher (« Valider »).
 *  Remplace 13 touchers « Poser » qui, sous WebKit avec tous les cœurs occupés, menaient le test au bord de son délai. */
export function partiePlateauCharge(operation, niveau = 1, aleatoire = Math.random) {
  return { ...partieDernierCalcul('boutique', operation, niveau, aleatoire), brouillon: [...PLATEAU_CHARGE] };
}

/** Plateau des dizaines rempli au maximum (9 barres + 9 cubes = 99) : brouillon du mode « Composer ». */
export const PLATEAU_DIZAINES_PLEIN = { dizaines: 9, unites: 9 };

/** Partie « Composer » des dizaines ouverte au premier calcul, plateau déjà plein (`PLATEAU_DIZAINES_PLEIN`) : la
 *  mise en page la plus chargée puis une réponse à revoir en un toucher (« Valider » : au niveau 1, aucun nombre
 *  à composer n'atteint 99). Story #242 : remplace 18 touchers « Poser une barre/un cube » qui, sous WebKit avec
 *  tous les cœurs occupés, menaient « dizaines et unités » au bord de son délai (dépassé pendant l'attente du
 *  bouton « Décomposer », simple étape suivante du test). */
export function partieDizainesPleine(niveau = 1, aleatoire = Math.random) {
  const partie = partieAuCalcul(serieDuJeu('dizaines', 'composer', niveau, aleatoire), niveau, 0);
  return { ...partie, brouillon: { ...PLATEAU_DIZAINES_PLEIN } };
}

/** Partie de la balance reprise au dernier calcul, plateau de droite le plus chargé possible (brouillon : addition
 *  → borne haute, 20 objets ; soustraction → départ) et JAMAIS en équilibre : le dernier calcul est un vrai énoncé
 *  (graine reproductible) dont l'équilibre n'est pas cette quantité. Story #243 : tiré au hasard, l'énoncé pouvait
 *  avoir `fixe` = 20, et le plateau rempli devenait la bonne réponse (« Vérifier sans équilibre » échouait). */
export function partieBalanceChargee(operation, niveau = 3, aleatoire = Math.random) {
  const partie = partieDernierCalcul('balance', operation, niveau, aleatoire);
  for (let graine = 1; graine <= 500; graine += 1) {
    const enonce = genererEnonceBalance(operation, niveau, hasardGraine(graine));
    const charge = operation === 'addition' ? bornesPlateau(enonce)[1] : enonce.depart;
    if (charge !== enonce.fixe) {
      partie.serie[partie.index] = enonce;
      return { ...partie, brouillon: charge };
    }
  }
  throw new Error(`Balance ${operation} : aucun énoncé hors équilibre au plateau chargé`);
}

/** Clé des parties d'un profil (`cleParties` de src/services/parties.js, story #282 : parties rangées par profil). */
export const clePartiesDu = (profil) => (profil ? `${CLE_PARTIES}.${profil}` : CLE_PARTIES);

/** Écrit les parties `{ clé: partie }` dans le stockage local avant le premier chargement de la page, en une seule
 *  fois par onglet (un second appel serait ignoré : réunir toutes les parties d'un test dans un seul appel).
 *  Parties rangées par profil (story #282) : `profils` = identifiants des profils qui les reçoivent ; par défaut, le
 *  profil actif au chargement (`activerJoueur` appelé avant), sinon les parties de l'appareil sans profil. */
export async function injecterParties(page, parties, profils = null) {
  await page.addInitScript(
    ([base, nouvelles, ids]) => {
      // une seule fois par page (et par liste de profils) : un rechargement voulu par le test relit la partie telle
      // que l'application l'a laissée
      const marque = `e2e.partie-injectee${ids ? `.${ids.join(',')}` : ''}`;
      if (sessionStorage.getItem(marque)) return;
      sessionStorage.setItem(marque, '1');
      let actif = null;
      try {
        actif = JSON.parse(localStorage.getItem('maths-en-jouant.joueur') ?? 'null')?.id ?? null;
      } catch {
        actif = null;
      }
      for (const profil of ids ?? [actif]) {
        const stockage = profil ? `${base}.${profil}` : base;
        const actuelles = JSON.parse(localStorage.getItem(stockage) ?? '{}');
        localStorage.setItem(stockage, JSON.stringify({ ...actuelles, ...nouvelles }));
      }
    },
    [CLE_PARTIES, parties, profils],
  );
}

/** Écrit une partie (voir `injecterParties`). */
export const injecterPartie = (page, cle, partie, profils = null) => injecterParties(page, { [cle]: partie }, profils);
