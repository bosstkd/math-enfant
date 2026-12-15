// Story #223 : preuve de mise en service réelle (scripts/preuve-mise-en-service.sh), en trois phases séparées par
// des redémarrages du poste. Exécutée dans un dépôt Git factice (commits « Story #215 … #219 ») avec docker, curl,
// npx, pgrep, ss, gitleaks et ./demarrer-app.sh simulés ; faux /proc/cpuinfo et /proc/stat. Le dossier de preuves
// versionné (EN ATTENTE tant que le poste n'a pas relevé) est relu.
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const lire = (f) => readFileSync(join(racine, f), 'utf8');
const PREUVE = 'docs/preuves/mise-en-service/README.md';
const MDP = 'valeur-fictive-mdp-mongo';

const temporaires = [];
const dossier = () => {
  const d = mkdtempSync(join(tmpdir(), 'maths-mes-'));
  temporaires.push(d);
  return d;
};
afterEach(() => {
  while (temporaires.length) rmSync(temporaires.pop(), { recursive: true, force: true });
});
const ecrire = (chemin, texte, executable = false) => {
  mkdirSync(dirname(chemin), { recursive: true });
  writeFileSync(chemin, texte);
  if (executable) chmodSync(chemin, 0o755);
};
const git = (cwd, ...args) => spawnSync('git', args, { cwd, encoding: 'utf8' });

/** Dépôt factice : vrais scripts de preuve et d'état Docker, faux capture/préparation, commits des prérequis. */
function depot(stories = [215, 216, 217, 219]) {
  const d = dossier();
  ecrire(join(d, 'scripts/preuve-mise-en-service.sh'), lire('scripts/preuve-mise-en-service.sh'), true);
  ecrire(join(d, 'scripts/etat-docker.sh'), lire('scripts/etat-docker.sh'), true);
  ecrire(join(d, 'scripts/preparer-navigateur.sh'), '#!/usr/bin/env bash\n', true);
  ecrire(
    join(d, 'scripts/capture-accueil.mjs'),
    `import { writeFileSync } from 'node:fs';
writeFileSync(process.argv[3], 'PNG');
console.log('Opérations affichées : ' + (process.env.OPERATIONS ?? 'Addition, Soustraction, Multiplication, Division'));\n`,
  );
  ecrire(join(d, 'docker-compose.yml'), 'name: maths-en-jouant-app\nservices: {}\n');
  ecrire(join(d, 'client/package.json'), '{}\n');
  ecrire(join(d, '.gitignore'), 'journaux/\n');
  git(d, 'init', '-q', '-b', 'main');
  git(d, 'config', 'user.email', 'test@example.invalid');
  git(d, 'config', 'user.name', 'Test');
  git(d, 'add', '-A');
  git(d, 'commit', '-q', '-m', 'Base');
  for (const s of stories) git(d, 'commit', '-q', '--allow-empty', '-m', `Story #${s} : prérequis`);
  return d;
}

/** Outils simulés ; journal des appels docker dans <bin>/docker.log. */
function outils(env) {
  const bin = dossier();
  ecrire(
    join(bin, 'docker'),
    `#!/usr/bin/env bash
echo "docker $*" >> "${bin}/docker.log"
case "$*" in
  info) exit "\${DOCKER_KO:-0}" ;;
  "compose version") echo "Docker Compose version v2.40.3" ;;
  version) printf 'Client:\\n Version: 29.1.0\\nServer: Docker Desktop\\n' ;;
  "ps -q --filter label=com.docker.compose.project="*) [ "\${4#label=com.docker.compose.project=}" = "\${BLOQUANT:-}" ] && echo abc123 ;;
  "inspect --format "*) echo "/maths-en-jouant-app-\${@: -1}-1 \${DEMARRE:-2026-12-14T10:00:00.123456789Z} 0" ;;
  compose\\ *" ps -q") printf 'mongo\\napi\\nweb\\n' ;;
  compose\\ *" ps") for s in mongo api web; do e="(healthy)"; [ "$s" = "\${NON_SAIN:-}" ] && e="(unhealthy)"; echo "maths-en-jouant-app-$s-1   $s   Up 2 minutes $e"; done ;;
  compose\\ *"exec -T mongo mongo --quiet --eval db.version()") printf '%s\\r\\n' "\${VERSION_MONGO:-4.4.29}" ;;
  compose\\ *"exec -T mongo cat /secrets/mongo-motdepasse") echo "${MDP}" ;;
  compose\\ *"port mongo 27017") [ -n "\${PORT_MONGO:-}" ] && echo "\${PORT_MONGO}"; [ -n "\${PORT_MONGO:-}" ] || { echo "no port 27017/tcp for container mongo" >&2; exit 1; } ;;
  *) echo "inattendu" >&2 ;;
esac
`,
    true,
  );
  ecrire(
    join(bin, 'curl'),
    `#!/usr/bin/env bash
sortie=; url=; while [ $# -gt 0 ]; do case "$1" in -o) sortie=$2; shift ;; http*) url=$1 ;; esac; shift; done
code=200; case "$url" in *api/sante) code=\${CODE_API:-200} ;; esac
printf 'HTTP/1.1 %s OK\\r\\nContent-Type: text/html\\r\\n\\r\\n<p>%s</p> %s\\n' "$code" "$url" "\${CURL_SECRET:-}" > "$sortie"
printf '%s' "$code"
`,
    true,
  );
  ecrire(join(bin, 'npx'), `#!/usr/bin/env bash\necho "npx $* E2E_URL=$E2E_URL" >> "${bin}/npx.log"\necho "  1 passed (3.2s)"\nexit \${CODE_E2E:-0}\n`, true);
  ecrire(join(bin, 'pgrep'), '#!/usr/bin/env bash\n[ -n "${PGREP_SORTIE:-}" ] && echo "$PGREP_SORTIE"\n[ -n "${PGREP_SORTIE:-}" ]\n', true);
  ecrire(join(bin, 'ss'), `#!/usr/bin/env bash\necho "State Recv-Q Send-Q Local Address:Port"\necho "LISTEN 0 4096 0.0.0.0:8080 0.0.0.0:*"\n[ -n "\${SS_MONGO:-}" ] && echo "LISTEN 0 4096 127.0.0.1:27017 0.0.0.0:*"\nexit 0\n`, true);
  ecrire(join(bin, 'sleep'), '#!/usr/bin/env bash\nexit 0\n', true);
  ecrire(join(bin, 'gitleaks.sh'), `#!/usr/bin/env bash\necho "gitleaks $*" >> "${bin}/gitleaks.log"\necho "no leaks found"\nexit \${CODE_GITLEAKS:-0}\n`, true);
  ecrire(
    join(bin, 'demarrer-app.sh'),
    `#!/usr/bin/env bash
mkdir -p journaux; echo "2026-12-14 10:00:00 Application prête : http://localhost:8085/ (port 8085)" >> journaux/demarrage-app.log
echo "Application prête : http://localhost:8085/ (port 8085)"; exit \${CODE_DEMARRAGE:-0}
`,
    true,
  );
  ecrire(join(bin, 'cpuinfo'), 'processor : 0\nflags : fpu sse2 avx avx2\nprocessor : 1\nflags : fpu sse2 avx avx2\n');
  ecrire(join(bin, 'stat'), `cpu 1 2 3\nbtime ${env.BTIME ?? 1765000000}\n`);
  return bin;
}

function lancer(d, phase, env = {}) {
  const bin = outils(env);
  const r = spawnSync('bash', [join(d, 'scripts/preuve-mise-en-service.sh'), phase], {
    cwd: d,
    encoding: 'utf8',
    timeout: 60_000,
    env: {
      PATH: `${bin}:${process.env.PATH}`,
      HOME: d,
      PAUSE_SANTE: '1',
      DELAI_SANTE: '2',
      DEMARRER_APP: join(bin, 'demarrer-app.sh'),
      GITLEAKS: join(bin, 'gitleaks.sh'),
      FICHIER_CPUINFO: join(bin, 'cpuinfo'),
      FICHIER_STAT: join(bin, 'stat'),
      ...env,
    },
  });
  const lireLog = (f) => (existsSync(join(bin, f)) ? readFileSync(join(bin, f), 'utf8') : '');
  const preuve = join(d, 'docs/preuves/mise-en-service');
  return {
    r,
    docker: lireLog('docker.log'),
    npx: lireLog('npx.log'),
    gitleaks: lireLog('gitleaks.log'),
    preuve,
    readme: existsSync(join(preuve, 'README.md')) ? readFileSync(join(preuve, 'README.md'), 'utf8') : null,
    fichier: (f) => readFileSync(join(preuve, f), 'utf8'),
  };
}

/** Époque (s) → ISO avec nanosecondes, comme docker inspect. */
const iso = (s) => new Date(s * 1000).toISOString().replace(/\.\d+Z$/, '.123456789Z');
const ENCORE = Math.floor(Date.now() / 1000) + 3600; // postérieur à tout relevé du test

/** Trois phases conformes : conteneurs et noyau WSL démarrés après chaque relevé précédent. */
function troisPhases(d, env = {}) {
  const initial = lancer(d, 'initial', env);
  const docker = lancer(d, 'apres-docker', { DEMARRE: iso(ENCORE), ...env });
  const wsl = lancer(d, 'apres-wsl', { DEMARRE: iso(ENCORE + 100), BTIME: String(ENCORE + 50), ...env });
  return { initial, docker, wsl };
}

// Chaque test lance jusqu'à trois relevés bash simulés : plusieurs secondes sur une machine chargée (répétition de
// l'image tests en parallèle) ; le délai de 5 s par défaut y était dépassé.
describe('scripts/preuve-mise-en-service.sh (docker simulé, dépôt factice)', { timeout: 60_000 }, () => {
  it('relevé initial : sorties demandées, hash du commit, README « EN COURS », code 0', () => {
    const d = depot();
    const { r, readme, fichier, npx, gitleaks, preuve } = lancer(d, 'initial');
    expect(r.status, r.stdout + r.stderr).toBe(0);
    const commit = git(d, 'rev-parse', 'HEAD').stdout.trim();
    expect(readme).toMatch(/^Statut : EN COURS$/m);
    expect(readme).toContain(`Commit testé : ${commit}`);
    expect(readme.match(/^# /gm)).toHaveLength(1);
    expect(fichier('1-initial/prerequis.txt')).toMatch(/Story #215 : terminée[\s\S]*Story #219 : terminée[\s\S]*Aucun processus Compose/);
    expect(fichier('1-initial/cpuinfo-avx.txt')).toMatch(/2 avx\n\s+2 avx2\nAVX présent/);
    expect(fichier('1-initial/docker-version.txt')).toContain('$ docker version\nClient:');
    expect(fichier('1-initial/docker-compose-version.txt')).toContain('Docker Compose version v2.40.3');
    expect(fichier('1-initial/version-mongo.txt')).toMatch(/\n4\.4\.29\n$/);
    expect(fichier('1-initial/ps.txt')).toMatch(/^Relevé du \d{4}-\d\d-\d\dT[\d:]+Z\n[\s\S]*web-1 +web +Up 2 minutes \(healthy\)/);
    expect(fichier('1-initial/curl-api.txt')).toMatch(/^\$ curl -i http:\/\/localhost:8085\/api\/sante\nHTTP\/1\.1 200/);
    expect(fichier('1-initial/curl-accueil.txt')).toMatch(/^\$ curl -i http:\/\/localhost:8085\/\nHTTP\/1\.1 200/);
    expect(fichier('1-initial/codes-http.txt')).toMatch(/^\d{4}-[\d-]+T[\d:]+Z GET http:\/\/localhost:8085\/api\/sante → 200\n/);
    expect(existsSync(join(preuve, '1-initial/accueil.png'))).toBe(true);
    expect(npx).toContain('playwright test e2e/apiReelle.e2e.js E2E_URL=http://localhost:8085/');
    expect(fichier('1-initial/mongo-non-expose.txt')).toMatch(/port mongo 27017\n\(aucune sortie\)[\s\S]*\$ ss -ltn\n[\s\S]*0\.0\.0\.0:8080/);
    expect(gitleaks.trim()).toBe(`gitleaks --fichiers ${preuve}`);
    for (const c of ['Prérequis', 'curl -i : HTTP 200', 'Playwright apiReelle', 'mongo non exposé', 'db.version() du serveur MongoDB = 4.4.29'])
      expect(readme).toMatch(new RegExp(`\\| ${c.replace(/[.()]/g, '\\$&')}[^|]* \\| OK \\|`));
    expect(readme).toMatch(/\| Après redémarrage de Docker : relevé \| À RELEVER \|/);
    expect(readme).toContain('](1-initial/version-mongo.txt)');
    expect(readme).not.toContain(d); // dossier personnel masqué
  });

  it('trois phases conformes : CONFORME ; les relevés après redémarrage ne démarrent rien et ne relèvent pas la version', () => {
    const d = depot();
    const { initial, docker, wsl } = troisPhases(d);
    for (const p of [initial, docker, wsl]) expect(p.r.status, p.r.stdout + p.r.stderr).toBe(0);
    expect(wsl.readme).toMatch(/^Statut : CONFORME$/m);
    const lignes = wsl.readme.split('\n').filter((l) => /^\| .* \| (OK|NON CONFORME.*|À RELEVER) \|$/.test(l));
    expect(lignes).toHaveLength(18);
    for (const l of lignes) expect(l).toMatch(/\| OK \|$/);
    for (const p of [docker, wsl]) {
      expect(p.docker).not.toMatch(/ (up|start|restart|run|build)( |$)/m);
      expect(p.docker).not.toContain('db.version()'); // #218 : un seul relevé de version
      expect(p.npx).toBe('');
    }
    expect(wsl.fichier('3-apres-wsl-shutdown/conteneurs.txt')).toMatch(/^Relevé du .*Z\nNom StartedAt RestartCount\n\/maths-en-jouant-app-mongo-1 /);
    expect(wsl.readme).toContain('## Après wsl --shutdown et réouverture de WSL');
  });

  it.each([
    ['conteneurs non redémarrés après Docker', {}, { DEMARRE: '2020-01-01T00:00:00Z' }, {}, /Après redémarrage de Docker : conteneurs repartis seuls.* \| NON CONFORME \(conteneurs non redémarrés/],
    ['WSL non redémarré', {}, {}, { BTIME: '1000' }, /Après wsl --shutdown : WSL réellement redémarré \| NON CONFORME/],
    ['api non healthy après WSL', {}, {}, { NON_SAIN: 'api' }, /Après wsl --shutdown : docker compose ps.* \| NON CONFORME \(services non healthy : api\)/],
    ['API en 502 après Docker', {}, { CODE_API: '502' }, {}, /Après redémarrage de Docker : HTTP 200 .* \| NON CONFORME \(API 502\)/],
    ['mongo publié', { PORT_MONGO: '0.0.0.0:27017', SS_MONGO: '1' }, {}, {}, /mongo non exposé.* \| NON CONFORME \(docker compose port mongo 27017 : 0\.0\.0\.0:27017, 27017 en écoute/],
    ['version Mongo différente', { VERSION_MONGO: '4.4.18' }, {}, {}, /db\.version\(\).* \| NON CONFORME \(db\.version\(\) = « 4\.4\.18 »\)/],
    ['Playwright en échec', { CODE_E2E: '1' }, {}, {}, /Playwright .* \| NON CONFORME \(code 1\)/],
    ['gitleaks trouve un secret', { CODE_GITLEAKS: '1' }, { CODE_GITLEAKS: '1' }, { CODE_GITLEAKS: '1' }, /gitleaks .* \| NON CONFORME \(gitleaks code 1\)/],
  ])('%s : NON CONFORME, critère nommé', (_, e1, e2, e3, attendu) => {
    const d = depot();
    lancer(d, 'initial', e1);
    lancer(d, 'apres-docker', { DEMARRE: iso(ENCORE), ...e2 });
    const wsl = lancer(d, 'apres-wsl', { DEMARRE: iso(ENCORE + 100), BTIME: String(ENCORE + 50), ...e3 });
    expect(wsl.readme).toMatch(/^Statut : NON CONFORME$/m);
    expect(wsl.readme).toMatch(attendu);
  }, 30_000); // scripts bash simulés : plusieurs secondes sur une machine chargée (délai de 5 s dépassé)

  it('application relancée à la main entre deux relevés : NON CONFORME, code 1', () => {
    const d = depot();
    lancer(d, 'initial');
    writeFileSync(join(d, 'journaux/demarrage-app.log'), 'x Application prête\ny Application prête\n');
    const p = lancer(d, 'apres-docker', { DEMARRE: iso(ENCORE) });
    expect(p.r.status).toBe(1);
    expect(p.readme).toMatch(/conteneurs repartis seuls, sans relance manuelle \| NON CONFORME \(\.\/demarrer-app\.sh relancé\)/);
  });

  it('commit changé ou modification locale entre deux relevés : NON CONFORME', () => {
    const d = depot();
    lancer(d, 'initial');
    writeFileSync(join(d, 'docker-compose.yml'), 'name: maths-en-jouant-app\nservices: {x: {}}\n');
    const p = lancer(d, 'apres-docker', { DEMARRE: iso(ENCORE) });
    expect(p.r.status).toBe(1);
    expect(p.readme).toMatch(/\| Commit testé .* \| NON CONFORME \(modifications locales dans 2-apres-redemarrage-docker\) \|/);
  });

  it.each([
    ['story #217 absente', { stories: [215, 216, 219] }, {}, /story #217 absente/],
    ['processus Compose en cours', {}, { PGREP_SORTIE: '4242 docker compose -p les-maths-en-jouant up' }, /processus Compose en cours/],
    ['conteneurs de lmej-test en cours', {}, { BLOQUANT: 'lmej-test' }, /projet lmej-test en cours/],
  ])('prérequis non remplis (%s) : code 4, rien lancé ni écrit', (_, { stories }, env, motif) => {
    const d = depot(stories);
    const p = lancer(d, 'initial', env);
    expect(p.r.status).toBe(4);
    expect(p.r.stderr).toMatch(motif);
    expect(existsSync(join(d, 'journaux'))).toBe(false); // ./demarrer-app.sh jamais lancé
    expect(p.readme).toBeNull();
  });

  it('mot de passe MongoDB dans une sortie : code 1, relevé non écrit', () => {
    const d = depot();
    const p = lancer(d, 'initial', { CURL_SECRET: MDP });
    expect(p.r.status).toBe(1);
    expect(p.r.stderr).toMatch(/mot de passe MongoDB apparaît/);
    expect(existsSync(p.preuve)).toBe(false);
  });

  it('Docker inutilisable : code 3 ; phase précédente absente : code 2 ; phase inconnue : code 2', () => {
    const d = depot();
    expect(lancer(d, 'initial', { DOCKER_KO: '1' }).r.status).toBe(3);
    const sansInitial = lancer(d, 'apres-docker');
    expect(sansInitial.r.status).toBe(2);
    expect(sansInitial.r.stderr).toMatch(/Relevé précédent absent/);
    expect(lancer(d, 'tout').r.status).toBe(2);
  });

  it('nouveau relevé initial : les relevés après redémarrage précédents sont effacés', () => {
    const d = depot();
    troisPhases(d);
    const p = lancer(d, 'initial');
    expect(existsSync(join(p.preuve, '2-apres-redemarrage-docker'))).toBe(false);
    expect(existsSync(join(p.preuve, '3-apres-wsl-shutdown'))).toBe(false);
    expect(p.readme).toMatch(/^Statut : EN COURS$/m);
  });
});

describe('scripts/gitleaks.sh --fichiers (dossier seul, sans historique)', () => {
  it('analyse les fichiers du dossier et s’arrête, même hors Git', () => {
    const bin = dossier();
    ecrire(join(bin, 'gitleaks'), `#!/usr/bin/env bash\necho "gitleaks $*" >> "${bin}/log"\n`, true);
    const cible = dossier();
    const r = spawnSync('bash', [join(racine, 'scripts/gitleaks.sh'), '--fichiers', cible], {
      encoding: 'utf8',
      env: { PATH: `${bin}:${process.env.PATH}`, HOME: bin },
    });
    expect(r.status, r.stderr).toBe(0);
    expect(readFileSync(join(bin, 'log'), 'utf8').trim()).toBe(`gitleaks detect --no-git --source ${cible} --config ${racine}/.gitleaks.toml --redact --no-banner`);
    expect(r.stdout).toContain(`OK : aucun secret dans les fichiers de ${cible}`);
  });
});

describe(`${PREUVE} (dossier de preuves versionné)`, () => {
  const preuve = lire(PREUVE);
  const statut = /^Statut : (EN ATTENTE|EN COURS|CONFORME|NON CONFORME)$/m.exec(preuve)?.[1];

  it('un seul titre de niveau 1, statut et commit explicites, lien vers #218', () => {
    expect(preuve.match(/^# /gm)).toHaveLength(1);
    expect(statut).toBeDefined();
    expect(preuve).toMatch(/^Commit testé : /m);
    expect(preuve).toMatch(/story #218 .* validée par cette preuve/i);
    if (statut === 'EN ATTENTE') {
      // Rien d'inventé : procédure seulement, aucune sortie de Docker.
      for (const p of ['initial', 'apres-docker', 'apres-wsl']) expect(preuve).toContain(`./scripts/preuve-mise-en-service.sh ${p}`);
      expect(preuve).not.toMatch(/\(healthy\)|HTTP\/1\.1|^## Relevé initial/m);
      expect(existsSync(join(racine, 'docs/preuves/mise-en-service/1-initial'))).toBe(false);
    } else {
      expect(preuve).toMatch(/^Commit testé : [0-9a-f]{40}$/m);
      expect(existsSync(join(racine, 'docs/preuves/mise-en-service/1-initial/resultat.env'))).toBe(true);
    }
  });

  it('marquée CONFORME seulement si les 18 critères sont OK', () => {
    if (statut !== 'CONFORME') return;
    const lignes = preuve.split('\n').filter((l) => /^\| .* \| (OK|NON CONFORME.*|À RELEVER) \|$/.test(l));
    expect(lignes).toHaveLength(18);
    for (const l of lignes) expect(l).toMatch(/\| OK \|$/);
  });

  it('la preuve MongoDB 4.4 (#218) renvoie à ce dossier, script compris', () => {
    expect(lire('docs/preuves/mongodb-44-wsl2.md')).toContain('(mise-en-service/README.md)');
    expect(lire('scripts/preuve-mongodb-44.sh')).toContain('(mise-en-service/README.md)');
    expect(lire('docs/README.md')).toContain('(preuves/mise-en-service/README.md)');
  });

  it('script exécutable, vérifié par shellcheck (CI et devpilot-verify.sh)', () => {
    expect(lire('devpilot-verify.sh')).toContain('scripts/preuve-mise-en-service.sh');
    expect(lire('.github/workflows/ci.yml')).toContain('scripts/preuve-mise-en-service.sh');
  });
});
