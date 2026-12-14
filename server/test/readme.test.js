// README racine : contenu attendu et cohérence avec docker-compose.yml et les scripts npm.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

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

describe('docs/ : limites connues', () => {
  const architecture = lire('docs/03-architecture.md');
  const limites = architecture.split(/^## Limites connues$/m)[1]?.split('\n## ')[0] ?? '';

  it.each([
    ['album ouvert (décision assumée)', /Album ouvert/],
    ['vérifications Docker réelles en attente', /Vérifications Docker réelles[\s\S]*compose-devpilot/],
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
