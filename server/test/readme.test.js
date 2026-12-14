import { existsSync, readFileSync, statSync } from 'node:fs';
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
    const port = /-\s*"\$\{PORT_FRONT:-(\d+)\}:8080"/.exec(lire('docker-compose.yml'))?.[1];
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
    const version = /^mongo:([\d.]+)$/.exec(compose.services.mongo.image)?.[1];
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

describe('docs/ : limites connues', () => {
  const architecture = lire('docs/03-architecture.md');
  const limites = architecture.split(/^## Limites connues$/m)[1]?.split('\n## ')[0] ?? '';

  it.each([
    ['album ouvert (décision assumée)', /Album ouvert/],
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
