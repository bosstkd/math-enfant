// Une seule version MongoDB, 4.4.29, dans tout le dépôt (story #215) : Dockerfile, fichiers Compose, workflows,
// scripts, README, docs, code et verrous npm. Toute référence à une image mongo d'un autre tag, au shell moderne
// (mongosh), à la Stable API (serverApi), à une autre version de MongoDB ou à une fonctionnalité de MongoDB 5.0+
// (story #216 : collections time series, index cluster…) fait échouer ce test, qui cite le fichier et la ligne en
// cause. Opérateurs : liste fermée OPERATEURS_ADMIS sur tout le JavaScript du dépôt (compatibiliteMongo.test.js). Les motifs interdits ne figurent que dans ce fichier et referencesMongo.js (exclus).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FICHIERS_EXCLUS, LIGNES_ADMISES, VERSION_MONGO, ligneAdmise, majeure, majeureImageRecente, fichiersDuDepot, racine, rechercherDansDepot, referencesInterdites } from './referencesMongo.js';
import { versionMongoProduction } from './versionMongo.js';

const motifs = (ligne) => referencesInterdites(ligne).map((r) => r.extrait);

describe('Références MongoDB interdites (détecteur)', () => {
  it.each([
    ['FROM mongo:8', ['mongo:8']],
    ['    image: mongo:4.4', ['mongo:4.4']],
    ['image: "mongo:latest"', ['mongo:latest']],
    ['test: ["CMD", "mongosh", "--quiet"]', ['mongosh']],
    ['new MongoClient(uri, { serverApi: { version: "1" } })', ['serverApi']],
    ['avec la Stable API de MongoDB', ['Stable API']],
    ['export MONGOMS_VERSION=7.0.14', ['MONGOMS_VERSION=7.0.14']],
    ['MONGOMS_VERSION: "6.0.1"', ['MONGOMS_VERSION: "6.0.1']],
    ['contre une vraie base MongoDB 8', ['MongoDB 8']],
    ['mongod 5.0 exige AVX', ['mongod 5.0']],
    ['mongodb-linux-x86_64-ubuntu2004-4.4.28.tgz', ['mongodb-linux-x86_64-ubuntu2004-4.4.28']],
    // Fonctionnalités réservées à MongoDB 5.0 et plus (story #216).
    ["db.createCollection('mesures', { timeseries: { timeField: 'le' } })", ['timeseries']],
    ['collection de type time series', ['time series']],
    ["{ clusteredIndex: { key: { _id: 1 }, unique: true } }", ['clusteredIndex']],
    ["{ changeStreamPreAndPostImages: { enabled: true } }", ['changeStreamPreAndPostImages']],
    ["{ $in: ['admin', '$$USER_ROLES.role'] }", ['$$USER_ROLES']],
  ])('signale « %s »', (ligne, attendus) => {
    expect(motifs(ligne)).toEqual(attendus);
  });

  it.each([
    'FROM mongo:4.4.29',
    'test: ["CMD", "mongo", "--quiet", "--eval", "db.adminCommand(\'ping\')"]',
    'MONGODB_URI=mongodb://mongo:27017/maths-en-jouant',
    'hôte après identifiants : @mongo:27017/?authSource=admin',
    'image mongo:4.4.29.',
    'export MONGOMS_VERSION=4.4.29',
    'MongoDB 4.4 en fin de vie, conteneur mongo 4.4, MongoDB 4.4.29',
    'mongodb-linux-x86_64-ubuntu2004-4.4.29',
    '"mongodb": "^7.10.0", "node_modules/mongodb": { "version": "7.10.0" }, mongodb-7.10.0.tgz',
    'mongodb-memory-server-core 12, les-maths-en-jouant-mongo-1 Up, MongoDB 27017',
    'expect(MONGOMS_VERSION:-)',
  ])('admet « %s »', (ligne) => {
    expect(motifs(ligne)).toEqual([]);
  });

  it('cite le fichier et la ligne en cause', () => {
    const contenus = { 'a/Dockerfile': 'FROM node\nFROM mongo:8\n', 'b.yml': 'ok\n', 'c.bin': Buffer.from([0, 1, 2]) };
    const resultats = rechercherDansDepot(Object.keys(contenus), (f) => Buffer.from(contenus[f]));
    expect(resultats).toEqual(['a/Dockerfile:2 : image mongo:8 (seule mongo:4.4.29 est admise) — « mongo:8 »']);
  });
});

describe('Exception unique : image de la version 8 qui écrit le volume incompatible (story #226)', () => {
  const IMAGE = 'mongo:8.0.40@sha256:' + 'a'.repeat(64);
  it('admise seulement sur la ligne exacte du script de preuve de la sonde', () => {
    const contenus = {
      'scripts/preuve-sonde-volume.sh': `IMAGE_MONGO_RECENTE=${IMAGE}\ndocker run mongo:8.0.40\n`,
      'scripts/autre.sh': `IMAGE_MONGO_RECENTE=${IMAGE}\n`,
    };
    const resultats = rechercherDansDepot(Object.keys(contenus), (f) => Buffer.from(contenus[f]));
    expect(resultats.map((r) => r.split(' : ')[0])).toEqual(['scripts/preuve-sonde-volume.sh:2', 'scripts/autre.sh:1']);
  });

  it('présente une seule fois dans le dépôt, figée par digest', () => {
    const lignes = readFileSync(join(racine, LIGNES_ADMISES[0].fichier), 'utf8').split('\n').filter((l) => LIGNES_ADMISES[0].ligne.test(l));
    expect(LIGNES_ADMISES).toHaveLength(1);
    expect(lignes).toHaveLength(1);
  });

  // Story #227 : l'exception se contrôle elle-même, plus de version écrite en dur dans le détecteur.
  it('admise seulement si sa majeure dépasse celle de la production (sinon signalée comme toute autre image)', () => {
    const f = 'scripts/preuve-sonde-volume.sh';
    const ligne = (tag) => `IMAGE_MONGO_RECENTE=mongo:${tag}@sha256:${'b'.repeat(64)}`;
    expect(ligneAdmise(f, ligne('8.0.40'))).toBe(true);
    expect(ligneAdmise(f, ligne('9.1.2'))).toBe(true); // nouvelle version récente : aucune retouche du détecteur
    expect(ligneAdmise(f, ligne('4.4.28'))).toBe(false); // même majeure que la production
    expect(ligneAdmise(f, ligne('3.6.23'))).toBe(false); // plus ancienne
    expect(ligneAdmise(f, ligne('8.0'))).toBe(false); // tag incomplet
    expect(ligneAdmise(f, `IMAGE_MONGO_RECENTE=mongo:8.0.40`)).toBe(false); // sans digest
    // Production montée en 8 : l'image de la version 8 n'est plus « récente » et redevient interdite.
    expect(ligneAdmise(f, ligne('8.0.40'), '8.0.12')).toBe(false);
    expect(ligneAdmise(f, ligne('9.0.1'), '8.0.12')).toBe(true);
    const contenus = { [f]: `${ligne('4.4.28')}\n` };
    expect(rechercherDansDepot([f], (x) => Buffer.from(contenus[x]))).toEqual([`${f}:1 : image mongo:4.4.28 (seule mongo:${VERSION_MONGO} est admise) — « mongo:4.4.28 »`]);
  });

  it('image du dépôt : plus récente que la production, et la même dans preuve-demarrer-app.sh (lue, jamais recopiée)', () => {
    const ligne = readFileSync(join(racine, LIGNES_ADMISES[0].fichier), 'utf8').split('\n').find((l) => LIGNES_ADMISES[0].ligne.test(l));
    expect(majeureImageRecente(ligne)).toBeGreaterThan(majeure(VERSION_MONGO));
    const demarrerApp = readFileSync(join(racine, 'scripts/preuve-demarrer-app.sh'), 'utf8');
    expect(demarrerApp).toMatch(/^IMAGE_MONGO_RECENTE=\$\(sed -n 's\/\^IMAGE_MONGO_RECENTE=\/\/p' scripts\/preuve-sonde-volume\.sh/m);
  });
});

describe('Une seule version MongoDB dans le dépôt', () => {
  it('version de référence = FROM de mongo/Dockerfile', () => {
    expect(VERSION_MONGO).toBe('4.4.29');
    expect(versionMongoProduction()).toBe(VERSION_MONGO);
  });

  it('parcourt tout le dépôt (Dockerfile, Compose, workflows, scripts, README, docs, code, verrous npm)', () => {
    const fichiers = fichiersDuDepot();
    for (const attendu of [
      'mongo/Dockerfile',
      'docker-compose.yml',
      'docker-compose.devpilot.yml',
      'docker-compose.test.yml',
      '.github/workflows/ci.yml',
      'scripts/preparer-mongodb.sh',
      'mongo/demarrer-mongo.sh',
      'README.md',
      'CLAUDE.md',
      'docs/02-installation.md',
      'server/e2e/apiE2e.js',
      'server/src/db.js',
      'server/package-lock.json',
      'client/package-lock.json',
      ...FICHIERS_EXCLUS,
    ]) {
      expect(fichiers, attendu).toContain(attendu);
    }
    expect(fichiers.some((f) => f.includes('node_modules/'))).toBe(false);
  });

  it('aucune référence à une autre image, au shell moderne, à la Stable API, à une autre version ni à une fonctionnalité 5.0+', () => {
    const resultats = rechercherDansDepot();
    expect(resultats, `Références MongoDB interdites :\n${resultats.join('\n')}`).toEqual([]);
  });
});

describe('Registre de la dette technique', () => {
  it('dette « MongoDB 4.4 en fin de vie » ouverte, référencée au sommaire', () => {
    const registre = readFileSync(join(racine, 'docs/05-dette-technique.md'), 'utf8');
    expect(registre).toMatch(
      /\| Ouverte \| MongoDB 4\.4 en fin de vie, sans correctif de sécurité : montée de version obligatoire avant toute mise en production \|/,
    );
    expect(registre.match(/^# /gm)).toHaveLength(1);
    expect(readFileSync(join(racine, 'docs/README.md'), 'utf8')).toContain('(05-dette-technique.md)');
  });

  // Story #225 : trois dettes fermées (retirées du tableau), deux restent ouvertes avec leur garde-fou / réduction.
  it('tableau : seules « MongoDB 4.4 en fin de vie », les preuves du poste WSL2 (#218, #219, #221, #224), les dettes #222 et #223, la recette des sons (#231) et le job preuve-mongodb-44 restent ouverts, avec les recettes des illustrations et des confettis (#242) et l’installation sur appareil réel (#244), puis Docker réel de l’application installable (#247), recettes sur appareils réels et hors connexion (#260), anciens profils en conflit (#258) ; compte parent (#255), parties en cours et séries d’un compte absent (#259) fermées par #282', () => {
    const registre = readFileSync(join(racine, 'docs/05-dette-technique.md'), 'utf8');
    const ouvertes = registre.split('\n').filter((l) => l.startsWith('| Ouverte |')).map((l) => l.split(' | ')[1]);
    expect(ouvertes).toEqual([
      'MongoDB 4.4 en fin de vie, sans correctif de sécurité : montée de version obligatoire avant toute mise en production',
      'Preuve MongoDB 4.4 du poste WSL2 non produite',
      'Preuve du démarrage WSL2 avec MongoDB 4.4.29 non produite',
      'Démarrage avec contrôles préalables non constaté sur le poste WSL2',
      "Commandes du README « Lancer l'application » non constatées avec le vrai Docker",
      'Compose applicatif résilient et cloisonné non constaté avec le vrai Docker',
      "Volumes d'une installation antérieure au projet fixe non repris automatiquement",
      'Mise en service réelle non constatée sur le poste WSL2',
      'Recette des sons et du bouton son sur téléphone et tablette non faite',
      'Job CI `preuve-mongodb-44` rouge sur le runner, cause non lisible sans jeton',
      'Rendu des illustrations non contrôlé sur appareil réel',
      'Recette des expressions et confettis sur appareils',
      "Installation de l'application non constatée sur appareil réel (iOS, Android)",
      // Story #247 : Docker réel non exécuté pour l'application installable (à confirmer par les jobs CI).
      "Docker réel non exécuté pour l'application installable",
      // Story #260 : recettes sur appareils réels et hors connexion, reportées (aucun appareil ici).
      'Recettes sur appareils réels en attente',
      'Hors connexion non constaté sur vrais appareils',
      // Story #298 : anciens profils en conflit fermée (rattachement manuel depuis l'espace parent).
      // Story #299 : CI de main relevée (run 102 rouge, cause WebKit corrigée) ; constatée verte (run 108) par la story #322.
      // Story #322 : envoi par le serveur SMTP de l'exploitant, constat produit par essaiCourrier.js --constat (en attente).
      "Envoi par le serveur SMTP de l'exploitant non constaté",
    ]);
    // Story #299 : WebKit hors connexion (cause prouvée et corrigée), test standalone (port 3000) et relevé de la CI fermés.
    const fermees299 = registre.slice(registre.indexOf('## Dettes fermées par la story #299'), registre.indexOf('## Dettes fermées par la story #298'));
    for (const titre of ['Blocage WebKit du test hors connexion non expliqué', 'Test « mode standalone » sensible au port 3000', 'CI de main à relever après fusion']) {
      expect(fermees299, titre).toContain(`**${titre}**`);
    }
    expect(fermees299).toContain('scripts/reproduire-webkit-sans-route.mjs');
    // Story #298 : trois dettes fermées (anciens profils en conflit, lien dans le journal, envoi réel des e-mails).
    const fermees298 = registre.slice(registre.indexOf('## Dettes fermées par la story #298'), registre.indexOf('## Dettes fermées par la story #268'));
    for (const titre of [
      'Anciens profils en conflit non rattachés',
      'Lien de réinitialisation écrit dans le journal sans SMTP',
      'Envoi réel des e-mails non constaté',
    ]) {
      expect(fermees298, titre).toContain(`**${titre}**`);
    }
    // Story #282 : trois dettes fermées (réinitialisation par e-mail, parties par profil, comptes absents).
    const fermees282 = registre.slice(registre.indexOf('## Dettes fermées par la story #282'), registre.indexOf('## Dettes fermées par la story #258'));
    for (const titre of [
      'Compte parent : pas de réinitialisation du mot de passe par e-mail',
      "Parties en cours communes à l'appareil",
      "Séries en attente d'un compte absent gardées sans limite sur l'appareil",
    ]) {
      expect(fermees282, titre).toContain(`**${titre}**`);
    }
    // Story #227 : deux dettes fermées (constat CI, exception auto-contrôlée), la preuve WSL2 réduite mais ouverte.
    const fermees227 = registre.slice(registre.indexOf('## Dettes fermées par la story #227'), registre.indexOf('## Dettes fermées par la story #220'));
    for (const titre of ['Job CI sonde-volume et correction nginx jamais exécutés pour de vrai', 'Exception au détecteur de versions MongoDB']) {
      expect(fermees227, titre).toContain(`**${titre}**`);
    }
    expect(registre).toContain('**Réduit (story #227)**');
    expect(readFileSync(join(racine, 'docs/preuves/demarrage-wsl2-mongo44.md'), 'utf8')).toMatch(/^Statut : EN ATTENTE$/m);
    // Story #231 : recette des sons jamais inventée, ouverte tant que la fiche n'est pas CONFORME.
    expect(readFileSync(join(racine, 'docs/preuves/sons-recette.md'), 'utf8')).toMatch(/^Statut : (EN ATTENTE|NON CONFORME)$/m);
    // Story #234 : contrôles du bouton son ajoutés à la recette (sans résultat inventé) ; six dettes fermées.
    const recette = readFileSync(join(racine, 'docs/preuves/sons-recette.md'), 'utf8');
    const boutonSon = recette.slice(recette.indexOf('## Contrôles du bouton son'), recette.indexOf('## Écoute'));
    const lignes = boutonSon.split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| Contrôle') && !l.startsWith('| Information') && !l.startsWith('| ---'));
    expect(lignes.length).toBeGreaterThanOrEqual(6);
    if (/^Statut : EN ATTENTE$/m.test(recette)) for (const l of lignes) expect(l.split('|').slice(2, 6).map((c) => c.trim())).toEqual(Array(4).fill('EN ATTENTE'));
    expect(boutonSon).toMatch(/Safari/);
    expect(boutonSon).toMatch(/Android \(Chrome\)/);
    const fermees234 = registre.slice(registre.indexOf('## Dettes fermées par la story #234'), registre.indexOf('## Dettes fermées par la story #227'));
    for (const titre of [
      'Marché non testé sous Firefox et WebKit',
      'Deux générateurs d\'achat proches',
      'Plafond d\'objets du panier',
      'Bouton son superposé au défilement',
      'Bouton son hors mesure commune',
      'Recette appareils du bouton son',
    ]) {
      expect(fermees234, titre).toContain(`**${titre}**`);
    }
    // Story #235 : trois dettes fermées ; les trois qui exigent le poste WSL2 ou de vrais appareils restent ouvertes,
    // réduites, et leurs preuves restent EN ATTENTE (jamais inventées).
    const fermees235 = registre.slice(registre.indexOf('## Dettes fermées par la story #235'), registre.indexOf('## Dettes fermées par la story #234'));
    for (const titre of [
      'Détection JavaScript partielle par rapport à gitleaks',
      'Traduction Go → JavaScript limitée aux constructions utilisées par gitleaks 8.30.1',
      'Bouton son hors de vue après défilement',
    ]) {
      expect(fermees235, titre).toContain(`**${titre}**`);
    }
    for (const titre of [
      'Démarrage avec contrôles préalables non constaté sur le poste WSL2',
      'Commandes du README « Lancer l\'application » non constatées avec le vrai Docker',
      'Recette des sons et du bouton son sur téléphone et tablette non faite',
    ]) {
      expect(registre, titre).toContain(`| Ouverte | ${titre} |`);
    }
    expect(registre.match(/\*\*Réduit \(story #235\)\*\*/g).length).toBeGreaterThanOrEqual(3);
    expect(recette).toMatch(/Jeu long défilé jusqu'en bas : le son se coupe sans remonter/);
    expect(readFileSync(join(racine, 'docs/preuves/demarrer-app/README.md'), 'utf8')).toMatch(/^Statut : EN ATTENTE$/m);
    const fermees = registre.slice(registre.indexOf('## Dettes fermées par la story #225'));
    for (const titre of ['Service `mongo-compat` redondant', 'Liste tenue à la main des opérateurs des versions 5.0+ de MongoDB', 'Contrôle de santé espacé dans le cas `attente-mongo`']) {
      expect(fermees, titre).toContain(`**${titre}**`);
    }
    expect(registre).toContain('MISE_EN_PRODUCTION=1');
    expect(readFileSync(join(racine, 'docs/preuves/mongodb-44-wsl2.md'), 'utf8')).toMatch(/EN ATTENTE/);
  });

  // Story #242 : test WebKit instable et sons superposés fermés ; les deux recettes sur appareils réels restent
  // ouvertes, réduites par les gabarits d'appareils, sans aucun résultat inventé.
  it('story #242 : deux dettes fermées, recettes des illustrations et des confettis réduites et EN ATTENTE', () => {
    const registre = readFileSync(join(racine, 'docs/05-dette-technique.md'), 'utf8');
    const fermees = registre.slice(registre.indexOf('## Dettes fermées par la story #242'), registre.indexOf('## Dettes fermées par la story #241'));
    for (const titre of ['Test WebKit instable sous charge', 'Sons de célébration superposés']) {
      expect(fermees, titre).toContain(`**${titre}**`);
      expect(registre, titre).not.toContain(`| Ouverte | ${titre}`);
    }
    for (const titre of ['Rendu des illustrations non contrôlé sur appareil réel', 'Recette des expressions et confettis sur appareils']) {
      expect(registre, titre).toContain(`| Ouverte | ${titre} |`);
      expect(registre.split(`## ${titre}`)[1].split('\n## ')[0], titre).toContain('**Réduit (story #242)**');
    }
    const illustrations = readFileSync(join(racine, 'docs/preuves/illustrations-recette.md'), 'utf8');
    const sons = readFileSync(join(racine, 'docs/preuves/sons-recette.md'), 'utf8');
    for (const [nom, fiche] of [['illustrations', illustrations], ['sons', sons]]) {
      expect(fiche, nom).toMatch(/^Statut : EN ATTENTE$/m);
      expect(fiche.match(/^# /gm), nom).toHaveLength(1);
      expect(fiche, nom).toContain('client/e2e/appareils.e2e.js');
      // Statut EN ATTENTE : aucune case de résultat remplie (jamais de recette inventée).
      const lignes = fiche.split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| Contrôle') && !l.startsWith('| Information') && !l.startsWith('| ---'));
      expect(lignes.length, nom).toBeGreaterThanOrEqual(8);
      for (const l of lignes) expect(l.split('|').slice(2, 6).map((c) => c.trim()), l).toEqual(Array(4).fill('EN ATTENTE'));
    }
    expect(illustrations).toMatch(/Relecture graphique/);
    expect(sons).toMatch(/Pilou : expression curieuse/);
    expect(sons).toMatch(/Confettis tenus sur Pilou/);
    expect(sons).toMatch(/Réduire les animations activé/);
    expect(sons).toMatch(/jamais deux sons à la fois/);
  });

  // Story #241 : deux dettes fermées (contraste des illustrations, police) ; la preuve CI preuve-mongodb-44 réduite
  // (annotations) ; les trois dettes qui exigent le poste WSL2 ou de vrais appareils restent ouvertes, reportées.
  it('story #241 : deux dettes fermées, trois reportées sans preuve inventée, job preuve-mongodb-44 réduit', () => {
    const registre = readFileSync(join(racine, 'docs/05-dette-technique.md'), 'utf8');
    const fermees = registre.slice(registre.indexOf('## Dettes fermées par la story #241'), registre.indexOf('## Dettes fermées par la story #243'));
    for (const titre of ['Contraste des illustrations SVG non contrôlé', 'Police latine seulement']) {
      expect(fermees, titre).toContain(`**${titre}**`);
      expect(registre, titre).not.toContain(`| Ouverte | ${titre}`);
    }
    for (const titre of [
      'Démarrage avec contrôles préalables non constaté sur le poste WSL2',
      'Commandes du README « Lancer l\'application » non constatées avec le vrai Docker',
      'Recette des sons sur téléphone et tablette non faite',
    ]) {
      expect(registre.split(`## ${titre}`)[1].split('\n## ')[0], titre).toContain('**Reportée (story #241)**');
    }
    expect(registre.split('## Job CI preuve-mongodb-44 rouge sur le runner')[1].split('\n## ')[0]).toContain('**Réduit (story #241)**');
    expect(readFileSync(join(racine, 'docs/preuves/demarrer-app/README.md'), 'utf8')).toMatch(/^Statut : EN ATTENTE$/m);
    expect(readFileSync(join(racine, 'docs/preuves/sons-recette.md'), 'utf8')).toMatch(/^Statut : EN ATTENTE$/m);
  });

  // Story #226 : sonde du volume et SC2015 fermées ; la preuve du démarrage WSL2 reste EN ATTENTE (poste du décideur),
  // avec sa condition de fermeture (#218 validée par la preuve de mise en service, story #223).
  it('story #226 : deux dettes fermées, preuve du démarrage WSL2 toujours en attente', () => {
    const registre = readFileSync(join(racine, 'docs/05-dette-technique.md'), 'utf8');
    const fermees = registre.slice(registre.indexOf('## Dettes fermées par la story #226'), registre.indexOf('## Dettes fermées par la story #225'));
    for (const titre of ['Sonde du volume non observée sur une vraie base', 'Correction de SC2015 non confirmée en CI']) {
      expect(fermees, titre).toContain(`**${titre}**`);
    }
    expect(fermees).toContain('sonde-volume');
    expect(registre).toMatch(/#218 est validée en renvoyant à la preuve de mise en service/);
    expect(readFileSync(join(racine, 'docs/preuves/demarrage-wsl2-mongo44.md'), 'utf8')).toMatch(/EN ATTENTE/);
  });
});
