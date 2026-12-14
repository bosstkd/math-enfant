// README racine : contenu attendu et cohérence avec docker-compose.yml et les scripts npm.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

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
    const port = /-\s*"(\d+):8080"/.exec(lire('docker-compose.yml'))?.[1];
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
    const autorisees = ['https://github.com/bosstkd/math-enfant.git', /^http:\/\/localhost:\d+$/];
    for (const url of urls) {
      expect(autorisees.some((a) => (typeof a === 'string' ? a === url : a.test(url))), url).toBe(true);
    }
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

  it('liste les prérequis Docker et Docker Compose v2', () => {
    expect(section).toMatch(/^- Docker$/m);
    expect(section).toMatch(/^- Docker Compose v2\b/m);
  });

  it('donne exactement la commande unique, sans .env à créer', () => {
    expect(blocs[0]).toEqual(['npm run test:docker']);
    expect(section).toMatch(/sans fichier `\.env`/);
    expect(scripts['test:docker']).toBe('bash scripts/tests-conteneurs.sh');
    expect(existsSync(join(racine, 'scripts/tests-conteneurs.sh'))).toBe(true);
  });

  it('précise MongoDB 8, la version de docker-compose.test.yml', () => {
    const majeure = /^mongo:(\d+)/.exec(compose.services.mongo.image)?.[1];
    expect(section).toContain(`MongoDB ${majeure}`);
    expect(section).toContain(`mongo:${majeure}`);
  });

  it('indique que la CI lance la même commande, et ses étapes existent dans ci.yml et package.json', () => {
    expect(section).toMatch(/CI[\s\S]*même commande/);
    const ci = lire('.github/workflows/ci.yml');
    for (const etape of ['construire', 'demarrer', 'tester', 'nettoyer']) {
      expect(section).toContain(`test:docker:${etape}`);
      expect(scripts[`test:docker:${etape}`]).toBe(`bash scripts/tests-conteneurs.sh ${etape}`);
      expect(ci).toContain(`run: npm run test:docker:${etape}`);
    }
  });

  it('explique comment lire les logs d’un conteneur en échec (services réels)', () => {
    expect(blocs[1]).toContain('docker compose -p lmej-test -f docker-compose.test.yml logs <service>');
    expect(section).toMatch(/\(`mongo`, `api`, `front`\)/);
    for (const service of ['mongo', 'api', 'front']) expect(compose.services[service], service).toBeDefined();
  });

  it('indique la limite de démarrage et l’exécution réelle de la procédure (CI, devpilot-verify.sh)', () => {
    expect(section).toMatch(/DELAI_DEMARRAGE=\d+ npm run test:docker/);
    expect(section).toContain('scripts/verifier-readme-tests-docker.sh');
    expect(lire('scripts/tests-conteneurs.sh')).toMatch(/DELAI_DEMARRAGE:-300\}/);
    expect(section).toContain('300 secondes');
  });

  it('explique comment tout arrêter (docker compose down -v sur le fichier de test)', () => {
    expect(blocs[2]).toEqual(['docker compose -p lmej-test -f docker-compose.test.yml down -v']);
  });
});

describe('docs/ : limites connues', () => {
  const architecture = lire('docs/03-architecture.md');
  const limites = architecture.split(/^## Limites connues$/m)[1]?.split('\n## ')[0] ?? '';

  it.each([
    ['album ouvert (décision assumée)', /Album ouvert/],
    ['vérifications Docker réelles en attente', /Vérifications Docker réelles[\s\S]*compose-devpilot/],
    ['tests conteneurisés réels seulement avec Docker', /Tests conteneurisés réels seulement avec Docker[\s\S]*readme-tests-docker/],
    ['WebKit local contourné', /WebKit local contourné[\s\S]*LD_LIBRARY_PATH/],
    ['WebKit n’est pas Safari iOS', /WebKit n'est pas Safari iOS[\s\S]*vrai appareil/],
    ['vocabulaire fermé à maintenir', /Vocabulaire fermé[\s\S]*vocabulaireEnfant\.js/],
    ['MongoDB 8 sans AVX (limite matérielle)', /MongoDB 8 sans AVX[\s\S]*compatibiliteMongo\.test\.js/],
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
