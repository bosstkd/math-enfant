// Preuve « Tester l'application » sur le poste WSL2 (story #209) : script exécuté avec docker/curl/npm simulés sur un
// dépôt factice, relais de préfixe testé avec de vrais serveurs HTTP, fichier de preuve versionné relu.
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, get } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { cheminCible, creerRelais } from '../../scripts/relais-prefixe.mjs';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCRIPT = join(racine, 'scripts/preuve-wsl2-redeploiement.sh');
const PREUVE = 'docs/preuves/wsl2-redeploiement.md';
const temporaires = [];
const dossier = () => {
  const d = mkdtempSync(join(tmpdir(), 'maths-preuve-'));
  temporaires.push(d);
  return d;
};
afterEach(() => {
  while (temporaires.length) rmSync(temporaires.pop(), { recursive: true, force: true });
});

const SECRET = 'valeur-fictive-motdepasse-mongo';

/** Dépôt factice : scripts du clone (panne, préparation du navigateur) simulés, committés. */
function depotFactice() {
  const d = dossier();
  const ecrire = (chemin, contenu, executable) => {
    mkdirSync(dirname(join(d, chemin)), { recursive: true });
    writeFileSync(join(d, chemin), contenu);
    if (executable) chmodSync(join(d, chemin), 0o755);
  };
  ecrire('docker-compose.devpilot.yml', 'services: {}\n');
  // Comme le vrai dépôt : scripts toujours en LF, même extraits avec core.autocrlf=true.
  ecrire('.gitattributes', readFileSync(join(racine, '.gitattributes'), 'utf8'));
  ecrire('client/package.json', '{"name":"client"}\n');
  ecrire(
    'scripts/forcer-panne-mongo-devpilot.sh',
    `#!/usr/bin/env bash
echo "=== Cas panne : DELAI_SANTE=120, healthcheck de mongo [\\"CMD\\", \\"false\\"] ==="
echo "ÉCHEC : Le service mongo n'est pas en bonne santé (santé et état : unhealthy running)." >&2
echo "--- 50 dernières lignes des journaux du service mongo ---" >&2
echo "journal de mongo"
[ "\${PANNE_FUITE:-0}" = 0 ] || echo "${SECRET}"
echo "--- Cas panne : code 1, durée 17 s (maximum 130 s)"
exit \${PANNE_CODE:-0}
`,
    true,
  );
  ecrire('scripts/preparer-navigateur.sh', '#!/usr/bin/env bash\necho "export NAVIGATEUR_PREPARE=$1"\n', true);
  const git = (...a) => spawnSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'factice');
  return d;
}

/** Commandes simulées journalisées : docker, curl, npm, sleep. */
function simuler() {
  const bin = dossier();
  const journal = join(bin, 'journal.log');
  writeFileSync(journal, '');
  const commandes = {
    docker: `case "$*" in
  info) [ "\${DOCKER_KO:-0}" = 0 ] || { echo "permission denied" >&2; exit 1; } ;;
  "compose version") echo "Docker Compose version v2.40.3-desktop.1" ;;
  version) printf 'Client:\\n Version: 29.1.0\\nServer: Docker Desktop\\n Engine:\\n  Version: 29.1.0\\n' ;;
  "compose -p les-maths-en-jouant ps") printf 'NAME STATUS\\nles-maths-en-jouant-mongo-1 Up (healthy)\\nles-maths-en-jouant-api-1 Up (healthy)\\nles-maths-en-jouant-web-1 Up (healthy)\\n' ;;
  *" ps -a -q mongo"|*" ps -a -q api"|*" ps -a -q web") echo "id-\${@: -1}" ;;
  "inspect --format {{.State.Health.Status}} {{.State.Status}} id-mongo") echo "\${ETAT_MONGO:-healthy running}" ;;
  "inspect --format {{.State.Health.Status}} {{.State.Status}} id-api") echo "healthy running" ;;
  "inspect --format {{.State.Health.Status}} {{.State.Status}} id-web") echo "healthy running" ;;
  *" up -d --build") echo "Container les-maths-en-jouant-web-1 Started" ;;
  *"exec -T mongo cat /secrets/mongo-motdepasse") echo "${SECRET}" ;;
  "ps -a -q --filter label=com.docker.compose.project=les-maths-en-jouant") echo "\${RESTES:-}" ;;
  "ps -a"*) echo "CONTAINER ID   IMAGE   STATUS" ;;
esac`,
    curl: `case "$*" in
  *"%{http_code}"*) printf '%s' "\${CODE_HTTP:-200}" ;;
  *api/sante*) echo '{"statut":"ok","base":"connectee"}' ;;
esac`,
    npm: `case "$*" in
  "run test:e2e") echo "E2E_URL=$E2E_URL E2E_NAVIGATEURS=$E2E_NAVIGATEURS NAVIGATEUR_PREPARE=$NAVIGATEUR_PREPARE"; echo "  42 passed (1.2m)"; exit \${E2E_CODE:-0} ;;
esac`,
    sleep: ':',
  };
  for (const [nom, corps] of Object.entries(commandes)) {
    writeFileSync(join(bin, nom), `#!/usr/bin/env bash\necho "${nom} $*" >> "${journal}"\n${corps}\n`);
    chmodSync(join(bin, nom), 0o755);
  }
  return { bin, appels: () => readFileSync(journal, 'utf8').trim().split('\n') };
}

let portSuivant = 21000 + Math.floor(Math.random() * 20000);
function lancerPreuve(env = {}) {
  const depot = depotFactice();
  const home = dossier();
  const sortie = join(dossier(), 'preuve.md');
  const sim = simuler();
  const port = portSuivant++;
  const r = spawnSync('bash', [SCRIPT, depot], {
    encoding: 'utf8',
    env: { PATH: `${sim.bin}:${process.env.PATH}`, HOME: home, SORTIE_PREUVE: sortie, PORT_RELAIS_PREUVE: String(port), ...env },
  });
  const preuve = existsSync(sortie) ? readFileSync(sortie, 'utf8') : null;
  return { r, preuve, appels: sim.appels(), home, port };
}

describe('scripts/preuve-wsl2-redeploiement.sh (docker simulé)', () => {
  it('clone neuf sous ~ (autocrlf, sans .env), deux clics, e2e sur les services, panne de mongo → preuve CONFORME', () => {
    const { r, preuve, appels, home, port } = lancerPreuve();
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(preuve).toMatch(/^# Preuve : Tester l'application sur le poste WSL2\n\nStatut : CONFORME$/m);
    expect(preuve.match(/^# /gm)).toHaveLength(1);
    expect(preuve).not.toMatch(/\| NON CONFORME/);
    for (const titre of [
      'Versions de Docker et de Docker Compose',
      'Clic 1 sur Tester l\'application',
      'Clic 2 sur Tester l\'application',
      'Tests e2e Playwright contre les services démarrés',
      'Panne simulée de mongo',
      'docker ps -a après l\'échec',
    ]) {
      expect(preuve).toContain(`## ${titre}\n`);
    }
    expect(preuve).toContain('Docker Compose version v2.40.3-desktop.1');
    expect(preuve).toMatch(/^\$ docker compose -p les-maths-en-jouant ps\n.*\n.*mongo-1 Up \(healthy\)/m);
    expect(preuve).toMatch(new RegExp(`^\\$ curl -s -o /dev/null -w '%\\{http_code\\}' http://127\\.0\\.0\\.1:${port}/test/les-maths-en-jouant/\\n200$`, 'm'));
    expect(preuve).toMatch(/^Durée du démarrage .*: \d+ s ; code de « up » : 0$/m);
    expect(preuve).toContain("ÉCHEC : Le service mongo n'est pas en bonne santé");
    expect(preuve).toMatch(/durée mesurée du cas : 17 s/);
    expect(preuve).toContain('$ docker ps -a\nCONTAINER ID');
    // Clone : core.autocrlf=true, aucun .env, sous ~ (masqué), puis supprimé.
    expect(preuve).toMatch(/config core\.autocrlf\ntrue\n.*\n0\n/);
    expect(preuve).not.toContain(home);
    expect(preuve).toMatch(/~\/lmej-preuve-wsl2-\d+/);
    expect(readdirSync(home)).toEqual([]);
    // e2e : contre l'adresse des services démarrés, navigateur préparé dans le clone.
    expect(preuve).toContain(`E2E_URL=http://127.0.0.1:${port}/test/les-maths-en-jouant/ E2E_NAVIGATEURS=chromium NAVIGATEUR_PREPARE=chromium`);
    // Compose : projet fixe, fichier devpilot + surcharge de ports ; deux « up » sans down entre eux ; down avant la panne.
    const compose = appels.filter((a) => a.startsWith('docker compose -p')).map((a) => a.replace(/-f \S+surcharge-ports\.yml/, '-f SURCHARGE'));
    const ups = compose.map((a, i) => [a, i]).filter(([a]) => a.endsWith(' up -d --build'));
    expect(ups).toHaveLength(2);
    for (const [a] of ups) expect(a).toBe('docker compose -p les-maths-en-jouant -f docker-compose.devpilot.yml -f SURCHARGE up -d --build');
    expect(compose.slice(ups[0][1], ups[1][1]).some((a) => / down /.test(a))).toBe(false);
    const iE2e = appels.indexOf('npm run test:e2e');
    const iDown = appels.findIndex((a, i) => i > iE2e && / down -v --remove-orphans$/.test(a));
    expect(iDown).toBeGreaterThan(iE2e);
    expect(appels.indexOf('docker ps -a')).toBeGreaterThan(iDown);
    // Jamais de secret : le mot de passe lu sert seulement au contrôle.
    expect(preuve).not.toContain(SECRET);
    expect(r.stdout).not.toContain(SECRET);
  });

  it('Docker inutilisable → code 3, aucune preuve écrite', () => {
    const { r, preuve } = lancerPreuve({ DOCKER_KO: '1' });
    expect(r.status).toBe(3);
    expect(r.stderr).toMatch(/Docker inutilisable \(permission\)/);
    expect(preuve).toBeNull();
  });

  it('mongo jamais healthy → critère des clics non conforme, code 1, preuve écrite quand même', () => {
    const { r, preuve } = lancerPreuve({ ETAT_MONGO: 'starting running', DELAI_SANTE: '1' });
    expect(r.status).toBe(1);
    expect(preuve).toMatch(/^Statut : NON CONFORME$/m);
    expect(preuve).toMatch(/\| Clic 1 : mongo, api \(server\) et web \(front\) healthy \| NON CONFORME \(services non healthy après 1 s\) \|/);
  });

  it.each([
    [{ CODE_HTTP: '502' }, /\| Clic 1 : curl sur le front → 200 \| NON CONFORME \(code 502\) \|/],
    [{ E2E_CODE: '1' }, /\| Tests e2e Playwright \(chromium\) .* \| NON CONFORME \(code 1\) \|/],
    [{ RESTES: 'abc123' }, /\| Panne de mongo .* \| NON CONFORME \(1 conteneur\(s\) restant\(s\)\) \|/],
    [{ PANNE_CODE: '1' }, /\| Panne de mongo .* \| NON CONFORME \(script de panne : code 1\) \|/],
  ])('%o → non conforme', (env, attendu) => {
    const { r, preuve } = lancerPreuve(env);
    expect(r.status).toBe(1);
    expect(preuve).toMatch(attendu);
  });

  it('le mot de passe MongoDB dans une sortie → preuve non écrite, code 1', () => {
    const { r, preuve } = lancerPreuve({ PANNE_FUITE: '1' });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/mot de passe MongoDB apparaît/);
    expect(preuve).toBeNull();
  });

  it('DELAI_SANTE invalide → code 2', () => {
    expect(lancerPreuve({ DELAI_SANTE: 'abc' }).r.status).toBe(2);
  });
});

describe('scripts/relais-prefixe.mjs (proxy DevPilot reproduit : préfixe retiré)', () => {
  it('cheminCible retire le préfixe, refuse le reste', () => {
    expect(cheminCible('/test/les-maths-en-jouant/')).toBe('/');
    expect(cheminCible('/test/les-maths-en-jouant')).toBe('/');
    expect(cheminCible('/test/les-maths-en-jouant/assets/a.js')).toBe('/assets/a.js');
    expect(cheminCible('/test/les-maths-en-jouant/api/sante?x=1')).toBe('/api/sante?x=1');
    expect(cheminCible('/test/les-maths-en-jouant?x=1')).toBe('/?x=1');
    expect(cheminCible('/assets/a.js')).toBeNull();
    expect(cheminCible('/test/les-maths-en-jouantX/')).toBeNull();
  });

  it('relaie vers le service web sans le préfixe (méthode, corps, code) ; hors préfixe 404 ; web absent 502', async () => {
    const recus = [];
    const web = createServer((req, res) => {
      let corps = '';
      req.on('data', (c) => (corps += c));
      req.on('end', () => {
        recus.push(`${req.method} ${req.url} ${corps}`);
        res.writeHead(req.url === '/absent' ? 404 : 200, { 'Content-Type': 'text/plain' });
        res.end(`web:${req.url}`);
      });
    });
    web.listen(0, '127.0.0.1');
    await once(web, 'listening');
    const relais = creerRelais(`http://127.0.0.1:${web.address().port}`);
    relais.listen(0, '127.0.0.1');
    await once(relais, 'listening');
    const base = `http://127.0.0.1:${relais.address().port}`;
    const demander = (chemin) =>
      new Promise((ok, ko) =>
        get(base + chemin, (res) => {
          let corps = '';
          res.on('data', (c) => (corps += c));
          res.on('end', () => ok({ code: res.statusCode, corps, entetes: res.headers }));
        }).on('error', ko),
      );
    try {
      expect(await demander('/test/les-maths-en-jouant/')).toMatchObject({ code: 200, corps: 'web:/' });
      expect(await demander('/test/les-maths-en-jouant/assets/i.js')).toMatchObject({ code: 200, corps: 'web:/assets/i.js' });
      expect((await demander('/test/les-maths-en-jouant/absent')).code).toBe(404);
      expect((await demander('/assets/i.js')).code).toBe(404);
      const accueil = await demander('/');
      expect(accueil.code).toBe(302);
      expect(accueil.entetes.location).toBe('/test/les-maths-en-jouant/');
      const put = await fetch(`${base}/test/les-maths-en-jouant/api/profils/p`, { method: 'PUT', body: '{"a":1}' });
      expect(put.status).toBe(200);
      expect(recus).toContain('PUT /api/profils/p {"a":1}');
      web.close();
      await once(web, 'close');
      expect((await demander('/test/les-maths-en-jouant/')).code).toBe(502);
    } finally {
      relais.close();
      if (web.listening) web.close();
    }
  });

  it('lancé en ligne de commande : écoute et annonce l’adresse ; arguments invalides → code 2', async () => {
    const mauvais = spawnSync('node', [join(racine, 'scripts/relais-prefixe.mjs'), 'x'], { encoding: 'utf8' });
    expect(mauvais.status).toBe(2);
    const port = portSuivant++;
    const p = spawn('node', [join(racine, 'scripts/relais-prefixe.mjs'), String(port), 'http://127.0.0.1:1']);
    try {
      const [ligne] = await once(p.stdout, 'data');
      expect(String(ligne)).toContain(`Relais prêt : http://127.0.0.1:${port}/test/les-maths-en-jouant/ → http://127.0.0.1:1/`);
    } finally {
      p.kill();
    }
  });
});

describe(`${PREUVE} (preuve versionnée)`, () => {
  const preuve = readFileSync(join(racine, PREUVE), 'utf8');
  const statut = /^Statut : (EN ATTENTE|CONFORME|NON CONFORME)$/m.exec(preuve)?.[1];

  it('un seul titre de niveau 1, statut explicite, procédure ou sorties présentes', () => {
    expect(preuve.match(/^# /gm)).toHaveLength(1);
    expect(statut).toBeDefined();
    if (statut === 'EN ATTENTE') {
      // Rien d'inventé : la preuve à produire renvoie au script, sans sortie de Docker.
      expect(preuve).toContain('./scripts/preuve-wsl2-redeploiement.sh');
      expect(preuve).not.toMatch(/Up \(healthy\)|^## Clic \d/m);
    } else {
      for (const titre of ['Versions de Docker et de Docker Compose', 'Clic 1 sur', 'Clic 2 sur', 'Tests e2e Playwright', 'Panne simulée de mongo', "docker ps -a après l'échec"]) {
        expect(preuve).toContain(`## ${titre}`);
      }
      expect(preuve).toMatch(/^Durée du démarrage .*: \d+ s/m);
    }
  });

  it('marquée CONFORME seulement si chaque critère est OK', () => {
    if (statut !== 'CONFORME') return;
    const lignes = preuve.split('\n').filter((l) => /^\| .* \| (OK|NON CONFORME.*) \|$/.test(l));
    expect(lignes.length).toBeGreaterThanOrEqual(7);
    for (const l of lignes) expect(l).toMatch(/\| OK \|$/);
  });

  it('aucun dossier personnel ni identifiant de connexion dans les sorties', () => {
    expect(preuve).not.toMatch(/\/home\/[^/\s~]+\//);
    expect(preuve).not.toMatch(/:\/\/[^/\s:@]+:[^/\s@]+@/);
  });
});
