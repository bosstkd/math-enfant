// Story #253 : recettes sur appareils réels (docs/preuves/illustrations-recette.md, sons-recette.md). Aucune
// observation n'est faite ici : on vérifie que scripts/consigner-recette.mjs recopie fidèlement une saisie, en déduit le
// statut sans rien juger, refuse une saisie incomplète ou illisible, et que les fiches versionnées sont cohérentes.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DECISION, DETTES_RECETTES, EN_ATTENTE, INFORMATIONS_APPAREIL, OK, bilanFiche, consigner, consignerCampagne, detteResorbee,
  ecartsDettes, ecartsEmulation, ecartsFiche, fichesRecette, fichiersEmulation, fichierCampagne, lireFiche, modeleCampagne, modelesCampagnes, modeleSaisie, statutRecette,
  texteBilan,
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

describe('story #260 : recettes sur appareils réels', () => {
  const registre = lire('docs/05-dette-technique.md');
  const section = (titre) => registre.split(`## ${titre}\n`)[1].split('\n## ')[0];
  const fiche = lire(FICHES[1]);
  const IPHONE = COLONNES[0];
  const ANDROID = COLONNES[2];

  it('fiches découvertes dans docs/preuves (*-recette.md) : les trois fiches, aucune liste à tenir', () => {
    expect(fichesRecette()).toEqual([...FICHES].sort());
  });

  it('modele --colonne : un seul appareil, sans décision ; appareil inconnu refusé', () => {
    const saisie = modeleSaisie(fiche, { colonne: IPHONE });
    expect(saisie.decisions).toBeUndefined();
    for (const v of [...Object.values(saisie.controles), ...Object.values(saisie.appareils)]) expect(Object.keys(v)).toEqual([IPHONE]);
    expect(Object.keys(saisie.controles)).toEqual(Object.keys(lireFiche(fiche).controles));
    expect(() => modeleSaisie(fiche, { colonne: 'Montre' })).toThrow(/appareil inconnu « Montre »/);
  });

  it('consigner appareil par appareil : les autres colonnes et la décision sont gardées, CONFORME à la fin', () => {
    const complete = saisieComplete(fiche);
    const pour = (texte, colonne) => {
      const s = modeleSaisie(texte, { colonne });
      for (const k of ['controles', 'appareils']) for (const nom of Object.keys(s[k])) s[k][nom][colonne] = complete[k][nom][colonne];
      return s;
    };
    let { texte, statut } = consigner(fiche, pour(fiche, IPHONE));
    expect(statut).toBe('EN COURS');
    expect(texte).toContain(`| Modèle | Modèle de test ${IPHONE} | ${EN_ATTENTE} | ${EN_ATTENTE} | ${EN_ATTENTE} |`);
    ({ texte } = consigner(texte, pour(texte, ANDROID)));
    expect(texte).toContain(`| Modèle | Modèle de test ${IPHONE} | ${EN_ATTENTE} | Modèle de test ${ANDROID} | ${EN_ATTENTE} |`);
    for (const c of [COLONNES[1], COLONNES[3]]) ({ texte } = consigner(texte, pour(texte, c)));
    expect(lireFiche(texte).decisions[DECISION]).toBe(EN_ATTENTE);
    ({ texte, statut } = consigner(texte, { ...modeleSaisie(texte), decisions: complete.decisions }));
    expect(statut).toBe('CONFORME');
    expect(texte).toBe(consigner(fiche, complete).texte);
    expect(ecartsFiche(texte)).toEqual([]);
  });

  it('saisie partielle refusée : appareil inconnu, appareils différents d’une ligne à l’autre, aucun appareil', () => {
    const inconnu = modeleSaisie(fiche, { colonne: IPHONE });
    for (const k of ['controles', 'appareils']) for (const v of Object.values(inconnu[k])) v.Montre = OK;
    expect(() => consigner(fiche, inconnu)).toThrow(/inconnu « Montre »/);
    const melange = modeleSaisie(fiche, { colonne: IPHONE });
    Object.values(melange.controles)[1][ANDROID] = OK;
    expect(() => consigner(fiche, melange)).toThrow(/absent « Téléphone Android \(Chrome\) »/);
    const vide = modeleSaisie(fiche, { colonne: IPHONE });
    for (const k of ['controles', 'appareils']) for (const nom of Object.keys(vide[k])) vide[k][nom] = {};
    expect(() => consigner(fiche, vide)).toThrow(/aucun/);
  });

  it('bilan : cases restantes par appareil et informations à décrire, sans rien juger', () => {
    const vierge = bilanFiche(fiche);
    const n = Object.keys(lireFiche(fiche).controles).length;
    expect(vierge.statut).toBe(EN_ATTENTE);
    expect(vierge.appareils[IPHONE]).toEqual({ ok: 0, attente: n, problemes: 0, informationsManquantes: INFORMATIONS_APPAREIL });
    const saisie = saisieComplete(fiche, { cas: EN_ATTENTE });
    Object.values(saisie.controles)[0][IPHONE] = OK;
    Object.values(saisie.controles)[1][IPHONE] = 'PROBLÈME : son absent';
    const b = bilanFiche(consigner(fiche, saisie).texte);
    expect(b.statut).toBe('NON CONFORME');
    expect(b.appareils[IPHONE]).toEqual({ ok: 1, attente: n - 2, problemes: 1, informationsManquantes: [] });
    expect(texteBilan('f.md', fiche)).toContain(`${IPHONE} : 0 OK, ${n} ${EN_ATTENTE}, 0 problème(s), à décrire : Modèle`);
  });

  it('en ligne de commande : bilan et verifier sans argument couvrent toutes les fiches ; --colonne écrit une saisie d’un appareil', () => {
    const script = join(racine, 'scripts/consigner-recette.mjs');
    const lancer = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', cwd: racine });
    const bilan = lancer('bilan');
    expect(bilan.status, bilan.stderr).toBe(0);
    const verifier = lancer('verifier');
    expect(verifier.status, verifier.stderr).toBe(0);
    for (const f of FICHES) {
      expect(bilan.stdout).toContain(`${f} : Statut : ${EN_ATTENTE}`);
      expect(verifier.stdout).toContain(`${f} : cohérente`);
    }
    const modele = lancer('modele', FICHES[2], '--colonne', ANDROID);
    expect(modele.status, modele.stderr).toBe(0);
    expect(JSON.parse(modele.stdout).decisions).toBeUndefined();
    expect(lancer('consigner', FICHES[2], 'x.json', '--colonne', ANDROID).status).toBe(2);
    expect(lancer('modele', FICHES[2], '--colonne').status).toBe(2);
  });

  it('les fiches expliquent la saisie par appareil et le bilan', () => {
    for (const f of FICHES) {
      expect(lire(f), f).toContain(`node scripts/consigner-recette.mjs modele ${f} saisie.json --colonne`);
      expect(lire(f), f).toContain('node scripts/consigner-recette.mjs bilan');
    }
  });

  it('hors connexion : tableau dédié dans la fiche installation (Safari iOS, Chrome Android), message de Pilou, EN ATTENTE', () => {
    const texte = lire('docs/preuves/installation-recette.md');
    const hors = texte.split('## Contrôles hors connexion')[1].split('\n## ')[0];
    const lignes = hors.split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| Contrôle') && !l.startsWith('| ---'));
    expect(lignes.length).toBeGreaterThanOrEqual(7);
    for (const l of lignes) expect(l).toMatch(/^\| Hors connexion/);
    const message = /MESSAGE_HORS_CONNEXION = '([^']+)'/.exec(lire('client/src/logique/mascotte.js'))[1];
    expect(hors).toContain(message);
    for (const motif of ['sans installer', 'plusieurs jours', 'rétabli', 'horsConnexion.pwa.js']) expect(hors, motif).toContain(motif);
    const controles = lireFiche(texte).controles;
    for (const nom of Object.keys(controles).filter((n) => n.startsWith('Hors connexion'))) {
      expect(new Set(Object.values(controles[nom])), nom).toEqual(new Set([EN_ATTENTE]));
    }
  });

  it('registre : six dettes reportées (story #260), toujours ouvertes, fiches EN ATTENTE, jamais de résultat inventé', () => {
    const titres = {
      'Recettes sur appareils réels en attente': 'Recettes sur appareils réels en attente',
      'Hors connexion non constaté sur vrais appareils': 'Hors connexion non constaté sur vrais appareils',
      'Recette des sons sur téléphone et tablette non faite': 'Recette des sons et du bouton son sur téléphone et tablette non faite',
      'Rendu des illustrations non contrôlé sur appareil réel': 'Rendu des illustrations non contrôlé sur appareil réel',
      'Recette des expressions et confettis sur appareils': 'Recette des expressions et confettis sur appareils',
      "Installation de l'application non constatée sur appareil réel": "Installation de l'application non constatée sur appareil réel",
    };
    for (const [titre, ligne] of Object.entries(titres)) {
      expect(registre, ligne).toContain(`| Ouverte | ${ligne}`);
      const texte = section(titre);
      expect(texte, titre).toContain('**Reportée (story #260)**');
      expect(texte, titre).toContain('**Fermeture**');
    }
    for (const f of FICHES) expect(lireFiche(lire(f)).statut, f).toBe(EN_ATTENTE);
  });
});

describe('story #262 : campagne par appareil et dettes liées aux fiches', () => {
  const textes = () => Object.fromEntries(FICHES.map((f) => [f, lire(f)]));
  const parNom = (fiches) => Object.fromEntries(Object.entries(fiches).map(([f, t]) => [f.split('/').pop(), t]));
  const registre = lire('docs/05-dette-technique.md');
  const IPHONE = COLONNES[0];

  /** Campagne fictive d'un appareil (données de test, jamais écrites dans une fiche versionnée). */
  function campagneRemplie(fiches, colonne, valeur = () => OK) {
    const c = modeleCampagne(fiches, colonne);
    for (const info of Object.keys(c.appareil)) c.appareil[info] = `${info} de test`;
    for (const [chemin, { controles }] of Object.entries(c.fiches)) for (const nom of Object.keys(controles)) controles[nom] = valeur(chemin, nom);
    return c;
  }

  /** Les quatre appareils consignés (OK partout), décisions éventuellement VALIDÉES. */
  function toutConsigne(valider = true) {
    let fiches = textes();
    for (const colonne of COLONNES) {
      fiches = Object.fromEntries(Object.entries(consignerCampagne(fiches, campagneRemplie(fiches, colonne))).map(([f, r]) => [f, r.texte]));
    }
    if (!valider) return fiches;
    return Object.fromEntries(
      Object.entries(fiches).map(([f, t]) => {
        const s = modeleSaisie(t);
        for (const d of Object.keys(s.decisions)) s.decisions[d] = d === DECISION ? 'VALIDÉE' : 'date et participants de test';
        return [f, consigner(t, s).texte];
      }),
    );
  }

  it('campagne : un appareil, décrit une fois, avec les contrôles de chaque fiche, sans décision', () => {
    const c = modeleCampagne(textes(), IPHONE);
    expect(c.colonne).toBe(IPHONE);
    expect(Object.keys(c.appareil)).toEqual(INFORMATIONS_APPAREIL);
    expect(Object.keys(c.fiches)).toEqual(FICHES);
    for (const f of FICHES) expect(Object.keys(c.fiches[f].controles)).toEqual(Object.keys(lireFiche(lire(f)).controles));
    expect(JSON.stringify(c)).not.toContain(DECISION);
    expect(() => modeleCampagne(textes(), 'Ordinateur')).toThrow(/appareil inconnu/);
  });

  it('consigner-campagne : toutes les fiches reçoivent l’appareil, autres colonnes gardées, EN COURS', () => {
    const resultats = consignerCampagne(textes(), campagneRemplie(textes(), IPHONE));
    for (const f of FICHES) {
      expect(resultats[f].statut, f).toBe('EN COURS');
      const fiche = lireFiche(resultats[f].texte);
      expect(fiche.appareils.Modèle[IPHONE]).toBe('Modèle de test');
      for (const v of Object.values(fiche.controles)) expect(v).toEqual({ ...Object.fromEntries(COLONNES.map((c) => [c, EN_ATTENTE])), [IPHONE]: OK });
      expect(fiche.decisions[DECISION]).toBe(EN_ATTENTE);
      expect(ecartsFiche(resultats[f].texte).filter((e) => !e.startsWith('Statut'))).toEqual([]);
    }
  });

  it('consigner-campagne : tout ou rien (fiche absente, contrôle illisible, appareil inconnu) — aucune fiche modifiée', () => {
    const fiches = textes();
    const sansFiche = campagneRemplie(fiches, IPHONE);
    delete sansFiche.fiches[FICHES[1]];
    expect(() => consignerCampagne(fiches, sansFiche)).toThrow(/absente/);
    const illisible = campagneRemplie(fiches, IPHONE, (f) => (f === FICHES[2] ? 'peut-être' : OK));
    expect(() => consignerCampagne(fiches, illisible)).toThrow(new RegExp(FICHES[2].replace('.', '\\.')));
    const inconnu = campagneRemplie(fiches, IPHONE);
    inconnu.colonne = 'Ordinateur';
    expect(() => consignerCampagne(fiches, inconnu)).toThrow(/appareil inconnu/);
    expect(() => consignerCampagne(fiches, {})).toThrow(/colonne, appareil et fiches/);
    expect(fiches).toEqual(textes());
  });

  it('dettes : les six dettes de recette sont liées à leurs fiches et à des contrôles existants', () => {
    expect(DETTES_RECETTES).toHaveLength(6);
    const fiches = parNom(textes());
    for (const d of DETTES_RECETTES) {
      expect(registre, d.titre).toContain(`| Ouverte | ${d.titre}`);
      for (const f of d.fiches) expect(detteResorbee(d, fiches[f]).controles, `${d.titre} / ${f}`).toBeGreaterThan(0);
    }
    const confettis = DETTES_RECETTES.find((d) => d.titre.includes('confettis'));
    expect(detteResorbee(confettis, fiches['sons-recette.md']).controles).toBe(3);
  });

  it('dettes : registre versionné cohérent — fiches EN ATTENTE, les six dettes restent ouvertes', () => {
    expect(ecartsDettes(registre, parNom(textes()))).toEqual([]);
    for (const d of DETTES_RECETTES) expect(registre).toContain(`| Ouverte | ${d.titre}`);
    for (const f of FICHES) expect(lireFiche(lire(f)).statut).toBe(EN_ATTENTE);
  });

  it('dettes : une seule colonne consignée ne résorbe rien ; tout OK + VALIDÉE → dettes à fermer au registre', () => {
    const unAppareil = parNom(
      Object.fromEntries(Object.entries(consignerCampagne(textes(), campagneRemplie(textes(), IPHONE))).map(([f, r]) => [f, r.texte])),
    );
    expect(ecartsDettes(registre, unAppareil)).toEqual([]);
    const sansDecision = parNom(toutConsigne(false));
    // Contrôles tous OK mais décisions de l'équipe absentes : seules les dettes portant sur des lignes précises sont résorbées.
    expect(ecartsDettes(registre, sansDecision).map((e) => e.split(' »')[0])).toEqual([
      '« Hors connexion non constaté sur vrais appareils',
      '« Recette des expressions et confettis sur appareils',
    ]);
    const conforme = parNom(toutConsigne());
    expect(ecartsDettes(registre, conforme)).toHaveLength(6);
    const ferme = registre.replace(/^\| Ouverte \| /gm, '| Fermée | ');
    expect(ecartsDettes(ferme, conforme)).toEqual([]);
    expect(ecartsDettes(ferme, parNom(textes()))).toHaveLength(6);
    expect(ecartsDettes(ferme, parNom(textes()))[0]).toContain('à garder « Ouverte »');
  });

  it('en ligne de commande : campagne, consigner-campagne (fiches réelles intactes en cas de refus), dettes', () => {
    const d = mkdtempSync(join(tmpdir(), 'campagne-'));
    try {
      const script = join(racine, 'scripts/consigner-recette.mjs');
      const lancer = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', cwd: racine });
      const fichier = join(d, 'campagne.json');
      expect(lancer('campagne', IPHONE, fichier).status).toBe(0);
      expect(JSON.parse(readFileSync(fichier, 'utf8')).colonne).toBe(IPHONE);
      const c = JSON.parse(readFileSync(fichier, 'utf8'));
      c.fiches[FICHES[0]].controles[Object.keys(c.fiches[FICHES[0]].controles)[0]] = 'bof';
      writeFileSync(fichier, JSON.stringify(c));
      const avant = textes();
      const refus = lancer('consigner-campagne', fichier);
      expect(refus.status).toBe(1);
      expect(refus.stderr).toMatch(/^ÉCHEC : docs\/preuves\/illustrations-recette\.md/);
      expect(textes()).toEqual(avant);
      const dettes = lancer('dettes');
      expect(dettes.status, dettes.stderr).toBe(0);
      for (const dette of DETTES_RECETTES) expect(dettes.stdout).toContain(`${dette.titre} : ouverte`);
      const registreFerme = join(d, 'registre.md');
      writeFileSync(registreFerme, registre.replace(/^\| Ouverte \| /gm, '| Fermée | '));
      const ecart = lancer('dettes', registreFerme);
      expect(ecart.status).toBe(1);
      expect(ecart.stderr).toContain('à garder « Ouverte »');
      expect(lancer('campagne').status).toBe(2);
    } finally {
      rmSync(d, { recursive: true, force: true });
    }
  });

  it('documentation : fiches, registre et devpilot-verify citent la campagne et le contrôle des dettes', () => {
    for (const f of FICHES) expect(lire(f), f).toContain('node scripts/consigner-recette.mjs campagne');
    for (const d of DETTES_RECETTES) {
      const section = registre.split('\n## ').find((s) => s.startsWith(d.titre.replace(' et du bouton son', '').replace(/ \(.*$/, '')));
      expect(section, d.titre).toContain('**Reportée (story #262)**');
    }
    expect(lire('devpilot-verify.sh')).toContain('node scripts/consigner-recette.mjs dettes');
  });
});

describe('story #298 : campagnes des quatre appareils en une commande', () => {
  const textes = () => Object.fromEntries(FICHES.map((f) => [f, lire(f)]));

  it('une campagne par appareil (iPhone, iPad, téléphone et tablette Android), chacune couvrant les trois fiches', () => {
    const campagnes = modelesCampagnes(textes());
    expect(Object.keys(campagnes)).toEqual(COLONNES);
    for (const [colonne, c] of Object.entries(campagnes)) {
      expect(c).toEqual(modeleCampagne(textes(), colonne));
      expect(Object.keys(c.fiches)).toEqual(FICHES);
    }
    expect(COLONNES.map(fichierCampagne)).toEqual([
      'campagne-iphone-safari.json',
      'campagne-ipad-safari.json',
      'campagne-telephone-android-chrome.json',
      'campagne-tablette-android-chrome.json',
    ]);
  });

  it('en ligne de commande : « campagnes <dossier> » écrit les quatre fichiers ; consignés OK, les fiches passent EN COURS (décision de l’équipe attendue)', () => {
    const d = mkdtempSync(join(tmpdir(), 'campagnes-'));
    try {
      const r = spawnSync(process.execPath, [join(racine, 'scripts/consigner-recette.mjs'), 'campagnes', d], { encoding: 'utf8', cwd: racine });
      expect(r.status, r.stderr).toBe(0);
      let fiches = textes();
      for (const colonne of COLONNES) {
        const c = JSON.parse(readFileSync(join(d, fichierCampagne(colonne)), 'utf8'));
        expect(c.colonne).toBe(colonne);
        for (const info of Object.keys(c.appareil)) c.appareil[info] = `${info} de test`;
        for (const { controles } of Object.values(c.fiches)) for (const nom of Object.keys(controles)) controles[nom] = OK;
        fiches = Object.fromEntries(Object.entries(consignerCampagne(fiches, c)).map(([f, x]) => [f, x.texte]));
      }
      for (const f of FICHES) expect(lireFiche(fiches[f]).statut, f).toBe('EN COURS');
    } finally {
      rmSync(d, { recursive: true, force: true });
    }
  });

  it('registre : les trois dettes de recette restent « Ouverte » (aucun appareil réel, rien d’inventé), reportées par la story #298', () => {
    const registre = lire('docs/05-dette-technique.md');
    for (const titre of ['Recettes sur appareils réels en attente', 'Hors connexion non constaté sur vrais appareils', 'Recette des sons et du bouton son sur téléphone et tablette non faite']) {
      expect(registre, titre).toContain(`| Ouverte | ${titre}`);
      const section = registre.split('\n## ').find((x) => x.startsWith(titre.replace(' et du bouton son', '')));
      expect(section, titre).toContain('**Reportée (story #298)**');
    }
    for (const f of FICHES) expect(lireFiche(lire(f)).statut, f).toBe(EN_ATTENTE);
    expect(lire('docs/preuves/installation-recette.md')).toContain('node scripts/consigner-recette.mjs campagnes');
  });
});

describe('story #299 : dettes de recette vérifiées en émulation seulement, toujours ouvertes', () => {
  const lireOuNull = (f) => (existsSync(join(racine, f)) ? lire(f) : null);
  const parNom = (fiches) => Object.fromEntries(Object.entries(fiches).map(([f, t]) => [f.split('/').pop(), t]));
  const section = (titre) => lire('docs/05-dette-technique.md').split('\n## ').find((x) => x.startsWith(titre.replace(' et du bouton son', '')));

  it('chaque dette de recette a ses preuves d’émulation, présentes et qui contrôlent encore ce qu’elles disent', () => {
    for (const d of DETTES_RECETTES) expect(d.emulation.length, d.titre).toBeGreaterThan(0);
    expect(ecartsEmulation(lireOuNull)).toEqual([]);
    const titre = (debut) => DETTES_RECETTES.find((d) => d.titre.startsWith(debut));
    expect(fichiersEmulation(titre('Rendu des illustrations'))).toEqual(['client/e2e/appareils.e2e.js']);
    expect(fichiersEmulation(titre('Recette des expressions'))).toEqual(['client/e2e/appareils.e2e.js']);
    expect(fichiersEmulation(titre("Installation de l'application"))).toEqual(['client/e2e/application.pwa.js']);
  });

  it('preuve disparue ou devenue muette → écart nommé (le contrôle « dettes » échoue)', () => {
    const sansFichier = ecartsEmulation((f) => (f.endsWith('application.pwa.js') ? null : lireOuNull(f)));
    expect(sansFichier.join('\n')).toMatch(/Installation de l'application .*application\.pwa\.js introuvable/);
    const sansConfettis = ecartsEmulation((f) => (f.endsWith('appareils.e2e.js') ? lire(f).replaceAll('celebration__confetti', 'x') : lireOuNull(f)));
    expect(sansConfettis.some((e) => e.includes('Recette des expressions et confettis') && e.includes('celebration__confetti'))).toBe(true);
    expect(sansConfettis.some((e) => e.includes('Rendu des illustrations'))).toBe(false);
  });

  it('« dettes » en ligne de commande : chaque dette ouverte, « vérifiée en émulation seulement » avec ses fichiers', () => {
    const r = spawnSync(process.execPath, [join(racine, 'scripts/consigner-recette.mjs'), 'dettes'], { encoding: 'utf8', cwd: racine });
    expect(r.status, r.stderr).toBe(0);
    for (const d of DETTES_RECETTES) {
      expect(r.stdout).toContain(`${d.titre} : ouverte (contrôles à faire sur appareils réels ; vérifiée en émulation seulement : ${fichiersEmulation(d).join(', ')})`);
    }
  });

  it('registre : illustrations (relecture graphique comprise), Pilou/confettis/mouvement réduit et installation restent EN ATTENTE, reportées par la story #299', () => {
    const registre = lire('docs/05-dette-technique.md');
    for (const titre of ['Rendu des illustrations non contrôlé sur appareil réel', 'Recette des expressions et confettis sur appareils', "Installation de l'application non constatée sur appareil réel"]) {
      expect(registre, titre).toContain(`| Ouverte | ${titre}`);
      expect(section(titre), titre).toContain('**Reportée (story #299)**');
    }
    const fiches = parNom(Object.fromEntries(FICHES.map((f) => [f, lire(f)])));
    // illustrations : toute la fiche, relecture graphique de l'équipe comprise
    expect(lireFiche(fiches['illustrations-recette.md']).statut).toBe(EN_ATTENTE);
    expect(lire('docs/preuves/illustrations-recette.md')).toMatch(/[Rr]electure graphique/);
    // Pilou, confettis, mouvement réduit : les trois lignes, aucune case remplie
    const confettis = DETTES_RECETTES.find((d) => d.titre.includes('confettis'));
    const sons = lireFiche(fiches['sons-recette.md']);
    const lignes = Object.keys(sons.controles).filter((n) => confettis.controle.test(n));
    expect(lignes).toHaveLength(3);
    for (const n of lignes) for (const v of Object.values(sons.controles[n])) expect(v, n).toBe(EN_ATTENTE);
    expect(lireFiche(fiches['installation-recette.md']).statut).toBe(EN_ATTENTE);
  });
});
