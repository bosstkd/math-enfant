// Story #226 : observation réelle de la sonde du volume (scripts/preuve-sonde-volume.sh, job CI « sonde-volume ») :
// volume écrit par la version 8 de MongoDB, puis ./scripts/demarrer-dev.sh doit s'arrêter (code 62) sans rien
// effacer, et repartir après la remise à zéro affichée. Docker et demarrer-dev.sh simulés ici ; le vrai Docker
// tourne en CI. La décision de la sonde elle-même est testée dans demarrageDev.test.js.
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { afterEach, describe, expect, it } from 'vitest';
import { DELAI_SCRIPTS_MS } from './delaisScripts.js';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const lire = (f) => readFileSync(join(racine, f), 'utf8');
const SCRIPT = 'scripts/preuve-sonde-volume.sh';
const PROJET = 'lmej-sonde-test';
const VOLUME = `${PROJET}_donnees-mongo`;
const temporaires = [];
afterEach(() => {
  while (temporaires.length) rmSync(temporaires.pop(), { recursive: true, force: true });
});

const executable = (chemin, corps) => {
  writeFileSync(chemin, `#!/usr/bin/env bash\n${corps}\n`);
  chmodSync(chemin, 0o755);
};

/**
 * docker simulé (volumes dans <bin>/volumes, journal des appels) et demarrer-dev.sh simulé :
 * volume présent → sonde « code de mongod $CODE_MONGOD », commande de remise à zéro, code $CODE_SONDE (62) ;
 * absent → premier démarrage, code $CODE_NEUF (0). Options : DOCKER_KO, ECRITURE_KO, EFFACE (volume effacé à tort).
 */
function lancer(env = {}) {
  const bin = mkdtempSync(join(tmpdir(), 'maths-sonde-'));
  temporaires.push(bin);
  const journal = join(bin, 'journal.log');
  const v = join(bin, 'volumes');
  writeFileSync(journal, '');
  writeFileSync(v, '');
  executable(
    join(bin, 'docker'),
    `echo "docker $*" >> "${journal}"
v="${v}"
case "$*" in
  info) [ "\${DOCKER_KO:-0}" = 0 ] || { echo "permission denied" >&2; exit 1; } ;;
  "compose version") echo "Docker Compose version v2.40.3" ;;
  "volume create "*) echo "\${@: -1}" >> "$v"; echo "\${@: -1}" ;;
  "volume inspect "*) grep -qxF "\${@: -1}" "$v" ;;
  "volume rm "*) grep -vxF "\${@: -1}" "$v" > "$v.n"; mv "$v.n" "$v"; echo "\${@: -1}" ;;
  "run -d "*) echo "id-ecriture" ;;
  "logs "*) [ "\${ECRITURE_KO:-0}" = 1 ] && echo "Illegal instruction" || echo '{"msg":"Waiting for connections"}' ;;
  "inspect --format "*) [ "\${ECRITURE_KO:-0}" = 1 ] && echo false || echo true ;;
  "stop "*|"rm -f "*) echo "\${@: -1}" ;;
  compose\\ *"ps -a -q") [ -s "${bin}/demarre" ] && echo id-mongo ;;
  compose\\ *) : ;;
  *) echo "appel docker inattendu : $*" >&2; exit 99 ;;
esac`,
  );
  const demarrer = join(bin, 'demarrer-dev.sh');
  executable(
    demarrer,
    `echo "demarrer-dev PROJET_DEV=$PROJET_DEV FICHIER_COMPOSE=$FICHIER_COMPOSE" >> "${journal}"
vol="\${PROJET_DEV}_donnees-mongo"
if docker volume inspect "$vol" >/dev/null 2>&1; then
  echo "SONDE : code de sortie de mongod : \${CODE_MONGOD:-14}" >&2
  [ "\${EFFACE:-0}" = 1 ] && docker volume rm "$vol" >/dev/null
  echo "  docker volume rm $vol" >&2
  exit "\${CODE_SONDE:-62}"
fi
echo démarré > "${bin}/demarre"
echo "Services prêts"
exit "\${CODE_NEUF:-0}"`,
  );
  const sortie = join(bin, 'preuve.md');
  const r = spawnSync('bash', [join(racine, SCRIPT)], {
    encoding: 'utf8',
    timeout: DELAI_SCRIPTS_MS,
    env: { PATH: `${bin}:${process.env.PATH}`, HOME: process.env.HOME, PROJET_SONDE: PROJET, DEMARRER_DEV: demarrer, SORTIE_PREUVE: sortie, ...env },
  });
  const appels = readFileSync(journal, 'utf8').trim().split('\n');
  return { r, appels, preuve: existsSync(sortie) ? readFileSync(sortie, 'utf8') : null, volumes: readFileSync(v, 'utf8') };
}

describe(`${SCRIPT} (observation réelle de la sonde, job CI sonde-volume)`, () => {
  it('volume de la version 8 : arrêt code 62, volume gardé, code réel de mongod relevé ; remise à zéro puis démarrage', () => {
    const { r, appels, preuve, volumes } = lancer({ CODE_MONGOD: '14' });
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(preuve).toMatch(/^Statut : CONFORME$/m);
    expect(preuve).toContain('Code réel de mongod 4.4.29 en lecture seule sur ce volume : 14');
    expect(preuve).not.toMatch(/NON CONFORME/);
    const indice = (motif) => appels.findIndex((a) => motif.test(a));
    // Volume étiqueté pour Compose, écrit par l'image figée de la version 8 sans réseau, arrêté proprement.
    expect(appels).toContain(`docker volume create --label com.docker.compose.project=${PROJET} --label com.docker.compose.volume=donnees-mongo ${VOLUME}`);
    const image = lire(SCRIPT).match(/^IMAGE_MONGO_RECENTE=(.+)$/m)[1]; // seule ligne admise par referencesMongo.js
    expect(image).toMatch(/@sha256:[0-9a-f]{64}$/);
    expect(appels.find((a) => a.startsWith('docker run -d '))).toBe(`docker run -d --name ${PROJET}-ecriture-recente --network none -v ${VOLUME}:/data/db ${image}`);
    expect(indice(/^docker stop -t 60 /)).toBeGreaterThan(indice(/^docker run -d /));
    // demarrer-dev.sh lancé deux fois sur le même projet (devpilot, aucun port publié) : avant et après « volume rm ».
    const demarrages = appels.map((a, i) => [a, i]).filter(([a]) => a.startsWith('demarrer-dev'));
    expect(demarrages.map(([a]) => a)).toEqual(Array(2).fill(`demarrer-dev PROJET_DEV=${PROJET} FICHIER_COMPOSE=docker-compose.devpilot.yml`));
    const remise = appels.indexOf(`docker volume rm ${VOLUME}`);
    expect(remise).toBeGreaterThan(demarrages[0][1]);
    expect(remise).toBeLessThan(demarrages[1][1]);
    // Nettoyage préalable puis final : down -v du projet et volume supprimé.
    expect(appels.filter((a) => a === `docker compose -p ${PROJET} -f docker-compose.devpilot.yml down -v --remove-orphans`)).toHaveLength(2);
    expect(volumes).toBe('');
  });

  it('story #227 : en CI, statut et code réel de mongod publiés en annotation (lisible sans jeton) ; hors CI, aucune', () => {
    const ci = lancer({ CODE_MONGOD: '14', GITHUB_ACTIONS: 'true' });
    expect(ci.r.status).toBe(0);
    expect(ci.r.stdout).toContain('::notice title=sonde-volume::Statut : CONFORME ; code réel de mongod 4.4.29 en lecture seule sur le volume de la version 8 : 14\n');
    const ko = lancer({ CODE_SONDE: '100', CODE_MONGOD: '100', GITHUB_ACTIONS: 'true' });
    expect(ko.r.stdout).toContain('::notice title=sonde-volume::Statut : NON CONFORME ; code réel de mongod 4.4.29 en lecture seule sur le volume de la version 8 : 100');
    expect(lancer({ CODE_MONGOD: '14' }).r.stdout).not.toContain('::notice');
  });

  it('sonde qui ne répond pas 62 (démarrage poursuivi) : NON CONFORME, code 1, code réel consigné', () => {
    const { r, preuve } = lancer({ CODE_SONDE: '100', CODE_MONGOD: '100' });
    expect(r.status).toBe(1);
    expect(preuve).toMatch(/^Statut : NON CONFORME$/m);
    expect(preuve).toContain('| demarrer-dev.sh : code 62 (volume incompatible) | NON CONFORME (code 100) |');
    expect(preuve).toContain('lecture seule sur ce volume : 100');
  });

  it('volume effacé par le démarrage : NON CONFORME', () => {
    const { r, preuve } = lancer({ EFFACE: '1' });
    expect(r.status).toBe(1);
    expect(preuve).toContain('| Volume toujours présent (aucun effacement) | NON CONFORME (volume supprimé) |');
  });

  it('la version 8 ne démarre pas (écriture impossible) : NON CONFORME', () => {
    const { r, preuve } = lancer({ ECRITURE_KO: '1', DELAI_ECRITURE: '1' });
    expect(r.status).toBe(1);
    expect(preuve).toMatch(/écrit puis arrêté proprement .* \| NON CONFORME/);
  });

  it('Docker inutilisable : code 3, rien écrit', () => {
    const { r, preuve, appels } = lancer({ DOCKER_KO: '1' });
    expect(r.status).toBe(3);
    expect(r.stderr).toMatch(/Docker inutilisable \(permission\)/);
    expect(preuve).toBeNull();
    expect(appels.some((a) => a.startsWith('demarrer-dev') || a.includes('volume create'))).toBe(false);
  });

  it('job CI « sonde-volume » : vrai Docker, preuve en artefact, délai borné ; shellcheck en CI et dans devpilot-verify.sh', () => {
    const ci = lire('.github/workflows/ci.yml');
    const job = parse(ci).jobs['sonde-volume'];
    expect(job['timeout-minutes']).toBeLessThanOrEqual(60);
    const etapes = job.steps.map((e) => e.run ?? e.uses ?? '');
    expect(etapes).toContain(`SORTIE_PREUVE="$RUNNER_TEMP/preuve-sonde-volume.md" bash ${SCRIPT}`);
    const artefact = job.steps.find((e) => e.with?.name === 'preuve-sonde-volume');
    expect(artefact?.if).toBe('always()');
    expect(job.services).toBeUndefined();
    expect(ci).toMatch(new RegExp(`shellcheck [^\\n]*${SCRIPT.replace(/[.]/g, '\\.')}`));
    expect(lire('devpilot-verify.sh')).toContain(SCRIPT);
  });
});
