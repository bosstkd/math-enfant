// Preuve MongoDB 4.4 sur le poste WSL2 (story #218) : scripts/preuve-mongodb-44.sh exécuté avec docker/npm/npx/pgrep
// simulés sur un dépôt factice (scripts du clone simulés), fichier de preuve versionné relu.
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { imageMongoFigee } from './versionMongo.js';

const IMAGE = imageMongoFigee();

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCRIPT = join(racine, 'scripts/preuve-mongodb-44.sh');
const PREUVE = 'docs/preuves/mongodb-44-wsl2.md';
const temporaires = [];
const dossier = () => {
  const d = mkdtempSync(join(tmpdir(), 'maths-preuve44-'));
  temporaires.push(d);
  return d;
};
afterEach(() => {
  while (temporaires.length) rmSync(temporaires.pop(), { recursive: true, force: true });
});

/** Dépôt factice : commande unique de test, mongo-e2e.sh et échec forcé simulés, committés. */
function depotFactice() {
  const d = dossier();
  const ecrire = (chemin, contenu, executable) => {
    mkdirSync(dirname(join(d, chemin)), { recursive: true });
    writeFileSync(join(d, chemin), contenu);
    if (executable) chmodSync(join(d, chemin), 0o755);
  };
  ecrire('docker-compose.test.yml', 'name: lmej-test\n');
  ecrire('.gitattributes', readFileSync(join(racine, '.gitattributes'), 'utf8'));
  ecrire('server/package.json', '{"name":"server"}\n');
  // Lancement n (compteur dans SIM_DIR) : attend que l'état de mongo soit relevé pendant l'étape des tests.
  ecrire(
    'scripts/tests-conteneurs.sh',
    `#!/usr/bin/env bash
n=$(( $(cat "$SIM_DIR/lancements" 2>/dev/null || echo 0) + 1 )); echo "$n" >"$SIM_DIR/lancements"
echo "=== Démarrage : mongo api front ==="
echo "Services prêts : mongo api front"
echo "=== Tests Vitest (service tests) ==="
for _ in $(seq 100); do grep -q '^docker inspect' "$SIM_DIR/journal.log" && [ "$(grep -c '^docker inspect' "$SIM_DIR/journal.log")" -ge "$n" ] && break; /bin/sleep 0.05; done
echo "Serveur MongoDB des tests d'intégration : \${VERSION_VITEST:-4.4.29}"
[ "$n" = 2 ] && [ -n "\${CONFLIT_2:-}" ] && { echo "Bind for 0.0.0.0:27017 failed: port is already allocated" >&2; exit 1; }
echo " Test Files  120 passed (120)"
echo "Tous les tests Vitest passent."
echo "=== Nettoyage (docker compose -p lmej-test down -v) ==="
echo "Aucun conteneur ni volume du projet lmej-test."
`,
    true,
  );
  ecrire(
    'scripts/mongo-e2e.sh',
    `#!/usr/bin/env bash
case "$1" in
  demarrer) echo "Service mongo : healthy"; echo "Version du serveur MongoDB (db.version()) : 4.4.29"; echo "MONGODB_URI_E2E=mongodb://127.0.0.1:27018/maths-en-jouant-e2e"; exit \${MONGO_E2E_CODE:-0} ;;
  arreter) echo "mongo-e2e arrêté" >>"$SIM_DIR/journal.log" ;;
esac
`,
    true,
  );
  ecrire(
    'scripts/forcer-echecs-conteneurs.sh',
    `#!/usr/bin/env bash
echo "forcer $*" >>"$SIM_DIR/journal.log"
mkdir -p "$DOSSIER_PREUVES"
{
  echo "Docker (serveur) : 29.1.0"
  echo "=== Démarrage : mongo api front ==="
  echo "mongo-1  | mongod suspendu pendant l'attente (échec forcé)"
  echo "ÉCHEC : service \${SERVICE_PANNE:-mongo} (état : running, santé : unhealthy)"
  [ -z "\${DELAI_PANNE:-}" ] || echo "Délai de démarrage dépassé (300 s)"
  echo "journal de mongo"
  echo "Aucun conteneur ni volume du projet lmej-test."
  echo "code de sortie : 1"
} >"$DOSSIER_PREUVES/$1.log"
echo "OK $1 : code 1, ÉCHEC : service mongo (état : running, santé : unhealthy)"
exit \${PANNE_CODE:-0}
`,
    true,
  );
  const git = (...a) => spawnSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'factice');
  return d;
}

/** Commandes simulées journalisées : docker, npm, npx, pgrep. */
function simuler() {
  const bin = dossier();
  const journal = join(bin, 'journal.log');
  writeFileSync(journal, '');
  const commandes = {
    docker: `case "$*" in
  info) [ "\${DOCKER_KO:-0}" = 0 ] || { echo "permission denied" >&2; exit 1; } ;;
  "compose version") echo "Docker Compose version v2.40.3-desktop.1" ;;
  version) printf 'Client:\\n Version: 29.1.0\\nServer: Docker Desktop\\n Engine:\\n  Version: 29.1.0\\n' ;;
  *" down -v --remove-orphans") echo "Network supprimé" ;;
  *" ps -q mongo") echo id-mongo ;;
  "inspect --format {{.Config.Image}} {{.State.Health.Status}} {{.State.Status}} id-mongo") echo "\${ETAT_MONGO:-${IMAGE} healthy running}" ;;
  *"exec -T mongo mongo --quiet --eval db.version()") printf '%s\\r\\n' "\${VERSION_MONGO:-4.4.29}" ;;
  *"logs --no-color mongo") echo 'mongo-1 | {"t":{"$date":"2026-12-14"},"s":"I","c":"CONTROL","msg":"Build Info","attr":{"buildInfo":{"version":"'"\${VERSION_MONGO:-4.4.29}"'"}}}' ;;
  "ps -a -q --filter label=com.docker.compose.project=lmej-test"|"volume ls -q --filter label=com.docker.compose.project=lmej-test") [ -z "\${RESTES:-}" ] || echo "$RESTES" ;;
esac`,
    npm: 'exit 0',
    npx: `echo "MONGODB_URI_E2E=$MONGODB_URI_E2E VERSION_E2E_OBLIGATOIRE=$VERSION_E2E_OBLIGATOIRE"
echo "Serveur MongoDB des tests e2e : \${VERSION_MONGO:-4.4.29} (buildInfo)"
echo " Tests  1 passed (1)"
exit \${BUILDINFO_CODE:-0}`,
    pgrep: '[ -z "${PGREP_SORTIE:-}" ] || { echo "$PGREP_SORTIE"; exit 0; }; exit 1',
  };
  for (const [nom, corps] of Object.entries(commandes)) {
    writeFileSync(join(bin, nom), `#!/usr/bin/env bash\nnl=$'\\n'; a="$*"; echo "${nom} \${a//$nl/ }" >> "${journal}"\n${corps}\n`);
    chmodSync(join(bin, nom), 0o755);
  }
  return { bin, appels: () => readFileSync(journal, 'utf8').trim().split('\n') };
}

function lancerPreuve(env = {}) {
  const depot = depotFactice();
  const home = dossier();
  const sortie = join(dossier(), 'preuve.md');
  const sim = simuler();
  const r = spawnSync('bash', [SCRIPT, depot], {
    encoding: 'utf8',
    timeout: 60_000,
    env: { PATH: `${sim.bin}:${process.env.PATH}`, HOME: home, SORTIE_PREUVE: sortie, SIM_DIR: sim.bin, ...env },
  });
  const preuve = existsSync(sortie) ? readFileSync(sortie, 'utf8') : null;
  return { r, preuve, appels: sim.appels(), home };
}

describe('scripts/preuve-mongodb-44.sh (docker simulé)', () => {
  it('down -v, copie neuve, deux lancements, buildInfo sur MONGODB_URI_E2E, mongod suspendu → preuve CONFORME', () => {
    const { r, preuve, appels, home } = lancerPreuve();
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(preuve).toMatch(/^# Preuve : MongoDB 4\.4 en bonne santé sur le poste WSL2\n\nStatut : CONFORME$/m);
    expect(preuve.match(/^# /gm)).toHaveLength(1);
    expect(preuve).not.toMatch(/\| NON CONFORME/);
    expect(preuve.split('\n').filter((l) => /\| OK \|$/.test(l))).toHaveLength(8);
    for (const titre of [
      'Versions de Docker et de Docker Compose',
      'Nettoyage préalable (down -v)',
      'Copie neuve',
      'Lancement 1 de la commande unique de test',
      'Lancement 2 de la commande unique de test',
      'Test buildInfo avec MONGODB_URI_E2E',
      "mongod suspendu pendant l'attente",
    ]) {
      expect(preuve).toContain(`## ${titre}\n`);
    }
    // État healthy et version 4.4.x relevés pendant l'étape des tests ; lien vers la preuve #209.
    expect(preuve).toContain(`' <mongo>\n${IMAGE} healthy running\n`);
    expect(preuve).toMatch(/db\.version\(\)'\n4\.4\.29\n/);
    expect(preuve).toContain('"msg":"Build Info"');
    expect(preuve).toContain("Serveur MongoDB des tests d'intégration : 4.4.29");
    expect(preuve).toContain('Serveur MongoDB des tests e2e : 4.4.29 (buildInfo)');
    expect(preuve).toContain('[wsl2-redeploiement.md](wsl2-redeploiement.md)');
    expect(preuve).toContain('ÉCHEC : service mongo (état : running, santé : unhealthy)');
    // Ordre : down -v des trois projets AVANT la copie et le 1er lancement ; puis buildInfo, puis panne.
    const downs = appels.filter((a) => a.endsWith(' down -v --remove-orphans')).slice(0, 3);
    expect(downs).toEqual([
      'docker compose -p lmej-test -f docker-compose.test.yml down -v --remove-orphans',
      'docker compose -p lmej-e2e -f docker-compose.test.yml -f docker-compose.e2e.yml down -v --remove-orphans',
      'docker compose -p les-maths-en-jouant -f docker-compose.devpilot.yml down -v --remove-orphans',
    ]);
    const iInspect = appels.findIndex((a) => a.startsWith('docker inspect'));
    expect(iInspect).toBeGreaterThan(appels.indexOf(downs[2]));
    const iNpx = appels.findIndex((a) => a.startsWith('npx vitest run test/versionE2e.integration.test.js'));
    expect(iNpx).toBeGreaterThan(iInspect);
    expect(appels.indexOf('forcer attente-mongo')).toBeGreaterThan(iNpx);
    expect(appels).toContain('mongo-e2e arrêté');
    expect(preuve).toContain('MONGODB_URI_E2E=mongodb://127.0.0.1:27018/maths-en-jouant-e2e VERSION_E2E_OBLIGATOIRE=1');
    // Copie sous ~ (masqué), supprimée ensuite.
    expect(preuve).not.toContain(home);
    expect(preuve).toMatch(/~\/lmej-preuve-mongo44-\d+/);
    expect(readdirSync(home)).toEqual([]);
  });

  it('Docker inutilisable → code 3, aucune preuve écrite', () => {
    const { r, preuve } = lancerPreuve({ DOCKER_KO: '1' });
    expect(r.status).toBe(3);
    expect(r.stderr).toMatch(/Docker inutilisable \(permission\)/);
    expect(preuve).toBeNull();
  });

  it.each([
    [{ ETAT_MONGO: 'mongo:4.4.29 unhealthy running' }, /\| Commande unique sur la copie neuve : mongo .* healthy, code 0 \| NON CONFORME \(mongo non relevé/],
    [{ VERSION_MONGO: '8.0.4' }, /\| Journaux : version 4\.4\.x .* \| NON CONFORME \(db\.version\(\) ≠ 4\.4\.x, Build Info 4\.4\.x absente des journaux\) \|/],
    [{ VERSION_VITEST: 'inconnue' }, /\| Journaux : version 4\.4\.x .* \| NON CONFORME \(version absente de la sortie Vitest\) \|/],
    [{ CONFLIT_2: '1' }, /\| 2e lancement enchaîné .* \| NON CONFORME \(code 1, conflit de port\) \|/],
    [{ RESTES: 'abc123' }, /\| 2e lancement enchaîné .* \| NON CONFORME \(2 reste\(s\) après le lancement 1, 2 reste\(s\) après le lancement 2\) \|/],
    [{ BUILDINFO_CODE: '1' }, /\| Test buildInfo .* \| NON CONFORME \(test buildInfo code 1\) \|/],
    [{ MONGO_E2E_CODE: '1' }, /\| Test buildInfo .* \| NON CONFORME \(mongo-e2e\.sh code 1\) \|/],
    [{ PANNE_CODE: '1' }, /\| mongo suspendu pendant l'attente .* \| NON CONFORME \(échec forcé non obtenu \(code 1\)\) \|/],
    [{ SERVICE_PANNE: 'api' }, /\| mongo suspendu .* \| NON CONFORME \(mongo non nommé unhealthy\) \|/],
    [{ DELAI_PANNE: '1' }, /\| mongo suspendu .* \| NON CONFORME \(attente arrêtée par son délai et non par unhealthy\) \|/],
    [{ PGREP_SORTIE: '1234 docker compose -p lmej-test up' }, /\| mongo suspendu .* \| NON CONFORME \(conteneur, volume ou processus Compose restant\) \|/],
  ])('%o → critère non conforme, code 1, preuve écrite', (env, attendu) => {
    const { r, preuve } = lancerPreuve(env);
    expect(r.status, r.stdout + r.stderr).toBe(1);
    expect(preuve).toMatch(/^Statut : NON CONFORME$/m);
    expect(preuve).toMatch(attendu);
  }, 30_000); // scripts bash simulés : plusieurs secondes sur une machine chargée (délai de 5 s dépassé)
});

// Story #241 : en CI, la cause d'un job preuve-mongodb-44 rouge est publiée en annotations (lisibles sans jeton par
// l'API anonyme check-runs/<id>/annotations), comme preuve-demarrer-app.sh.
describe('scripts/preuve-mongodb-44.sh : annotations GitHub Actions', () => {
  const annotations = (sortie) => sortie.split('\n').filter((l) => l.startsWith('::'));

  it('tout conforme → une seule annotation « notice » portant le statut et le commit', () => {
    const { r } = lancerPreuve({ GITHUB_ACTIONS: 'true' });
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(annotations(r.stdout + r.stderr)).toEqual([
      expect.stringMatching(/^::notice title=preuve-mongodb-44::Statut : CONFORME \(commit [0-9a-f]{7,}\)$/),
    ]);
  });

  it('critère non conforme → « ::error » sur une ligne : critère, détail et extrait de la sortie concernée', () => {
    const { r, home } = lancerPreuve({ GITHUB_ACTIONS: 'true', CONFLIT_2: '1' });
    expect(r.status).toBe(1);
    const erreurs = annotations(r.stdout).filter((l) => l.startsWith('::error'));
    // Le 2e lancement rouge rend aussi la suite non verte : deux critères, deux annotations.
    expect(erreurs.map((l) => l.split(' : ')[0])).toEqual([
      expect.stringMatching(/^::error title=preuve-mongodb-44::2e lancement/),
      expect.stringMatching(/^::error title=preuve-mongodb-44::Suite de tests complète/),
    ]);
    const erreur = erreurs[0];
    expect(erreur).toMatch(/^::error title=preuve-mongodb-44::2e lancement enchaîné sans nettoyage manuel : .* : NON CONFORME \(code 1, conflit de port\)%0A/);
    expect(erreur).toContain('port is already allocated');
    expect(erreur).toContain('code de sortie : 1');
    expect(erreur).not.toContain(home);
    expect(annotations(r.stdout).at(-1)).toMatch(/^::notice title=preuve-mongodb-44::Statut : NON CONFORME/);
  });

  it('extrait : annotations et « FAIL » des scripts imbriqués (sinon enfermés dans le journal) ; « % » encodé', () => {
    const { r } = lancerPreuve({ GITHUB_ACTIONS: 'true', BUILDINFO_CODE: '1' });
    expect(r.status).toBe(1);
    const [erreur] = annotations(r.stdout).filter((l) => l.startsWith('::error'));
    expect(erreur).toMatch(/^::error title=preuve-mongodb-44::Test buildInfo .* : NON CONFORME \(test buildInfo code 1\)%0A/);
    expect(erreur).toContain('code de sortie : 1');
    expect(erreur).toContain(' Tests  1 passed (1)');
  });

  it('Docker inutilisable → « ::error » puis code 3', () => {
    const { r } = lancerPreuve({ GITHUB_ACTIONS: 'true', DOCKER_KO: '1' });
    expect(r.status).toBe(3);
    expect(annotations(r.stdout)).toEqual(['::error title=preuve-mongodb-44::Docker inutilisable (permission) : preuve impossible, rien n\'est écrit.']);
  });

  it('hors GitHub Actions : aucune annotation', () => {
    const { r } = lancerPreuve({ CONFLIT_2: '1' });
    expect(r.status).toBe(1);
    expect(annotations(r.stdout + r.stderr)).toEqual([]);
  });
});

describe(`${PREUVE} (preuve versionnée, pièce jointe de #209)`, () => {
  const preuve = readFileSync(join(racine, PREUVE), 'utf8');
  const statut = /^Statut : (EN ATTENTE|CONFORME|NON CONFORME)$/m.exec(preuve)?.[1];

  it('un seul titre de niveau 1, statut explicite, lien avec la preuve #209', () => {
    expect(preuve.match(/^# /gm)).toHaveLength(1);
    expect(statut).toBeDefined();
    expect(preuve).toContain('(wsl2-redeploiement.md)');
    expect(readFileSync(join(racine, 'docs/preuves/wsl2-redeploiement.md'), 'utf8')).toContain('(mongodb-44-wsl2.md)');
    if (statut === 'EN ATTENTE') {
      // Rien d'inventé : la procédure renvoie au script, sans sortie de Docker.
      expect(preuve).toContain('./scripts/preuve-mongodb-44.sh');
      expect(preuve).not.toMatch(/healthy running|^## Lancement \d/m);
    } else {
      for (const titre of ['Lancement 1 de la commande', 'Lancement 2 de la commande', 'Test buildInfo avec MONGODB_URI_E2E', "mongod suspendu pendant l'attente"]) {
        expect(preuve).toContain(`## ${titre}`);
      }
    }
  });

  it('marquée CONFORME seulement si chacun des 8 critères est OK', () => {
    if (statut !== 'CONFORME') return;
    const lignes = preuve.split('\n').filter((l) => /^\| .* \| (OK|NON CONFORME.*) \|$/.test(l));
    expect(lignes).toHaveLength(8);
    for (const l of lignes) expect(l).toMatch(/\| OK \|$/);
  });

  it('aucun dossier personnel ni identifiant de connexion dans les sorties', () => {
    expect(preuve).not.toMatch(/\/home\/[^/\s~]+\//);
    expect(preuve).not.toMatch(/:\/\/[^/\s:@]+:[^/\s@]+@/);
  });
});

// Story #225 : le script et le cas attente-mongo rejoués avec le vrai Docker du runner à chaque passage de la CI.
describe('Preuve MongoDB 4.4 rejouée par la CI (vrai Docker du runner)', () => {
  const ci = readFileSync(join(racine, '.github/workflows/ci.yml'), 'utf8');

  it('job preuve-mongodb-44 : script réel, fichier produit hors dépôt, artefact gardé même en échec', () => {
    const bloc = ci.slice(ci.indexOf('\n  preuve-mongodb-44:'), ci.indexOf('\n  preuves-docker:'));
    expect(bloc).toContain('timeout-minutes: 60');
    expect(bloc).toContain('run: SORTIE_PREUVE="$RUNNER_TEMP/preuve-mongodb-44.md" bash scripts/preuve-mongodb-44.sh');
    expect(bloc).toMatch(/if: always\(\)\n\s+uses: actions\/upload-artifact@v4\n\s+with:\n\s+name: preuve-mongodb-44/);
    expect(bloc).not.toContain(PREUVE); // la preuve versionnée reste celle du poste WSL2
  });

  it('job echecs-forces : attente-mongo fait partie des cas par défaut et de la relecture --verifier', () => {
    const script = readFileSync(join(racine, 'scripts/forcer-echecs-conteneurs.sh'), 'utf8');
    expect(script).toMatch(/^CAS_CONNUS=\(arret-mongo sante-mongo build-api attente-mongo\)$/m);
    expect(ci).toContain('DOSSIER_PREUVES="$RUNNER_TEMP/preuves-echecs" bash scripts/forcer-echecs-conteneurs.sh\n');
  });
});
