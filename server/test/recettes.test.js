// Story #253 : recettes sur appareils réels (docs/preuves/illustrations-recette.md, sons-recette.md). Aucune
// observation n'est faite ici : on vérifie que scripts/consigner-recette.mjs recopie fidèlement une saisie, en déduit le
// statut sans rien juger, refuse une saisie incomplète ou illisible, et que les fiches versionnées sont cohérentes.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DECISION, EN_ATTENTE, INFORMATIONS_APPAREIL, OK, consigner, ecartsFiche, lireFiche, modeleSaisie, statutRecette,
} from '../../scripts/consigner-recette.mjs';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FICHES = ['docs/preuves/illustrations-recette.md', 'docs/preuves/sons-recette.md', 'docs/preuves/installation-recette.md'];
const lire = (f) => readFileSync(join(racine, f), 'utf8');
const COLONNES = ['iPhone (Safari)', 'iPad (Safari)', 'Téléphone Android (Chrome)', 'Tablette Android (Chrome)'];

/** Saisie complète fictive (données de test, jamais écrites dans une fiche versionnée). */
function saisieComplete(fiche, { cas = OK, decision = 'VALIDÉE' } = {}) {
  const saisie = modeleSaisie(fiche);
  for (const valeurs of Object.values(saisie.controles)) for (const c of COLONNES) valeurs[c] = cas;
  for (const [info, valeurs] of Object.entries(saisie.appareils)) for (const c of COLONNES) valeurs[c] = `${info} de test ${c}`;
  saisie.decisions[DECISION] = decision;
  saisie.decisions['Date et participants'] = 'date et participants de test';
  return saisie;
}

describe.each(FICHES)('%s : fiche versionnée', (f) => {
  it('cohérente : cases lisibles, statut écrit = statut déduit des cases', () => {
    expect(ecartsFiche(lire(f))).toEqual([]);
  });

  it('mêmes appareils dans chaque tableau, appareils décrits par modèle, système, navigateur, date et testeur', () => {
    const fiche = lireFiche(lire(f));
    expect(fiche.colonnes).toEqual(COLONNES);
    expect(Object.keys(fiche.appareils)).toEqual(INFORMATIONS_APPAREIL);
    expect(Object.keys(fiche.controles).length).toBeGreaterThanOrEqual(8);
  });

  it('jamais de résultat inventé : EN ATTENTE ⇒ aucune case, aucun appareil ni décision remplis', () => {
    const fiche = lireFiche(lire(f));
    if (fiche.statut === EN_ATTENTE) {
      const valeurs = [...Object.values(fiche.controles), ...Object.values(fiche.appareils)].flatMap((v) => Object.values(v));
      expect(new Set([...valeurs, ...Object.values(fiche.decisions)])).toEqual(new Set([EN_ATTENTE]));
    }
  });

  it('mode d’emploi : la fiche cite les trois commandes du script', () => {
    const texte = lire(f);
    for (const commande of ['modele', 'consigner', 'verifier']) expect(texte).toContain(`node scripts/consigner-recette.mjs ${commande} ${f}`);
  });
});

describe('consigner-recette.mjs : statut déduit des cases', () => {
  const fiche = lire(FICHES[1]);

  it('saisie vierge recopiée : fiche identique, EN ATTENTE', () => {
    expect(consigner(fiche, modeleSaisie(fiche))).toEqual({ texte: fiche, statut: EN_ATTENTE });
  });

  it('toutes les cases OK, appareils décrits, décision VALIDÉE → CONFORME (et cohérente)', () => {
    const { texte, statut } = consigner(fiche, saisieComplete(fiche));
    expect(statut).toBe('CONFORME');
    expect(texte).toMatch(/^Statut : CONFORME$/m);
    expect(ecartsFiche(texte)).toEqual([]);
    expect(texte).toContain('| Modèle | Modèle de test iPhone (Safari) |');
    expect(texte).toContain(`- ${DECISION} : VALIDÉE`);
    // hors statut, l'introduction de la fiche est inchangée
    const introduction = (t) => t.split('## Appareils')[0].replace(/^Statut : .+$/m, '');
    expect(introduction(texte)).toBe(introduction(fiche));
  });

  it('un seul problème observé → NON CONFORME, le problème est recopié tel quel', () => {
    const saisie = saisieComplete(fiche);
    const [premier] = Object.keys(saisie.controles);
    saisie.controles[premier]['iPad (Safari)'] = 'PROBLÈME : son coupé | après verrouillage';
    const { texte, statut } = consigner(fiche, saisie);
    expect(statut).toBe('NON CONFORME');
    expect(texte).toContain('PROBLÈME : son coupé / après verrouillage'); // « | » neutralisé : tableau intact
    expect(ecartsFiche(texte)).toEqual([]);
  });

  it('décision REFUSÉE → NON CONFORME ; une case encore EN ATTENTE → EN COURS ; appareil non décrit → EN COURS', () => {
    expect(consigner(fiche, saisieComplete(fiche, { decision: 'REFUSÉE : son « à revoir » trop sec' })).statut).toBe('NON CONFORME');
    const partielle = saisieComplete(fiche);
    Object.values(partielle.controles)[0]['iPhone (Safari)'] = EN_ATTENTE;
    expect(consigner(fiche, partielle).statut).toBe('EN COURS');
    const sansAppareil = saisieComplete(fiche);
    sansAppareil.appareils.Testeur['Tablette Android (Chrome)'] = EN_ATTENTE;
    expect(consigner(fiche, sansAppareil).statut).toBe('EN COURS');
    const sansDecision = saisieComplete(fiche, { decision: EN_ATTENTE });
    expect(consigner(fiche, sansDecision).statut).toBe('EN COURS');
  });

  it('saisie refusée : case illisible, contrôle inconnu ou absent, colonne absente, décision illisible', () => {
    const illisible = saisieComplete(fiche);
    Object.values(illisible.controles)[0]['iPhone (Safari)'] = 'bien';
    expect(() => consigner(fiche, illisible)).toThrow(/« bien »/);
    const inconnu = saisieComplete(fiche);
    inconnu.controles['Contrôle inventé'] = Object.fromEntries(COLONNES.map((c) => [c, OK]));
    expect(() => consigner(fiche, inconnu)).toThrow(/inconnu « Contrôle inventé »/);
    const absent = saisieComplete(fiche);
    delete absent.controles[Object.keys(absent.controles)[0]];
    expect(() => consigner(fiche, absent)).toThrow(/absent/);
    const colonne = saisieComplete(fiche);
    delete Object.values(colonne.controles)[0]['iPad (Safari)'];
    expect(() => consigner(fiche, colonne)).toThrow(/absent « iPad \(Safari\) »/);
    expect(() => consigner(fiche, saisieComplete(fiche, { decision: 'oui' }))).toThrow(/« oui »/);
    expect(() => consigner(fiche, saisieComplete(fiche, { cas: 'PROBLÈME : ' }))).toThrow(/PROBLÈME/);
  });

  it('statut écrit à la main sans les cases → incohérence signalée', () => {
    expect(ecartsFiche(fiche.replace('Statut : EN ATTENTE', 'Statut : CONFORME'))).toEqual(["Statut : « CONFORME » écrit, « EN ATTENTE » d'après les cases"]);
    expect(statutRecette(lireFiche(fiche))).toBe(EN_ATTENTE);
  });
});

describe('consigner-recette.mjs en ligne de commande', () => {
  const dossiers = [];
  afterEach(() => dossiers.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));
  const script = join(racine, 'scripts/consigner-recette.mjs');
  const lancer = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

  it('modele → consigner → verifier sur une copie de la fiche ; fiche incohérente → code 1 ; usage → code 2', () => {
    const d = mkdtempSync(join(tmpdir(), 'recette-'));
    dossiers.push(d);
    const fiche = join(d, 'fiche.md');
    const saisie = join(d, 'saisie.json');
    writeFileSync(fiche, lire(FICHES[0]));
    expect(lancer('modele', fiche, saisie).status).toBe(0);
    const json = JSON.parse(readFileSync(saisie, 'utf8'));
    writeFileSync(saisie, JSON.stringify(saisieComplete(lire(FICHES[0]), {}), null, 2));
    expect(Object.keys(json.controles)).toEqual(Object.keys(lireFiche(lire(FICHES[0])).controles));
    const r = lancer('consigner', fiche, saisie);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain('Statut : CONFORME');
    expect(lancer('verifier', fiche).status).toBe(0);
    writeFileSync(fiche, readFileSync(fiche, 'utf8').replace('Statut : CONFORME', 'Statut : EN ATTENTE'));
    const incoherente = lancer('verifier', fiche);
    expect(incoherente.status).toBe(1);
    expect(incoherente.stderr).toContain("« CONFORME » d'après les cases");
    expect(lancer().status).toBe(2);
    const refus = lancer('consigner', fiche, join(d, 'absente.json'));
    expect(refus.status).toBe(1);
    expect(refus.stderr).toMatch(/^ÉCHEC : /);
  });
});

describe('registre de la dette (story #253)', () => {
  const registre = lire('docs/05-dette-technique.md');
  it('deux dettes fermées ; recettes appareils réduites mais toujours ouvertes, fiches EN ATTENTE', () => {
    const fermees = registre.slice(registre.indexOf('## Dettes fermées par la story #253'), registre.indexOf('## Dettes fermées par la story #242'));
    for (const titre of ['Tests de scripts bash sensibles à la charge', 'Hors connexion vérifié sous Chromium seulement']) {
      expect(fermees, titre).toContain(`**${titre}**`);
      expect(registre, titre).not.toContain(`| Ouverte | ${titre}`);
    }
    for (const titre of ['Recette des sons sur téléphone et tablette non faite', 'Rendu des illustrations non contrôlé sur appareil réel', 'Recette des expressions et confettis sur appareils']) {
      expect(registre.split(`## ${titre}`)[1].split('\n## ')[0], titre).toContain('**Réduit (story #253)**');
    }
    for (const f of FICHES) expect(lire(f), f).toMatch(/^Statut : EN ATTENTE$/m);
  });
});

describe('story #247 : six dettes', () => {
  const registre = lire('docs/05-dette-technique.md');
  const section = (titre) => registre.split(`## ${titre}`)[1].split('\n## ')[0];
  const sons = lireFiche(lire('docs/preuves/sons-recette.md'));
  const lignesSons = Object.keys(sons.controles);

  it('chaque son de l’application (SONS) a sa ligne dans la recette des sons, `saut` compris, toujours EN ATTENTE', () => {
    const source = lire('client/src/logique/sons.js');
    const SONS = JSON.parse(/export const SONS = (\[[^\]]*\]);/.exec(source)[1].replaceAll("'", '"'));
    expect(SONS).toContain('saut');
    for (const son of SONS) expect(lignesSons.some((l) => l.includes(`(son \`${son}\``)), son).toBe(true);
    const sauts = lignesSons.filter((l) => l.includes('(son `saut`)'));
    expect(sauts.length).toBeGreaterThanOrEqual(2); // saut animé + « Un saut » en mouvement réduit
    for (const l of sauts) expect(new Set(Object.values(sons.controles[l]))).toEqual(new Set([EN_ATTENTE]));
    expect(sons.statut).toBe(EN_ATTENTE);
  });

  it('expressions et confettis : vérifiés sur les quatre gabarits émulés, lignes Pilou/confettis/mouvement réduit EN ATTENTE', () => {
    const gabarits = lire('client/e2e/gabarits.js');
    const descripteurs = [...gabarits.matchAll(/^ {2}(?:'[^']+'|\w+): '([^']+)',$/gm)].map((m) => m[1]);
    expect(descripteurs).toEqual(['iPhone 13', 'iPad (gen 7)', 'Pixel 7', 'Galaxy Tab S4']);
    const texte = lire('docs/preuves/sons-recette.md');
    for (const d of ['iPhone 13', 'iPad', 'Pixel 7', 'Galaxy Tab S4']) expect(texte, d).toContain(d);
    for (const debut of ['Pilou : expression', 'Confettis', 'Réduire les animations']) {
      const ligne = lignesSons.find((l) => l.startsWith(debut));
      expect(ligne, debut).toBeTruthy();
      expect(new Set(Object.values(sons.controles[ligne])), debut).toEqual(new Set([EN_ATTENTE]));
    }
    expect(section('Recette des expressions et confettis sur appareils')).toContain('**Reportée (story #247)**');
  });

  it('illustrations : iPhone, iPad, Android et relecture graphique de l’équipe, un contrôle par écran capturé, EN ATTENTE', () => {
    const fiche = lireFiche(lire('docs/preuves/illustrations-recette.md'));
    expect(fiche.colonnes.filter((c) => /iPhone|iPad|Android/.test(c))).toHaveLength(4);
    expect(fiche.decisions[DECISION]).toBe(EN_ATTENTE);
    expect(lire('docs/preuves/illustrations-recette.md')).toContain("## Relecture graphique par l'équipe");
    const controles = Object.keys(fiche.controles).join('\n');
    for (const ecran of ['Carte d\'aventure', 'Album', 'Dizaines', 'Boutique']) expect(controles, ecran).toContain(ecran);
    expect(fiche.statut).toBe(EN_ATTENTE);
    expect(section('Rendu des illustrations non contrôlé sur appareil réel')).toContain('**Reportée (story #247)**');
  });

  it('installation : fiche Safari iOS, Chrome Android et icône maskable EN ATTENTE, inscrite au registre', () => {
    const texte = lire('docs/preuves/installation-recette.md');
    const fiche = lireFiche(texte);
    const controles = Object.keys(fiche.controles).join('\n');
    for (const motif of [/Safari/, /Chrome Android/, /maskable/, /plein écran/, /Mettre à jour/]) expect(controles).toMatch(motif);
    expect(fiche.statut).toBe(EN_ATTENTE);
    expect(registre).toContain("| Ouverte | Installation de l'application non constatée sur appareil réel (iOS, Android) |");
    const installation = section("Installation de l'application non constatée sur appareil réel");
    expect(installation).toContain('**Réduit (story #247)**');
    expect(installation).toContain('docs/preuves/installation-recette.md');
    expect(installation).toContain('Chromium de bureau');
    expect(lire('docs/README.md')).toContain('preuves/installation-recette.md');
  });

  it('Docker réel : dette ouverte, à confirmer par les jobs CI tests et compose-devpilot (qui lit les en-têtes nginx)', () => {
    expect(registre).toContain("| Ouverte | Docker réel non exécuté pour l'application installable |");
    const docker = section("Docker réel non exécuté pour l'application installable");
    for (const motif of ['`tests`', '`compose-devpilot`', 'manifest+json', 'no-cache', '**Fermeture**']) expect(docker, motif).toContain(motif);
    const ci = lire('.github/workflows/ci.yml');
    expect(ci).toMatch(/^ {2}tests:\n/m);
    expect(ci).toMatch(/^ {2}compose-devpilot:\n/m);
    const script = lire('scripts/verifier-compose-devpilot.sh');
    expect(script).toContain('entetes_web /manifest.webmanifest');
    expect(script).toContain('entetes_web /sw.js');
  });

  it('mise à jour différée : dette fermée, proposée au parent (sans skipWaiting forcé)', () => {
    const fermees = registre.slice(registre.indexOf('## Dettes fermées par la story #247'), registre.indexOf('## Dettes fermées par la story #253'));
    expect(fermees).toContain('**Mise à jour de l\'application différée**');
    expect(registre).not.toMatch(/\| Ouverte \| Mise à jour de l'application différée/);
    expect(lire('client/pwa.js')).toMatch(/skipWaiting: false/);
    expect(lire('client/src/pages/ModeParent.jsx')).toContain('<MiseAJourApplication />');
  });
});
