#!/usr/bin/env node
// Recettes sur appareils réels (stories #253, #247) : docs/preuves/illustrations-recette.md, sons-recette.md, installation-recette.md.
// Ces fiches ne se remplissent qu'avec de vrais téléphones et tablettes : ce script ne fait AUCUNE observation, il
// recopie dans la fiche ce que la personne qui a fait la recette a noté, et en déduit le statut.
//
//   node scripts/consigner-recette.mjs modele <fiche.md> [saisie.json] [--colonne <appareil>]
//        → saisie à remplir (valeurs actuelles de la fiche ; --colonne : un seul appareil, décisions exclues)
//   node scripts/consigner-recette.mjs consigner <fiche.md> <saisie.json> → fiche mise à jour + statut affiché
//        (story #260 : une saisie peut ne porter que sur certains appareils ; les autres colonnes sont gardées)
//   node scripts/consigner-recette.mjs verifier [fiche.md…]  → code 1 si une fiche est incohérente (défaut : toutes)
//   node scripts/consigner-recette.mjs bilan [fiche.md…]     → statut et cases restantes par appareil (défaut : toutes)
//   node scripts/consigner-recette.mjs campagne <appareil> [campagne.json] → story #262 : une seule saisie pour un
//        appareil sur TOUTES les fiches (appareil décrit une fois, puis les contrôles de chaque fiche)
//   node scripts/consigner-recette.mjs consigner-campagne <campagne.json> → toutes les fiches mises à jour, ou aucune
//   node scripts/consigner-recette.mjs campagnes <dossier> → story #298 : une campagne par appareil des fiches
//        (iPhone, iPad, téléphone et tablette Android), fichiers `campagne-<appareil>.json` à remettre aux testeurs
//   node scripts/consigner-recette.mjs dettes [registre.md]  → story #262 : chaque dette de recette ouverte au
//        registre tant que ses contrôles ne sont pas tous OK, fermée sinon (code 1 si le registre dit autre chose) ;
//        story #299 : affiche aussi ses preuves d'émulation (code 1 si l'une manque ou ne contrôle plus ce qu'elle dit)
//
// Saisie (JSON) : { appareils: {<Modèle|Système|Navigateur|Date|Testeur>: {<colonne>: texte}},
//                   controles: {<contrôle>: {<colonne>: "OK" | "EN ATTENTE" | "PROBLÈME : …"}},
//                   decisions: {<libellé>: "EN ATTENTE" | "VALIDÉE" | "REFUSÉE : …" | texte (date et participants)} }
// Statut : EN ATTENTE (rien de noté) ; NON CONFORME (un PROBLÈME ou une décision REFUSÉE) ; CONFORME (toutes les
// cases OK, chaque appareil décrit, décision VALIDÉE, date et participants notés) ; sinon EN COURS.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const EN_ATTENTE = 'EN ATTENTE';
export const OK = 'OK';
export const PROBLEME = 'PROBLÈME : ';
export const VALIDEE = 'VALIDÉE';
export const REFUSEE = 'REFUSÉE : ';
export const STATUTS = ['EN ATTENTE', 'EN COURS', 'CONFORME', 'NON CONFORME'];
// Lignes du tableau « Appareils utilisés » : ce qui identifie chaque appareil essayé.
export const INFORMATIONS_APPAREIL = ['Modèle', 'Système', 'Navigateur', 'Date', 'Testeur'];
// Libellé de la décision (liste « - Décision … : valeur ») qui doit valoir VALIDÉE ou REFUSÉE.
export const DECISION = "Décision de l'équipe";

// Fiches de recette : docs/preuves/*-recette.md (découvertes, jamais listées à la main).
export const DOSSIER_PREUVES = 'docs/preuves';
const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Chemins (relatifs à la racine) de toutes les fiches de recette, triés. */
export function fichesRecette(racine = RACINE) {
  return readdirSync(join(racine, DOSSIER_PREUVES))
    .filter((f) => f.endsWith('-recette.md'))
    .sort()
    .map((f) => `${DOSSIER_PREUVES}/${f}`);
}

const cellules = (ligne) => ligne.replace(/^\|/, '').replace(/\|\s*$/, '').split('|').map((c) => c.trim());

/** Tableaux Markdown de la fiche : [{entete: [...], lignes: [{debut (index de ligne), cellules}]}]. */
function tableaux(lignes) {
  const resultat = [];
  for (let i = 0; i < lignes.length; i++) {
    if (!lignes[i].startsWith('| ') || !lignes[i + 1]?.startsWith('| ---')) continue;
    const tableau = { entete: cellules(lignes[i]), lignes: [] };
    for (i += 2; i < lignes.length && lignes[i].startsWith('| '); i++) tableau.lignes.push({ index: i, cellules: cellules(lignes[i]) });
    resultat.push(tableau);
  }
  return resultat;
}

/** Lit une fiche : statut, colonnes (appareils), contrôles, informations des appareils, décisions. */
export function lireFiche(texte) {
  const lignes = texte.split('\n');
  const statut = /^Statut : (.+)$/m.exec(texte)?.[1] ?? null;
  const tous = tableaux(lignes);
  const controles = tous.filter((t) => t.entete[0] === 'Contrôle');
  const appareils = tous.find((t) => t.entete[0] === 'Information');
  if (!controles.length) throw new Error('fiche sans tableau « Contrôle »');
  if (!appareils) throw new Error('fiche sans tableau « Appareils utilisés » (première colonne « Information »)');
  const colonnes = controles[0].entete.slice(1);
  for (const t of [...controles, appareils]) {
    if (JSON.stringify(t.entete.slice(1)) !== JSON.stringify(colonnes)) throw new Error(`colonnes différentes : ${t.entete.join(' | ')}`);
  }
  const versObjet = (t) =>
    Object.fromEntries(t.lignes.map(({ cellules: [nom, ...valeurs] }) => [nom, Object.fromEntries(colonnes.map((c, j) => [c, valeurs[j] ?? '']))]));
  const resultats = {};
  for (const t of controles) Object.assign(resultats, versObjet(t));
  if (Object.keys(resultats).length !== controles.reduce((n, t) => n + t.lignes.length, 0)) throw new Error('contrôle en double');
  const decisions = {};
  for (const l of lignes) {
    const m = /^- ([^:]+?) : (.+)$/.exec(l);
    if (m && (m[1] === DECISION || m[1] === 'Date et participants')) decisions[m[1]] = m[2].trim();
  }
  if (!(DECISION in decisions)) throw new Error(`fiche sans « - ${DECISION} : … »`);
  return { statut, colonnes, controles: resultats, appareils: versObjet(appareils), decisions };
}

const valeurCase = (v) => v === OK || v === EN_ATTENTE || (v.startsWith(PROBLEME) && v.length > PROBLEME.length);

/** Statut déduit des cases (aucun jugement ajouté). */
export function statutRecette({ controles, appareils, decisions }) {
  const cases = Object.values(controles).flatMap((c) => Object.values(c));
  const infos = Object.values(appareils).flatMap((c) => Object.values(c));
  const decisionsNotees = Object.values(decisions);
  if (cases.some((v) => v.startsWith(PROBLEME)) || decisions[DECISION]?.startsWith(REFUSEE)) return 'NON CONFORME';
  if ([...cases, ...infos, ...decisionsNotees].every((v) => v === EN_ATTENTE)) return 'EN ATTENTE';
  const appareilsDecrits = infos.every((v) => v && v !== EN_ATTENTE);
  const decisionsPrises = decisionsNotees.every((v) => v && v !== EN_ATTENTE) && decisions[DECISION] === VALIDEE;
  if (cases.every((v) => v === OK) && appareilsDecrits && decisionsPrises) return 'CONFORME';
  return 'EN COURS';
}

/** Écarts d'une fiche : cases illisibles, statut écrit différent du statut déduit. Vide = fiche cohérente. */
export function ecartsFiche(texte) {
  let fiche;
  try {
    fiche = lireFiche(texte);
  } catch (e) {
    return [e.message];
  }
  const ecarts = [];
  for (const [controle, valeurs] of Object.entries(fiche.controles)) {
    for (const [colonne, v] of Object.entries(valeurs)) {
      if (!valeurCase(v)) ecarts.push(`« ${controle} » / ${colonne} : « ${v} » (attendu ${OK}, ${EN_ATTENTE} ou « ${PROBLEME}… »)`);
    }
  }
  const decision = fiche.decisions[DECISION];
  if (!(decision === EN_ATTENTE || decision === VALIDEE || (decision.startsWith(REFUSEE) && decision.length > REFUSEE.length))) {
    ecarts.push(`${DECISION} : « ${decision} » (attendu ${EN_ATTENTE}, ${VALIDEE} ou « ${REFUSEE}… »)`);
  }
  for (const info of INFORMATIONS_APPAREIL) if (!(info in fiche.appareils)) ecarts.push(`Appareils utilisés : ligne « ${info} » absente`);
  const attendu = statutRecette(fiche);
  if (fiche.statut !== attendu) ecarts.push(`Statut : « ${fiche.statut} » écrit, « ${attendu} » d'après les cases`);
  return ecarts;
}

/**
 * Saisie vierge ou reprise de la fiche : mêmes contrôles, mêmes appareils, mêmes décisions.
 * `colonne` : saisie d'un seul appareil (sans les décisions de l'équipe), pour qu'un testeur consigne son appareil
 * sans toucher aux autres colonnes.
 */
export function modeleSaisie(texte, { colonne } = {}) {
  const { appareils, controles, decisions, colonnes } = lireFiche(texte);
  if (colonne === undefined) return { appareils, controles, decisions };
  if (!colonnes.includes(colonne)) throw new Error(`appareil inconnu « ${colonne} » (attendu : ${colonnes.join(', ')})`);
  const garder = (o) => Object.fromEntries(Object.entries(o).map(([nom, v]) => [nom, { [colonne]: v[colonne] }]));
  return { appareils: garder(appareils), controles: garder(controles) };
}

/**
 * Bilan d'une fiche (rien de jugé) : statut déduit, et par appareil le nombre de cases OK, EN ATTENTE, en problème,
 * et les informations d'appareil encore manquantes ; décisions de l'équipe.
 */
export function bilanFiche(texte) {
  const fiche = lireFiche(texte);
  const appareils = Object.fromEntries(
    fiche.colonnes.map((c) => {
      const cases = Object.values(fiche.controles).map((v) => v[c]);
      return [
        c,
        {
          ok: cases.filter((v) => v === OK).length,
          attente: cases.filter((v) => v === EN_ATTENTE).length,
          problemes: cases.filter((v) => v.startsWith(PROBLEME)).length,
          informationsManquantes: Object.entries(fiche.appareils).filter(([, v]) => !v[c] || v[c] === EN_ATTENTE).map(([info]) => info),
        },
      ];
    }),
  );
  return { statut: statutRecette(fiche), controles: Object.keys(fiche.controles).length, appareils, decisions: fiche.decisions };
}

/** Texte du bilan (une ligne par appareil). */
export function texteBilan(nom, texte) {
  const { statut, controles, appareils, decisions } = bilanFiche(texte);
  const lignes = [`${nom} : Statut : ${statut} (${controles} contrôles)`];
  for (const [c, b] of Object.entries(appareils)) {
    const infos = b.informationsManquantes.length ? `, à décrire : ${b.informationsManquantes.join(', ')}` : '';
    lignes.push(`  ${c} : ${b.ok} OK, ${b.attente} ${EN_ATTENTE}, ${b.problemes} problème(s)${infos}`);
  }
  for (const [d, v] of Object.entries(decisions)) lignes.push(`  ${d} : ${v}`);
  return lignes.join('\n');
}

/**
 * Recopie une saisie dans la fiche : chaque contrôle, appareil et décision de la saisie doit exister dans la fiche
 * (et inversement) ; chaque case doit être lisible. Renvoie {texte, statut}.
 */
export function consigner(texte, saisie) {
  const fiche = lireFiche(texte);
  const verifierCles = (nom, attendues, recues) => {
    const manquantes = attendues.filter((k) => !recues.includes(k));
    const inconnues = recues.filter((k) => !attendues.includes(k));
    if (manquantes.length || inconnues.length) {
      throw new Error(`${nom} : ${[...manquantes.map((k) => `absent « ${k} »`), ...inconnues.map((k) => `inconnu « ${k} »`)].join(', ')}`);
    }
  };
  verifierCles('contrôles', Object.keys(fiche.controles), Object.keys(saisie.controles ?? {}));
  verifierCles('appareils', Object.keys(fiche.appareils), Object.keys(saisie.appareils ?? {}));
  // Décisions facultatives (saisie d'un seul appareil) : absentes → inchangées ; présentes → toutes.
  if (saisie.decisions !== undefined) verifierCles('décisions', Object.keys(fiche.decisions), Object.keys(saisie.decisions));
  // Appareils saisis : tous ceux cités dans la saisie (au moins un, tous connus), présents sur chaque ligne ; les autres
  // colonnes de la fiche sont gardées telles quelles.
  const entrees = [...Object.entries(saisie.controles), ...Object.entries(saisie.appareils)];
  const saisies = [...new Set(entrees.flatMap(([, v]) => Object.keys(v)))];
  const inconnues = saisies.filter((c) => !fiche.colonnes.includes(c));
  if (!saisies.length || inconnues.length) {
    throw new Error(`appareils de la saisie : ${inconnues.length ? inconnues.map((c) => `inconnu « ${c} »`).join(', ') : 'aucun'}`);
  }
  const colonnesSaisies = fiche.colonnes.filter((c) => saisies.includes(c));
  for (const [nom, valeurs] of entrees) verifierCles(`colonnes de « ${nom} »`, colonnesSaisies, Object.keys(valeurs));
  const valeur = (source, actuelles, nom, c) => (colonnesSaisies.includes(c) ? source[nom][c] : actuelles[nom][c]);
  const nettoyer = (v) => String(v).replace(/\s*\|\s*/g, ' / ').replace(/\s+/g, ' ').trim();
  const lignes = texte.split('\n');
  for (const t of tableaux(lignes)) {
    const [source, actuelles] =
      t.entete[0] === 'Information' ? [saisie.appareils, fiche.appareils] : t.entete[0] === 'Contrôle' ? [saisie.controles, fiche.controles] : [];
    if (!source) continue;
    for (const { index, cellules: [nom] } of t.lignes) {
      lignes[index] = `| ${[nom, ...fiche.colonnes.map((c) => nettoyer(valeur(source, actuelles, nom, c)))].join(' | ')} |`;
    }
  }
  for (let i = 0; i < lignes.length && saisie.decisions; i++) {
    const m = /^- ([^:]+?) : (.+)$/.exec(lignes[i]);
    if (m && m[1] in saisie.decisions) lignes[i] = `- ${m[1]} : ${nettoyer(saisie.decisions[m[1]])}`;
  }
  let resultat = lignes.join('\n');
  const ecartsCases = ecartsFiche(resultat).filter((e) => !e.startsWith('Statut :'));
  if (ecartsCases.length) throw new Error(ecartsCases.join('\n'));
  const statut = statutRecette(lireFiche(resultat));
  resultat = resultat.replace(/^Statut : .+$/m, `Statut : ${statut}`);
  return { texte: resultat, statut };
}

/**
 * Story #262 : campagne d'un appareil = sa colonne dans toutes les fiches, en une saisie :
 * { colonne, appareil: {Modèle: …, …}, fiches: {<chemin>: {controles: {<contrôle>: valeur}}} }.
 * `fiches` : {chemin: texte}. Toutes les fiches doivent avoir cette colonne.
 */
export function modeleCampagne(fiches, colonne) {
  const resultat = { colonne, appareil: null, fiches: {} };
  for (const [chemin, texte] of Object.entries(fiches)) {
    const { appareils, controles } = modeleSaisie(texte, { colonne });
    resultat.appareil ??= Object.fromEntries(Object.entries(appareils).map(([info, v]) => [info, v[colonne]]));
    resultat.fiches[chemin] = { controles: Object.fromEntries(Object.entries(controles).map(([nom, v]) => [nom, v[colonne]])) };
  }
  return resultat;
}

/**
 * Applique une campagne : chaque fiche de la campagne reçoit la description de l'appareil et ses contrôles (les autres
 * colonnes et les décisions sont gardées). Tout est validé avant d'écrire : {chemin: {texte, statut}} ou une erreur.
 */
export function consignerCampagne(fiches, campagne) {
  const { colonne, appareil, fiches: saisies } = campagne ?? {};
  if (typeof colonne !== 'string' || !appareil || !saisies) throw new Error('campagne : colonne, appareil et fiches attendus');
  const inconnues = Object.keys(saisies).filter((c) => !(c in fiches));
  const absentes = Object.keys(fiches).filter((c) => !(c in saisies));
  if (inconnues.length || absentes.length) {
    throw new Error(`fiches de la campagne : ${[...absentes.map((c) => `absente « ${c} »`), ...inconnues.map((c) => `inconnue « ${c} »`)].join(', ')}`);
  }
  const resultat = {};
  for (const [chemin, { controles }] of Object.entries(saisies)) {
    const parColonne = (o) => Object.fromEntries(Object.entries(o ?? {}).map(([nom, v]) => [nom, { [colonne]: v }]));
    try {
      if (!lireFiche(fiches[chemin]).colonnes.includes(colonne)) throw new Error(`appareil inconnu « ${colonne} »`);
      resultat[chemin] = consigner(fiches[chemin], { appareils: parColonne(appareil), controles: parColonne(controles) });
    } catch (e) {
      throw new Error(`${chemin} : ${e.message}`);
    }
  }
  return resultat;
}

/** Story #298 : nom de fichier d'une campagne (« iPhone (Safari) » → « campagne-iphone-safari.json »). */
export const fichierCampagne = (colonne) =>
  `campagne-${colonne.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.json`;

/** Story #298 : une campagne par appareil (colonnes communes à toutes les fiches) : {colonne: campagne}. */
export function modelesCampagnes(fiches) {
  const colonnes = Object.values(fiches).map((t) => lireFiche(t).colonnes);
  const communes = colonnes[0].filter((c) => colonnes.every((l) => l.includes(c)));
  return Object.fromEntries(communes.map((c) => [c, modeleCampagne(fiches, c)]));
}

// Story #262 : dettes du registre résorbées par les recettes sur appareils réels. Une dette est résorbée quand ses
// contrôles (`controle` : filtre sur le libellé, défaut tous) sont OK pour chaque appareil, chaque appareil décrit,
// et — si elle porte sur toute la fiche — la fiche CONFORME (décision de l'équipe VALIDÉE).
export const REGISTRE_DETTES = 'docs/05-dette-technique.md';
const TOUT = null;
// Story #299 : `emulation` = preuves automatiques qui réduisent la dette sans la fermer (aucune émulation ne vaut
// une recette) : fichier de tests Playwright + motifs de ce qu'il contrôle réellement (relus par `ecartsEmulation`).
const APPAREILS_ILLUSTRATIONS = { fichier: 'client/e2e/appareils.e2e.js', motifs: [/GABARITS/, /partDessinee\(/] };
const APPAREILS_PILOU = { fichier: 'client/e2e/appareils.e2e.js', motifs: [/GABARITS/, /data-expression/, /celebration__confetti/, /reducedMotion: 'reduce'/] };
const INSTALLATION_CHROMIUM = { fichier: 'client/e2e/application.pwa.js', motifs: [/Page\.getInstallabilityErrors/, /display-mode: standalone/, /--app=/] };
const HORS_CONNEXION = { fichier: 'client/e2e/horsConnexion.pwa.js', motifs: [/relais\.couper\(\)/, /retablirReseau\(/] };
const SONS = { fichier: 'client/e2e/sons.e2e.js', motifs: [/bouton son/] };
export const DETTES_RECETTES = [
  { titre: 'Recettes sur appareils réels en attente', fiches: ['illustrations-recette.md', 'sons-recette.md', 'installation-recette.md'], controle: TOUT, emulation: [APPAREILS_ILLUSTRATIONS, SONS, INSTALLATION_CHROMIUM, HORS_CONNEXION] },
  { titre: 'Hors connexion non constaté sur vrais appareils', fiches: ['installation-recette.md'], controle: /^Hors connexion/, emulation: [HORS_CONNEXION] },
  { titre: 'Recette des sons et du bouton son sur téléphone et tablette non faite', fiches: ['sons-recette.md'], controle: TOUT, emulation: [SONS] },
  { titre: 'Rendu des illustrations non contrôlé sur appareil réel', fiches: ['illustrations-recette.md'], controle: TOUT, emulation: [APPAREILS_ILLUSTRATIONS] },
  { titre: 'Recette des expressions et confettis sur appareils', fiches: ['sons-recette.md'], controle: /^(Pilou|Confettis|Réduire les animations)/, emulation: [APPAREILS_PILOU] },
  { titre: "Installation de l'application non constatée sur appareil réel", fiches: ['installation-recette.md'], controle: TOUT, emulation: [INSTALLATION_CHROMIUM] },
];

/**
 * Story #299 : preuves d'émulation absentes ou devenues muettes (fichier introuvable, motif disparu). `lire(chemin)`
 * renvoie le texte d'un fichier du dépôt, ou null s'il n'existe pas. Vide = chaque dette garde ses preuves.
 */
export function ecartsEmulation(lire) {
  const ecarts = [];
  for (const dette of DETTES_RECETTES) {
    for (const { fichier, motifs } of dette.emulation) {
      const texte = lire(fichier);
      if (texte === null) ecarts.push(`« ${dette.titre} » : preuve d'émulation ${fichier} introuvable`);
      else for (const m of motifs) if (!m.test(texte)) ecarts.push(`« ${dette.titre} » : ${fichier} ne contrôle plus ${m}`);
    }
  }
  return ecarts;
}

/** Fichiers d'émulation d'une dette, pour l'affichage. */
export const fichiersEmulation = (dette) => [...new Set(dette.emulation.map((e) => e.fichier))];

/** Contrôles concernés d'une dette dans une fiche, et résorption (rien de jugé : lu dans les cases). */
export function detteResorbee(dette, texteFiche) {
  const fiche = lireFiche(texteFiche);
  const noms = Object.keys(fiche.controles).filter((n) => !dette.controle || dette.controle.test(n));
  if (!noms.length) throw new Error(`« ${dette.titre} » : aucun contrôle concerné dans la fiche`);
  const casesOk = noms.every((n) => Object.values(fiche.controles[n]).every((v) => v === OK));
  const decrits = Object.values(fiche.appareils).every((v) => Object.values(v).every((x) => x && x !== EN_ATTENTE));
  return { controles: noms.length, resorbee: casesOk && decrits && (dette.controle || statutRecette(fiche) === 'CONFORME') };
}

/**
 * Écarts entre le registre et les fiches : dette résorbée encore « Ouverte », ou dette non résorbée absente des
 * dettes ouvertes. `fiches` : {nom de fichier (ex. sons-recette.md): texte}. Vide = registre cohérent.
 */
export function ecartsDettes(registre, fiches) {
  const ecarts = [];
  for (const dette of DETTES_RECETTES) {
    const ouverte = registre.split('\n').some((l) => l.startsWith(`| Ouverte | ${dette.titre}`));
    const resorbee = dette.fiches.every((f) => {
      if (!(f in fiches)) throw new Error(`« ${dette.titre} » : fiche ${f} introuvable`);
      return detteResorbee(dette, fiches[f]).resorbee;
    });
    if (ouverte && resorbee) ecarts.push(`« ${dette.titre} » : contrôles tous OK (${dette.fiches.join(', ')}) → dette à fermer au registre`);
    if (!ouverte && !resorbee) ecarts.push(`« ${dette.titre} » : contrôles pas tous OK (${dette.fiches.join(', ')}) → dette à garder « Ouverte » au registre`);
  }
  return ecarts;
}

function principal([commande, ...tous]) {
  const iColonne = tous.indexOf('--colonne');
  const colonne = iColonne >= 0 ? tous[iColonne + 1] : undefined;
  if (iColonne >= 0 && (commande !== 'modele' || colonne === undefined)) return usage();
  const args = iColonne >= 0 ? tous.filter((_, i) => i !== iColonne && i !== iColonne + 1) : tous;
  const fiches = args.length ? args : fichesRecette().map((f) => relative(process.cwd(), join(RACINE, f)));
  if (commande === 'modele' && args[0] && args.length <= 2) {
    const json = `${JSON.stringify(modeleSaisie(readFileSync(args[0], 'utf8'), { colonne }), null, 2)}\n`;
    if (args[1]) writeFileSync(args[1], json);
    else process.stdout.write(json);
    return 0;
  }
  if (commande === 'consigner' && args.length === 2) {
    const { texte, statut } = consigner(readFileSync(args[0], 'utf8'), JSON.parse(readFileSync(args[1], 'utf8')));
    writeFileSync(args[0], texte);
    console.log(`${args[0]} : Statut : ${statut}`);
    return 0;
  }
  if (commande === 'campagne' && args.length >= 1 && args.length <= 2 && iColonne < 0) {
    const json = `${JSON.stringify(modeleCampagne(textesFiches(), args[0]), null, 2)}\n`;
    if (args[1]) writeFileSync(args[1], json);
    else process.stdout.write(json);
    return 0;
  }
  if (commande === 'campagnes' && args.length === 1) {
    mkdirSync(args[0], { recursive: true });
    for (const [colonne, campagne] of Object.entries(modelesCampagnes(textesFiches()))) {
      const chemin = join(args[0], fichierCampagne(colonne));
      writeFileSync(chemin, `${JSON.stringify(campagne, null, 2)}\n`);
      console.log(`${colonne} : ${chemin}`);
    }
    return 0;
  }
  if (commande === 'consigner-campagne' && args.length === 1) {
    const resultats = consignerCampagne(textesFiches(), JSON.parse(readFileSync(args[0], 'utf8')));
    for (const [chemin, { texte, statut }] of Object.entries(resultats)) {
      writeFileSync(join(RACINE, chemin), texte);
      console.log(`${chemin} : Statut : ${statut}`);
    }
    return 0;
  }
  if (commande === 'dettes' && args.length <= 1) {
    const registre = readFileSync(args[0] ?? join(RACINE, REGISTRE_DETTES), 'utf8');
    const fiches = Object.fromEntries(fichesRecette().map((f) => [f.split('/').pop(), readFileSync(join(RACINE, f), 'utf8')]));
    const lireDepot = (f) => (existsSync(join(RACINE, f)) ? readFileSync(join(RACINE, f), 'utf8') : null);
    const ecarts = [...ecartsDettes(registre, fiches), ...ecartsEmulation(lireDepot)];
    for (const d of DETTES_RECETTES) {
      const etat = d.fiches.every((f) => detteResorbee(d, fiches[f]).resorbee)
        ? 'résorbée'
        : `ouverte (contrôles à faire sur appareils réels ; vérifiée en émulation seulement : ${fichiersEmulation(d).join(', ')})`;
      console.log(`${d.titre} : ${etat}`);
    }
    if (ecarts.length) console.error(ecarts.join('\n'));
    return ecarts.length ? 1 : 0;
  }
  if (commande === 'bilan') {
    console.log(fiches.map((f) => texteBilan(f, readFileSync(f, 'utf8'))).join('\n'));
    return 0;
  }
  if (commande === 'verifier') {
    let code = 0;
    for (const f of fiches) {
      const ecarts = ecartsFiche(readFileSync(f, 'utf8'));
      if (ecarts.length) {
        code = 1;
        console.error(`${f} :\n  ${ecarts.join('\n  ')}`);
      } else {
        console.log(`${f} : cohérente (Statut : ${lireFiche(readFileSync(f, 'utf8')).statut})`);
      }
    }
    return code;
  }
  return usage();
}

/** Toutes les fiches de recette : {chemin relatif à la racine: texte}. */
function textesFiches() {
  return Object.fromEntries(fichesRecette().map((f) => [f, readFileSync(join(RACINE, f), 'utf8')]));
}

function usage() {
  console.error(
    'Usage : consigner-recette.mjs modele <fiche.md> [saisie.json] [--colonne <appareil>] | consigner <fiche.md> <saisie.json> | verifier [fiche.md…] | bilan [fiche.md…] | campagne <appareil> [campagne.json] | campagnes <dossier> | consigner-campagne <campagne.json> | dettes [registre.md]',
  );
  return 2;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = principal(process.argv.slice(2));
  } catch (e) {
    console.error(`ÉCHEC : ${e.message}`);
    process.exitCode = 1;
  }
}
