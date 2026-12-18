import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { referencesInterdites } from './referencesMongo.js';
import { versionImage, versionMongoProduction } from './versionMongo.js';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const lire = (chemin) => readFileSync(join(racine, chemin), 'utf8');
const readme = lire('README.md');

describe('README.md', () => {
  it('présente l’objectif en quelques lignes, avant toute section', () => {
    const intro = readme.split('\n## ')[0].split('\n').slice(1).filter((l) => l.trim());
    expect(intro.length).toBeGreaterThanOrEqual(2);
    expect(intro.length).toBeLessThanOrEqual(3);
    const texte = intro.join(' ');
    expect(texte).toMatch(/mathématiques/);
    expect(texte).toMatch(/français/);
    expect(texte).toMatch(/6 à 10 ans/);
  });

  it.each(['React', 'Node.js', 'MongoDB', 'Vitest', 'Docker Compose', 'GitHub Actions'])('liste la technologie %s', (techno) => {
    expect(readme).toContain(techno);
  });

  it('indique les pré-requis Docker et Docker Compose', () => {
    const section = readme.split(/^## Pré-requis$/m)[1].split('\n## ')[0];
    expect(section).toMatch(/^- Docker$/m);
    expect(section).toMatch(/^- Docker Compose$/m);
  });

  it('donne les commandes de lancement dans l’ordre', () => {
    const commandes = [
      'git clone https://github.com/bosstkd/math-enfant.git',
      'cp .env.example .env',
      'docker compose up --build',
    ];
    const positions = commandes.map((c) => readme.indexOf(c));
    positions.forEach((p) => expect(p).toBeGreaterThan(-1));
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it('les fichiers cités par les commandes existent', () => {
    expect(existsSync(join(racine, '.env.example'))).toBe(true);
    expect(existsSync(join(racine, 'docker-compose.yml'))).toBe(true);
    expect(existsSync(join(racine, 'devpilot-verify.sh'))).toBe(true);
  });

  it('l’URL du navigateur correspond au port publié par docker-compose.yml', () => {
    const port = /-\s*"\$\{APP_PORT:-\$\{PORT_FRONT:-(\d+)\}\}:8080"/.exec(lire('docker-compose.yml'))?.[1];
    expect(port).toBeDefined();
    expect(readme).toContain(`http://localhost:${port}`);
  });

  it('la commande de tests Vitest correspond aux scripts npm', () => {
    for (const module of ['client', 'server']) {
      const paquet = JSON.parse(lire(`${module}/package.json`));
      expect(paquet.scripts.test).toMatch(/^vitest\b/);
      expect(readme).toContain(`(cd ${module} && npm ci && npm test)`);
    }
  });

  it('rappelle de ne jamais publier le fichier .env', () => {
    expect(readme).toMatch(/ne jamais publier le fichier `\.env`/i);
  });

  it('ne contient aucun lien vers un service tiers inutile', () => {
    const urls = readme.match(/https?:\/\/[^\s)>]+/g) ?? [];
    const autorisees = ['https://github.com/bosstkd/math-enfant.git', /^http:\/\/localhost:\d+\/?$/];
    for (const url of urls) {
      expect(autorisees.some((a) => (typeof a === 'string' ? a === url : a.test(url))), url).toBe(true);
    }
  });
});

// Story #224 : section « Lancer l'application » (commandes rejouées à la lettre dans demarrerApp.test.js).
describe('README.md : « Lancer l’application »', () => {
  const section = readme.split(/^## Lancer l'application$/m)[1]?.split('\n## ')[0] ?? '';
  const blocs = [...section.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1].trim());
  const sources = ['demarrer-app.sh', 'scripts/attente-services.sh'].map(lire).join('\n');

  it('existe, distincte des sections de tests, avant elles, avec la commande unique ./demarrer-app.sh', () => {
    expect(section).not.toBe('');
    const titres = readme.match(/^## .+$/gm);
    expect(titres.indexOf("## Lancer l'application")).toBeLessThan(titres.indexOf('## Tests'));
    expect(titres.indexOf("## Lancer l'application")).toBeLessThan(titres.indexOf('## Lancer les tests en conteneurs'));
    expect(section).not.toMatch(/tests-conteneurs|vitest|npm test/i);
    expect(blocs[0]).toBe('./demarrer-app.sh');
    expect(statSync(join(racine, 'demarrer-app.sh')).mode & 0o111).not.toBe(0);
  });

  it('URL depuis le navigateur Windows via WSL2, port par défaut = celui du script et de docker-compose.yml, APP_PORT', () => {
    expect(section).toMatch(/navigateur Windows/);
    expect(section).toMatch(/WSL2 relaie `localhost`/);
    expect(section).toContain('<http://localhost:8080>');
    expect(section).toMatch(/Port par défaut :\s+`8080`/);
    expect(lire('demarrer-app.sh')).toMatch(/^port=\$\{port:-8080\}$/m);
    expect(lire('docker-compose.yml')).toContain('${APP_PORT:-${PORT_FRONT:-8080}}:8080');
    expect(section).toMatch(/`APP_PORT` dans le fichier `\.env`/);
    expect(lire('.env.example')).toMatch(/^APP_PORT=8080$/m);
  });

  it('chaque message cité existe dans le script (port occupé, image ≥ 5, version 8, AVX absent…)', () => {
    const tableau = section.split('### Messages possibles et que faire')[1].split('\n### ')[0];
    const messages = [...tableau.matchAll(/^\| `([^`]+)` \|/gm)].map((m) => m[1]);
    expect(messages.length).toBeGreaterThanOrEqual(9);
    for (const attendu of ['AVX absent', 'est déjà occupé', 'image MongoDB de version 5 ou plus', 'refuse d\'ouvrir le volume de données'])
      expect(messages.some((m) => m.includes(attendu)), attendu).toBe(true);
    for (const m of messages) {
      const motif = m
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        .replace(/<[^>]+>/g, '.+')
        .replace(/\b(\d+|n)\b/g, '.+');
      expect(sources, m).toMatch(new RegExp(motif));
    }
  });

  it('version 8 de MongoDB : commande d’effacement et avertissement qu’elle supprime les données', () => {
    expect(section).toMatch(/featureCompatibilityVersion/);
    expect(section).toMatch(/effacent définitivement les progressions/);
    expect(blocs).toContain('docker compose -p maths-en-jouant-app -f docker-compose.yml down\ndocker volume rm maths-en-jouant-app_donnees-mongo\n./demarrer-app.sh');
  });

  it('redémarrage automatique : systemd dans /etc/wsl.conf + service docker activé, ou Docker Desktop', () => {
    const partie = section.split('### Redémarrage automatique avec Windows et WSL')[1] ?? '';
    expect(partie).toMatch(/\*\*Docker Desktop\*\*/);
    expect(partie).toMatch(/WSL integration/);
    expect(partie).toContain('/etc/wsl.conf');
    expect(partie).toContain('systemd=true');
    expect(partie).toContain('`wsl --shutdown`');
    expect(partie).toContain('sudo systemctl enable --now docker');
    expect(lire('docker-compose.yml').match(/^    restart: unless-stopped$/gm)).toHaveLength(3);
  });
});

describe('README.md : « Lancer les tests en conteneurs »', () => {
  const section = readme.split(/^## Lancer les tests en conteneurs$/m)[1]?.split('\n## ')[0] ?? '';
  const blocs = [...section.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1].trim().split('\n'));
  const scripts = JSON.parse(lire('package.json')).scripts;
  const compose = parse(lire('docker-compose.test.yml'));

  it('existe', () => {
    expect(section.trim()).not.toBe('');
  });

  it('liste les prérequis : Docker Desktop + intégration WSL, Compose v2, clone sous ~/ (pas /mnt/c), aucun .env', () => {
    const prerequis = section.split(/^Prérequis :$/m)[1]?.split('\n\n')[1] ?? '';
    expect(prerequis).toMatch(/^- Docker\b.*Docker Desktop avec l'intégration WSL activée/m);
    expect(prerequis).toMatch(/^- Docker Compose v2 \(commande `docker compose`/m);
    expect(prerequis).toMatch(/^- Dépôt cloné dans le système de fichiers Linux \(par exemple `~\/`\), pas sous `\/mnt\/c`$/m);
    expect(prerequis).toMatch(/^- Aucun fichier `\.env` requis$/m);
  });

  it('donne exactement la commande unique (le script de la CI), sans .env à créer', () => {
    expect(blocs[0]).toEqual(['./scripts/tests-conteneurs.sh']);
    expect(section).toMatch(/sans fichier `\.env`/);
    expect(scripts['test:docker']).toBe('bash scripts/tests-conteneurs.sh');
    expect(statSync(join(racine, 'scripts/tests-conteneurs.sh')).mode & 0o111).not.toBe(0);
  });

  it('donne le code de retour attendu et la manière de lire un message d’échec (messages réels du script)', () => {
    expect(section).toMatch(/Code de retour attendu : `0` si tous les tests passent/);
    expect(section).toMatch(/différent de `0` si un test\s+échoue/);
    expect(section).toMatch(/Lire un message d'échec/);
    const script = lire('scripts/tests-conteneurs.sh') + lire('scripts/diagnostic-conteneurs.sh');
    for (const [texte, source] of [
      ['`ÉCHEC : service <nom> (état, code, santé)`', 'ÉCHEC : service'],
      ["`ÉCHEC : service <nom> (construction de l'image…)`", "(construction de l'image"],
      ['`Délai de démarrage dépassé (n s)`', 'Délai de démarrage dépassé ('],
      ['`Docker inutilisable (<état>) : conseil`', 'Docker inutilisable ('],
      ['`=== Tests Vitest`', '=== Tests Vitest'],
    ]) {
      expect(section, texte).toContain(texte);
      expect(script, source).toContain(source);
    }
  });

  it('indique que les tests Playwright tournent dans un job CI séparé (e2e)', () => {
    const ci = parse(lire('.github/workflows/ci.yml'));
    expect(section).toMatch(/Playwright[\s\S]*job CI séparé `e2e`/);
    expect(JSON.stringify(ci.jobs.e2e.steps)).toContain('npm run test:e2e');
    expect(JSON.stringify(ci.jobs.tests.steps)).not.toContain('test:e2e');
  });

  it('précise MongoDB 4.4.29, la version de docker-compose.test.yml', () => {
    const version = versionImage(compose.services.mongo.image);
    expect(version).toBe('4.4.29');
    expect(section).toContain(`MongoDB ${version}`);
    expect(section).toContain(`mongo:${version}`);
  });

  it('indique que la CI lance la même commande (job « tests »), et les étapes existent', () => {
    expect(section).toMatch(/CI[\s\S]*même\s+commande, `\.\/scripts\/tests-conteneurs\.sh`/);
    expect(parse(lire('.github/workflows/ci.yml')).jobs.tests.steps.at(-1).run).toBe(blocs[0][0]);
    expect(blocs[1].slice(0, 2)).toEqual(['./scripts/tests-conteneurs.sh construire', './scripts/tests-conteneurs.sh demarrer']);
    for (const etape of ['construire', 'demarrer', 'tester', 'nettoyer']) {
      expect(scripts[`test:docker:${etape}`]).toBe(`bash scripts/tests-conteneurs.sh ${etape}`);
    }
  });

  it('explique comment lire les logs d’un conteneur en échec (services réels)', () => {
    expect(blocs[1]).toContain('docker compose -p lmej-test -f docker-compose.test.yml logs <service>');
    expect(section).toMatch(/\(`mongo`, `api`, `front`\)/);
    for (const service of ['mongo', 'api', 'front']) expect(compose.services[service], service).toBeDefined();
  });

  it('indique la limite de démarrage et l’exécution réelle de la procédure (CI, devpilot-verify.sh)', () => {
    expect(section).toMatch(/DELAI_DEMARRAGE=\d+ \.\/scripts\/tests-conteneurs\.sh/);
    expect(section).toContain('scripts/verifier-readme-tests-docker.sh');
    expect(lire('scripts/tests-conteneurs.sh')).toMatch(/DELAI_DEMARRAGE:-300\}/);
    expect(section).toContain('300 secondes');
  });

  it('explique comment tout arrêter (docker compose down -v sur le fichier de test)', () => {
    expect(blocs[2]).toEqual(['docker compose -p lmej-test -f docker-compose.test.yml down -v']);
  });
});

// Story #219 : démarrage en une commande, remise à zéro unique du seul volume de données (commandes exactes).
describe('README.md : « Démarrer en développement »', () => {
  const section = readme.split(/^## Démarrer en développement$/m)[1]?.split('\n## ')[0] ?? '';
  const blocs = [...section.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1].trim().split('\n'));

  it('une commande, script existant et exécutable', () => {
    expect(blocs[0]).toEqual(['./scripts/demarrer-dev.sh']);
    expect(statSync(join(racine, 'scripts/demarrer-dev.sh')).mode & 0o111).not.toBe(0);
  });

  it('remise à zéro : quand (code 62, featureCompatibilityVersion), commandes du projet fixe de l’application, effacement annoncé', () => {
    expect(section).toMatch(/Quand : seulement si[\s\S]*code 62[\s\S]*featureCompatibilityVersion/);
    const projet = parse(lire('docker-compose.yml')).name;
    expect(projet).toBe('maths-en-jouant-app');
    expect(blocs[1]).toEqual([`docker compose -p ${projet} -f docker-compose.yml down`, `docker volume rm ${projet}_donnees-mongo`, './scripts/demarrer-dev.sh']);
    expect(section).toMatch(/efface les progressions enregistrées localement/);
    expect(section).toMatch(/une seule fois/);
    // Le volume nommé du README existe bien dans docker-compose.yml.
    expect(Object.keys(parse(lire('docker-compose.yml')).volumes)).toContain('donnees-mongo');
  });
});

// Story #217 : version unique, contrainte AVX, purge du volume, fin de vie, CI décrite ; ni ancienne image ni shell moderne.
describe('README.md : « Version de MongoDB »', () => {
  const section = readme.split(/^## Version de MongoDB$/m)[1]?.split('\n## ')[0] ?? '';
  const blocs = [...section.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1].trim().split('\n'));

  it('MongoDB 4.4.29 seule version (= FROM de mongo/Dockerfile), client « mongo »', () => {
    expect(section).toMatch(/MongoDB 4\.4\.29 est la seule version utilisée/);
    expect(versionMongoProduction()).toBe('4.4.29'); // FROM de mongo/Dockerfile
    expect(section).toContain('client `mongo`');
  });

  it('explique la contrainte AVX', () => {
    expect(section).toMatch(/Contrainte AVX[\s\S]*versions 5 et suivantes[\s\S]*AVX[\s\S]*4\.4\.29 démarre sans AVX/);
  });

  it('purge du volume (docker compose down -v) en cas d’échec dû à des données de la version 8, puis relance', () => {
    expect(section).toMatch(/version 8 de MongoDB[\s\S]*ne démarre pas/);
    expect(section).toContain('./scripts/demarrer-dev.sh');
    expect(blocs[0]).toEqual(['docker compose down -v', 'docker compose up --build']);
    // Volumes réellement supprimés : ceux de docker-compose.yml.
    for (const volume of Object.keys(parse(lire('docker-compose.yml')).volumes)) expect(section).toContain(`\`${volume}\``);
  });

  it('signale la fin de vie de MongoDB 4.4 et renvoie à la dette ouverte (lien valide)', () => {
    expect(section).toMatch(/Fin de vie : MongoDB 4\.4 n'est plus maintenu/);
    const lien = /\]\((docs\/05-dette-technique\.md)#([\w-]+)\)/.exec(section);
    expect(lien).not.toBeNull();
    const dette = lire(lien[1]);
    expect(dette).toMatch(/^\| Ouverte \| MongoDB 4\.4 en fin de vie/m);
    expect(dette).toMatch(/^## MongoDB 4\.4 en fin de vie$/m);
    expect(lien[2]).toBe('mongodb-44-en-fin-de-vie'); // ancre Markdown du titre
  });

  it('décrit la CI : mongo sain dans le job tests, MONGODB_URI_E2E et E2E_MONGO_OBLIGATOIRE=1 dans le job e2e', () => {
    expect(section).toMatch(/job `tests`[\s\S]*« healthy »/);
    expect(section).toMatch(/job `e2e`[\s\S]*`MONGODB_URI_E2E`, `E2E_MONGO_OBLIGATOIRE=1`/);
    expect(section).toContain('version du serveur (4.4.x)');
  });

  it('le README ne mentionne ni une autre image mongo, ni le shell moderne, ni une autre version (détecteur du dépôt)', () => {
    expect(readme.split('\n').flatMap(referencesInterdites)).toEqual([]);
    // Le détecteur reconnaît bien ces motifs (motifs assemblés : ce fichier est lui-même relu par le détecteur).
    expect(referencesInterdites(['mongo', '8.0'].join(':'))).toHaveLength(1);
    expect(referencesInterdites(['mongo', 'sh'].join(''))).toHaveLength(1);
  });
});

describe('docs/ : limites connues', () => {
  const architecture = lire('docs/03-architecture.md');
  const limites = architecture.split(/^## Limites connues$/m)[1]?.split('\n## ')[0] ?? '';

  it.each([
    ['parties en cours par profil, sur un seul appareil (story #282)', /Parties en cours par profil, sur un seul appareil/],
    ['réinitialisation du mot de passe : serveur SMTP requis (story #282)', /SMTP_URL/],
    ['vérifications Docker réelles en attente', /Vérifications Docker réelles[\s\S]*compose-devpilot/],
    ['tests conteneurisés réels seulement avec Docker', /Tests conteneurisés réels seulement avec Docker[\s\S]*readme-tests-docker/],
    ['preuves Docker réelles produites par la CI (artefacts)', /Tests conteneurisés réels[\s\S]*preuves-docker[\s\S]*preuves-echecs-forces/],
    ['WebKit local contourné, joué sans reprise', /WebKit local contourné[\s\S]*LD_LIBRARY_PATH[\s\S]*sans aucune reprise/],
    ['WebKit n’est pas Safari iOS', /WebKit n'est pas Safari iOS[\s\S]*vrai appareil/],
    ['vocabulaire fermé à maintenir', /Vocabulaire fermé[\s\S]*vocabulaireEnfant\.js/],
    ['CI de main constatée seulement après l’envoi', /CI de `main` constatée seulement après l'envoi[\s\S]*constater-ci-main\.sh/],
    ['MongoDB 4.4 en fin de vie (dette)', /MongoDB 4\.4 en fin de vie[\s\S]*05-dette-technique\.md/],
  ])('docs/03-architecture.md signale : %s', (_nom, motif) => {
    expect(limites).toMatch(motif);
  });

  it('aucune page ne présente WebKit sous Linux comme Safari iOS', () => {
    for (const page of ['docs/01-guide-utilisateur.md', 'docs/02-installation.md', 'docs/03-architecture.md']) {
      expect(lire(page), page).not.toMatch(/moteur de Safari iOS\)/);
      expect(lire(page), page).not.toMatch(/vérifiée dans les trois familles de navigateurs : Safari/);
    }
  });
});

// Story #245 : installer l'application depuis Windows (mode parent seulement), mobile en attente du HTTPS.
describe('README.md : « Installer l’application depuis Windows »', () => {
  const section = readme.split(/^## Installer l'application depuis Windows$/m)[1]?.split('\n## ')[0] ?? '';

  it('pas à pas : Chrome ou Edge, adresse locale, mode parent, bouton Installer', () => {
    expect(section).not.toBe('');
    expect(section).toMatch(/\*\*Chrome\*\* ou \*\*Edge\*\*/);
    expect(section).toContain('<http://localhost:8080>');
    expect(section).toMatch(/mode parent/);
    expect(section).toMatch(/« Parents »/);
    expect(section).toMatch(/« Installer l'application »/);
    expect(section).toMatch(/^1\. [\s\S]*^2\. [\s\S]*^3\. /m);
  });

  it('précise que l’installation sur un vrai mobile attend la mise en ligne en HTTPS', () => {
    expect(section).toMatch(/vrai mobile attend[\s\S]*HTTPS/);
  });

  it('cite les textes réels du mode parent (phrase Firefox, étapes iPhone/iPad, libellé du bouton)', () => {
    const composant = lire('client/src/components/InstallerApplication.jsx').replaceAll('’', "'");
    expect(composant).toContain("Pour installer l'application, ouvrez-la avec Chrome ou Edge.");
    expect(section).toContain("« Pour installer l'application, ouvrez-la\navec Chrome ou Edge. »");
    expect(composant).toContain("'Installer l'application'");
    for (const etape of ['Partager', "Sur l'écran d'accueil"]) {
      expect(composant).toContain(etape);
      expect(section).toContain(`« ${etape} »`);
    }
  });
});
