#!/usr/bin/env node
// Recettes sur appareils réels (stories #253, #247) : docs/preuves/illustrations-recette.md, sons-recette.md, installation-recette.md.
// Ces fiches ne se remplissent qu'avec de vrais téléphones et tablettes : ce script ne fait AUCUNE observation, il
// recopie dans la fiche ce que la personne qui a fait la recette a noté, et en déduit le statut.
//
//   node scripts/consigner-recette.mjs modele <fiche.md> [saisie.json]  → saisie à remplir (tout EN ATTENTE)
//   node scripts/consigner-recette.mjs consigner <fiche.md> <saisie.json> → fiche mise à jour + statut affiché
//   node scripts/consigner-recette.mjs verifier <fiche.md>…              → code 1 si une fiche est incohérente
//
// Saisie (JSON) : { appareils: {<Modèle|Système|Navigateur|Date|Testeur>: {<colonne>: texte}},
//                   controles: {<contrôle>: {<colonne>: "OK" | "EN ATTENTE" | "PROBLÈME : …"}},
//                   decisions: {<libellé>: "EN ATTENTE" | "VALIDÉE" | "REFUSÉE : …" | texte (date et participants)} }
// Statut : EN ATTENTE (rien de noté) ; NON CONFORME (un PROBLÈME ou une décision REFUSÉE) ; CONFORME (toutes les
// cases OK, chaque appareil décrit, décision VALIDÉE, date et participants notés) ; sinon EN COURS.
import { readFileSync, writeFileSync } from 'node:fs';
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

/** Saisie vierge ou reprise de la fiche : mêmes contrôles, mêmes appareils, mêmes décisions. */
export function modeleSaisie(texte) {
  const { appareils, controles, decisions } = lireFiche(texte);
  return { appareils, controles, decisions };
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
  verifierCles('décisions', Object.keys(fiche.decisions), Object.keys(saisie.decisions ?? {}));
  for (const [nom, valeurs] of [...Object.entries(saisie.controles), ...Object.entries(saisie.appareils)]) {
    verifierCles(`colonnes de « ${nom} »`, fiche.colonnes, Object.keys(valeurs));
  }
  const nettoyer = (v) => String(v).replace(/\s*\|\s*/g, ' / ').replace(/\s+/g, ' ').trim();
  const lignes = texte.split('\n');
  for (const t of tableaux(lignes)) {
    const source = t.entete[0] === 'Information' ? saisie.appareils : t.entete[0] === 'Contrôle' ? saisie.controles : null;
    if (!source) continue;
    for (const { index, cellules: [nom] } of t.lignes) {
      lignes[index] = `| ${[nom, ...fiche.colonnes.map((c) => nettoyer(source[nom][c]))].join(' | ')} |`;
    }
  }
  for (let i = 0; i < lignes.length; i++) {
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

function principal([commande, ...args]) {
  if (commande === 'modele' && args[0]) {
    const json = `${JSON.stringify(modeleSaisie(readFileSync(args[0], 'utf8')), null, 2)}\n`;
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
  if (commande === 'verifier' && args.length) {
    let code = 0;
    for (const f of args) {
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
  console.error('Usage : consigner-recette.mjs modele <fiche.md> [saisie.json] | consigner <fiche.md> <saisie.json> | verifier <fiche.md>…');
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
