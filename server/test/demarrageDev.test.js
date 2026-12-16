// Story #219 : démarrage de développement en une commande (scripts/demarrer-dev.sh) avec pré-vérification EN
// LECTURE SEULE du volume MongoDB (mongo/sonder-volume.sh), et preuve sur le poste du décideur
// (scripts/preuve-demarrage-wsl2.sh). Docker, mongod, mongo, curl et npx simulés ; trois cas de volume :
// créé par la version 8 de MongoDB (arrêt, volume gardé), déjà en 4.4 (aucune alerte), absent (créé).
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { afterEach, describe, expect, it } from 'vitest';
import { fichiersDuDepot, rechercherDansDepot } from './referencesMongo.js';
import { imageMongoFigee, versionMongoProduction } from './versionMongo.js';
import { DELAI_SCRIPTS_MS } from './delaisScripts.js';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const lire = (f) => readFileSync(join(racine, f), 'utf8');
const PROJET = 'lmej-dev-test';
const VOLUME = `${PROJET}_donnees-mongo`;
const temporaires = [];
const dossier = () => {
  const d = mkdtempSync(join(tmpdir(), 'maths-dev-'));
  temporaires.push(d);
  return d;
};
afterEach(() => {
  while (temporaires.length) rmSync(temporaires.pop(), { recursive: true, force: true });
});

const ecrireExecutable = (chemin, corps) => {
  mkdirSync(dirname(chemin), { recursive: true });
  writeFileSync(chemin, `#!/usr/bin/env bash\n${corps}\n`);
  chmodSync(chemin, 0o755);
};

// ---------------------------------------------------------------- mongo/sonder-volume.sh
describe('mongo/sonder-volume.sh (mongod 4.4.29 en lecture seule sur le volume)', () => {
  /** mongod/mongo simulés : MONGOD = comportement (« fcv », « avx », « ok », « autre »).
   *  « ok » : trap TERM posé AVANT d'annoncer « prêt » (story #243 : sinon, sous charge, le TERM de la sonde arrivait
   *  avant le trap et « mongod arrêté » n'était jamais écrit). */
  function sonder(mode, { vide = false, wiredTiger = 'WiredTiger\n' } = {}) {
    const bin = dossier();
    const donnees = dossier();
    if (!vide) writeFileSync(join(donnees, 'WiredTiger'), wiredTiger);
    const journal = join(bin, 'journal.log');
    ecrireExecutable(
      join(bin, 'mongod'),
      `echo "mongod $*" >> "${journal}"
case "$MONGOD" in
  fcv) echo '{"s":"F","msg":"UPGRADE PROBLEM: Found an invalid featureCompatibilityVersion document (ERROR: Invalid feature compatibility version value)"}'; exit 62 ;;
  avx) kill -ILL $$ ;;
  wt) echo '{"s":"E","msg":"WiredTiger error","attr":{"message":"Version incompatibility detected: unsupported WiredTiger file version"}}'; exit 14 ;;
  muet) exit 100 ;;
  ok) trap 'echo "mongod arrêté" >> "${journal}"; exit 0' TERM; touch "${bin}/pret"; while :; do /bin/sleep 0.1; done ;;
  *) echo "WiredTiger error: recovery needed"; exit 100 ;;
esac`,
    );
    ecrireExecutable(join(bin, 'mongo'), `[ -e "${bin}/pret" ]`);
    ecrireExecutable(join(bin, 'sleep'), '/bin/sleep 0.05');
    const r = spawnSync('bash', [join(racine, 'mongo/sonder-volume.sh'), donnees], {
      encoding: 'utf8',
      timeout: DELAI_SCRIPTS_MS,
      env: { PATH: `${bin}:${process.env.PATH}`, MONGOD: mode, DELAI_SONDE: '10' },
    });
    const appels = existsSync(journal) ? readFileSync(journal, 'utf8') : '';
    return { r, appels, donnees };
  }

  it('dossier vide (volume neuf) : code 0 sans lancer mongod', () => {
    const { r, appels } = sonder('fcv', { vide: true });
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/premier démarrage/);
    expect(appels).toBe('');
  });

  it('volume de la version 8 : code 62 et ligne featureCompatibilityVersion ; mongod en lecture seule, sans réseau extérieur', () => {
    const { r, appels } = sonder('fcv');
    expect(r.status).toBe(62);
    expect(r.stdout).toMatch(/volume incompatible .*featureCompatibilityVersion/);
    expect(appels).toMatch(/--queryableBackupMode/);
    expect(appels).toMatch(/--bind_ip 127\.0\.0\.1/);
  });

  // Story #226 : le code réel de mongod 4.4.29 sur un volume de la version 8 n'est pas supposé valoir 62.
  it('volume incompatible signalé par WiredTiger (code 14 de mongod) : code 62, code réel de mongod affiché', () => {
    const { r } = sonder('wt');
    expect(r.status).toBe(62);
    expect(r.stdout).toMatch(/SONDE : code de sortie de mongod : 14/);
    expect(r.stdout).toMatch(/volume incompatible[\s\S]*unsupported WiredTiger file version/);
  });

  it('mongod muet (code 100) sur un dossier écrit par WiredTiger 11 (versions 7 et 8 de MongoDB) : code 62', () => {
    const { r } = sonder('muet', { wiredTiger: 'WiredTiger\nWiredTiger 11.3.0: (January 1, 2025)\n' });
    expect(r.status).toBe(62);
    expect(r.stdout).toMatch(/SONDE : code de sortie de mongod : 100/);
    expect(r.stdout).toMatch(/dossier écrit par WiredTiger 11\.3\.0/);
  });

  it('mongod muet sur un dossier écrit par WiredTiger 10 (MongoDB 4.4) : non concluant, code transmis', () => {
    const { r } = sonder('muet', { wiredTiger: 'WiredTiger\nWiredTiger 10.0.0: (March 20, 2020)\n' });
    expect(r.status).toBe(100);
    expect(r.stdout).toMatch(/non concluante/);
  });

  it('Illegal instruction : code 132', () => {
    const { r } = sonder('avx');
    expect(r.status).toBe(132);
    expect(r.stdout).toMatch(/Illegal instruction/);
  });

  it('volume 4.4 lisible : code 0, mongod arrêté aussitôt', () => {
    const { r, appels } = sonder('ok');
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(r.stdout).toMatch(/lisible par MongoDB 4\.4\.29/);
    expect(appels).toMatch(/mongod arrêté/);
  });

  it('autre échec : non concluant, code de mongod transmis, journal affiché', () => {
    const { r } = sonder('autre');
    expect(r.status).toBe(100);
    expect(r.stdout).toMatch(/non concluante[\s\S]*recovery needed/);
  });

  it('copié dans l’image mongo/ (figée par digest)', () => {
    const dockerfile = lire('mongo/Dockerfile');
    expect(dockerfile).toContain(`FROM ${imageMongoFigee()}\n`);
    expect(dockerfile).toMatch(/^COPY mongo\/sonder-volume\.sh \/usr\/local\/bin\/sonder-volume\.sh$/m);
    expect(dockerfile).toMatch(/chmod 0755 .*\/usr\/local\/bin\/sonder-volume\.sh/);
  });
});

// ---------------------------------------------------------------- docker simulé
/** docker simulé : volumes dans <bin>/volumes ; SONDE_CODE, BUILD_CODE, UP_CODE, ETAT_<SERVICE>, SANTE_CODE. */
function simulerDocker(bin, volumes = []) {
  const journal = join(bin, 'journal.log');
  writeFileSync(journal, '');
  writeFileSync(join(bin, 'volumes'), volumes.map((v) => `${v}\n`).join(''));
  ecrireExecutable(
    join(bin, 'docker'),
    `nl=$'\\n'; a="$*"; echo "docker \${a//$nl/ }" >> "${journal}"
v="${bin}/volumes"
case "$*" in
  info) [ "\${DOCKER_KO:-0}" = 0 ] || { echo "permission denied" >&2; exit 1; } ;;
  "compose version") echo "Docker Compose version v2.40.3" ;;
  version) printf 'Client:\\n Version: 29.1.0\\nServer: Docker Desktop\\n Engine:\\n  Version: 29.1.0\\n' ;;
  "volume inspect "*) grep -qxF "$3" "$v" ;;
  "volume ls") echo "DRIVER    VOLUME NAME"; sed 's/^/local     /' "$v" ;;
  "volume rm "*) grep -vxF "$3" "$v" > "$v.n"; mv "$v.n" "$v"; echo "$3" ;;
  "run --rm "*sonder-volume.sh*)
    case "\${SONDE_CODE:-0}" in
      62) echo "SONDE : volume incompatible (code 62, featureCompatibilityVersion)." ;;
      132) echo "SONDE : Illegal instruction (code 132)." ;;
      0) echo "SONDE : base lisible par MongoDB 4.4.29." ;;
      *) echo "SONDE : non concluante" ;;
    esac
    exit "\${SONDE_CODE:-0}" ;;
  compose\\ *\\ build) exit "\${BUILD_CODE:-0}" ;;
  compose\\ *\\ "up -d") grep -qxF "${VOLUME}" "$v" || echo "${VOLUME}" >> "$v"; echo "Container démarré"; exit "\${UP_CODE:-0}" ;;
  compose\\ *"ps -a -q "*) echo "id-\${@: -1}" ;;
  compose\\ *\\ ps) for s in mongo api web; do echo "${PROJET}-$s-1   $s   Up 1 minute (healthy)"; done ;;
  "inspect --format "*)
    s=\${@: -1}; s=\${s#id-}; var=ETAT_\${s^^}; echo "\${!var:-healthy running}" ;;
  compose\\ *"exec -T web wget"*) [ "\${SANTE_CODE:-0}" = 0 ] && echo '{"statut":"ok","base":"connectee"}'; exit "\${SANTE_CODE:-0}" ;;
  compose\\ *"exec -T mongo mongo --quiet --eval db.version()") printf '4.4.29\\r\\n' ;;
  compose\\ *"exec -T mongo mongo --quiet --eval"*) echo "progressions en base : \${PROGRESSIONS:-1}"; echo '{ "operation" : "addition", "niveau" : 2 }' ;;
  compose\\ *"exec -T mongo cat /secrets/mongo-motdepasse") echo "valeur-fictive-mdp" ;;
  compose\\ *logs*) echo "journal du service" ;;
  compose\\ *\\ down) echo "Conteneurs arrêtés" ;;
esac`,
  );
  ecrireExecutable(join(bin, 'sleep'), '/bin/sleep 0.01');
  return { appels: () => readFileSync(journal, 'utf8').trim().split('\n').filter(Boolean), volumes: () => readFileSync(join(bin, 'volumes'), 'utf8').trim().split('\n').filter(Boolean) };
}

// ---------------------------------------------------------------- scripts/demarrer-dev.sh
describe('scripts/demarrer-dev.sh (une commande, docker simulé)', () => {
  function demarrer(env = {}, volumes = []) {
    const bin = dossier();
    const sim = simulerDocker(bin, volumes);
    const r = spawnSync('bash', [join(racine, 'scripts/demarrer-dev.sh')], {
      encoding: 'utf8',
      timeout: DELAI_SCRIPTS_MS,
      env: { PATH: `${bin}:${process.env.PATH}`, HOME: bin, PROJET_DEV: PROJET, PAUSE_SANTE: '1', ...env },
    });
    return { r, sim, sortie: r.stdout + r.stderr };
  }

  it('volume créé par la version 8 : code non nul, message français avec « docker volume rm <volume> », volume toujours là, rien démarré', () => {
    const { r, sim } = demarrer({ SONDE_CODE: '62' }, [VOLUME]);
    expect(r.status).toBe(62);
    expect(r.stderr).toMatch(/ÉCHEC : le volume « lmej-dev-test_donnees-mongo » a été créé par une version plus récente de MongoDB/);
    expect(r.stderr).toContain(`\n  docker volume rm ${VOLUME}\n`);
    expect(r.stderr).toMatch(/efface les progressions/);
    expect(r.stderr).toMatch(/Rien n'a été effacé/);
    expect(sim.appels().some((a) => /volume rm|down -v|up -d/.test(a))).toBe(false);
    expect(sim.volumes()).toEqual([VOLUME]); // « docker volume ls » le liste toujours
    // Sonde : conteneur jetable de l'image mongo/ construite, volume en lecture seule, aucun réseau.
    expect(sim.appels()).toContain(`docker run --rm --network none -v ${VOLUME}:/data/db:ro --entrypoint sonder-volume.sh ${PROJET}-mongo`);
  });

  it('Illegal instruction (132) : code 132, message français, volume gardé', () => {
    const { r, sim } = demarrer({ SONDE_CODE: '132' }, [VOLUME]);
    expect(r.status).toBe(132);
    expect(r.stderr).toMatch(/Illegal instruction/);
    expect(r.stderr).toContain(`docker volume rm ${VOLUME}`);
    expect(sim.volumes()).toEqual([VOLUME]);
  });

  it('volume déjà en 4.4 : démarre, aucune alerte, /api/sante 200', () => {
    const { r, sim, sortie } = demarrer({}, [VOLUME]);
    expect(r.status, sortie).toBe(0);
    expect(sortie).not.toMatch(/ÉCHEC|AVERTISSEMENT|non concluante|docker volume rm/);
    expect(sortie).toMatch(/lisible par MongoDB 4\.4\.29/);
    expect(sortie).toMatch(/\/api\/sante : 200 \{"statut":"ok","base":"connectee"\}/);
    expect(sortie).toMatch(/Application prête : http:\/\/localhost:8080\//);
    const appels = sim.appels();
    const indice = (motif) => appels.findIndex((a) => motif.test(a));
    expect(indice(/ build$/)).toBeLessThan(indice(/sonder-volume/));
    expect(indice(/sonder-volume/)).toBeLessThan(indice(/ up -d$/));
    expect(appels).toContain(`docker compose -p ${PROJET} -f docker-compose.yml up -d`);
  });

  it('volume absent : aucune sonde, premier démarrage normal qui crée le volume', () => {
    const { r, sim, sortie } = demarrer();
    expect(r.status, sortie).toBe(0);
    expect(sortie).toMatch(/Volume lmej-dev-test_donnees-mongo absent : premier démarrage/);
    expect(sortie).toMatch(/Volume de données : lmej-dev-test_donnees-mongo/);
    expect(sortie).not.toMatch(/ÉCHEC|AVERTISSEMENT/);
    expect(sim.appels().some((a) => a.includes('sonder-volume'))).toBe(false);
    expect(sim.volumes()).toEqual([VOLUME]);
  });

  it('story #222 : sans PROJET_DEV, projet = « name: » de docker-compose.yml (volume maths-en-jouant-app_donnees-mongo), adresse sur APP_PORT', () => {
    const appli = 'maths-en-jouant-app_donnees-mongo';
    const { r, sim, sortie } = demarrer({ PROJET_DEV: '', APP_PORT: '18085' }, [appli]);
    expect(r.status, sortie).toBe(0);
    expect(sim.appels()).toContain(`docker run --rm --network none -v ${appli}:/data/db:ro --entrypoint sonder-volume.sh maths-en-jouant-app-mongo`);
    expect(sim.appels()).toContain('docker compose -p maths-en-jouant-app -f docker-compose.yml up -d');
    expect(sortie).toMatch(/Application prête : http:\/\/localhost:18085\//);
  });

  it('pré-vérification non concluante : démarrage normal (pas de blocage)', () => {
    const { r, sortie } = demarrer({ SONDE_CODE: '100' }, [VOLUME]);
    expect(r.status, sortie).toBe(0);
    expect(sortie).toMatch(/non concluante \(code 100\)/);
  });

  it.each([
    [{ ETAT_MONGO: 'unhealthy running' }, /ÉCHEC : Le service mongo n'est pas en bonne santé \(santé et état : unhealthy running\)/],
    [{ ETAT_API: ' exited' }, /ÉCHEC : Le service api n'est pas en bonne santé/],
    [{ ETAT_WEB: 'starting running', DELAI_SANTE: '1' }, /ÉCHEC : Le service web .*toujours « starting running » après 1 s/],
    [{ BUILD_CODE: '1' }, /ÉCHEC : la construction des images a échoué/],
    [{ SANTE_CODE: '1' }, /ÉCHEC : \/api\/sante ne répond pas 200/],
  ])('échec %j : code 1, cause nommée', (env, motif) => {
    const { r } = demarrer(env, [VOLUME]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(motif);
  });

  it('Docker inutilisable : code 3, aucune commande Compose', () => {
    const { r, sim } = demarrer({ DOCKER_KO: '1' });
    expect(r.status).toBe(3);
    expect(r.stderr).toMatch(/Docker inutilisable \(permission\)/);
    expect(sim.appels().filter((a) => a.startsWith('docker compose -p'))).toEqual([]);
  });

  it('paramètres invalides : code 2', () => {
    expect(demarrer({ DELAI_SANTE: 'abc' }).r.status).toBe(2);
    expect(demarrer({ FICHIER_COMPOSE: 'absent.yml' }).r.status).toBe(2);
  });

  it('jamais d’effacement : ni « volume rm », ni « down -v » dans le script (seulement affichés)', () => {
    const code = lire('scripts/demarrer-dev.sh')
      .split('\n')
      .filter((l) => !/^\s*#/.test(l) && !/^\s+docker (compose|volume) .*\$/.test(l));
    expect(code.join('\n')).not.toMatch(/^\s*(dc|docker)[^"\n]*\b(volume rm|down -v)/m);
    expect(lire('scripts/demarrer-dev.sh')).not.toMatch(/--wait/);
  });
});

// ---------------------------------------------------------------- docker-compose de développement
describe('Compose de développement : MongoDB 4.4.29 figé par digest, santé par le client mongo', () => {
  it.each(['docker-compose.yml', 'docker-compose.devpilot.yml'])('%s : image mongo/ (mongo:4.4.29@sha256:…), healthcheck « mongo --quiet --eval »', (fichier) => {
    const { services, volumes } = parse(lire(fichier));
    expect(services.mongo.build).toEqual({ context: '.', dockerfile: 'mongo/Dockerfile' });
    expect(lire('mongo/Dockerfile')).toContain(`FROM ${imageMongoFigee()}\n`);
    expect(services.mongo.healthcheck.test).toEqual(['CMD', 'mongo', '--quiet', '--eval', "db.adminCommand('ping')"]);
    expect(services.mongo.volumes).toContain('donnees-mongo:/data/db');
    expect(Object.keys(volumes)).toContain('donnees-mongo');
  });
});

// ---------------------------------------------------------------- recherche des versions (critère de la story)
describe('recherche : fichiers Docker, CI, README et configuration (hors package-lock)', () => {
  const categorie = /(^|\/)(Dockerfile|docker-compose[\w.-]*\.ya?ml|\.dockerignore|README\.md|package\.json|\.env\.example|nginx\.conf|[\w.-]+\.config\.[cm]?js)$|^\.github\/|^scripts\/|^mongo\/|^tests\/|\.sh$/;
  const fichiers = fichiersDuDepot().filter((f) => categorie.test(f) && !/package-lock\.json$/.test(f));

  it('couvre bien ces catégories', () => {
    for (const f of ['mongo/Dockerfile', 'docker-compose.yml', 'docker-compose.devpilot.yml', 'docker-compose.test.yml', '.github/workflows/ci.yml', 'README.md', 'server/package.json', '.env.example']) {
      expect(fichiers, f).toContain(f);
    }
  });

  it('aucune référence aux versions 5, 6, 7 ou 8 de MongoDB, à un autre tag d’image ni au shell moderne', () => {
    expect(rechercherDansDepot(fichiers)).toEqual([]);
  });

  it('mongodb-memory-server : toujours figé en MONGOMS 4.4.29 (config du package.json, preparer-mongodb.sh)', () => {
    const paquets = fichiers.filter((f) => f.endsWith('package.json')).map((f) => [f, JSON.parse(lire(f))]);
    const utilisateurs = paquets.filter(([, p]) => Object.keys({ ...p.dependencies, ...p.devDependencies }).some((d) => d.startsWith('mongodb-memory-server')));
    expect(utilisateurs.map(([f]) => f)).toEqual(['server/package.json']);
    for (const [f, p] of utilisateurs) expect(p.config?.mongodbMemoryServer?.version, f).toBe(versionMongoProduction());
    expect(lire('scripts/preparer-mongodb.sh')).toMatch(/echo "export MONGOMS_VERSION=\$VERSION_MONGO"/);
  });
});

// ---------------------------------------------------------------- scripts/preuve-demarrage-wsl2.sh
describe('scripts/preuve-demarrage-wsl2.sh (poste du décideur, docker simulé)', () => {
  /** Dépôt factice : vrais scripts de démarrage + docker-compose.yml ; capture, navigateur et e2e simulés. */
  function depotFactice() {
    const d = dossier();
    for (const f of ['scripts/preuve-demarrage-wsl2.sh', 'scripts/demarrer-dev.sh', 'scripts/attente-services.sh', 'scripts/etat-docker.sh', 'docker-compose.yml']) {
      mkdirSync(dirname(join(d, f)), { recursive: true });
      copyFileSync(join(racine, f), join(d, f));
    }
    mkdirSync(join(d, 'client'));
    writeFileSync(
      join(d, 'scripts/capture-accueil.mjs'),
      // Story #227 : comme la vraie capture (Chromium), échoue si chromium n'a pas été préparé AVANT elle.
      "import { existsSync, readFileSync, writeFileSync } from 'node:fs';\n" +
        "const prepares = existsSync('../navigateurs-prepares') ? readFileSync('../navigateurs-prepares', 'utf8').split('\\n') : [];\n" +
        "if (!prepares.includes('chromium')) { console.log('Chromium absent : navigateur non préparé'); process.exit(1); }\n" +
        "writeFileSync(process.argv[3], 'png');\nconsole.log(`Opérations affichées : ${process.env.OPERATIONS ?? 'Addition, Soustraction, Multiplication, Division'}`);\n",
    );
    ecrireExecutable(join(d, 'scripts/preparer-navigateur.sh'), 'echo "$1" >> "$(dirname "$0")/../navigateurs-prepares"; echo "export NAVIGATEUR_PREPARE=$1"');
    return d;
  }

  function prouver(env = {}, volumes = [VOLUME], args = []) {
    const depot = depotFactice();
    const bin = dossier();
    const sim = simulerDocker(bin, volumes);
    ecrireExecutable(join(bin, 'curl'), 'echo \'{"statut":"ok"}\' > "$3"; printf "%s" "${CODE_HTTP:-200}"');
    ecrireExecutable(join(bin, 'npx'), 'echo "E2E_URL=$E2E_URL E2E_NAVIGATEURS=$E2E_NAVIGATEURS npx $*"; echo "  1 passed (12.0s)"; exit ${E2E_CODE:-0}');
    const sortie = join(depot, 'preuve.md');
    const r = spawnSync('bash', [join(depot, 'scripts/preuve-demarrage-wsl2.sh'), ...args], {
      encoding: 'utf8',
      timeout: 60_000,
      env: { PATH: `${bin}:${process.env.PATH}`, HOME: bin, PROJET_DEV: PROJET, PAUSE_SANTE: '1', SORTIE_PREUVE: sortie, CAPTURE_ACCUEIL: join(depot, 'accueil.png'), ...env },
    });
    const preuve = existsSync(sortie) ? readFileSync(sortie, 'utf8') : null;
    return { r, preuve, sim, depot };
  }

  it('volume 4.4 : tous les critères OK, sorties brutes, grep -c avx, versions, ps healthy, progression relue', () => {
    const { r, preuve, depot } = prouver();
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(preuve).toMatch(/^# Preuve : démarrage sur le poste WSL2 avec MongoDB 4\.4\.29\n\nStatut : CONFORME\n/);
    expect(preuve).toContain('$ grep -c avx /proc/cpuinfo');
    expect(preuve).toContain('$ docker version');
    expect(preuve).toContain('Docker Compose version v2.40.3');
    expect(preuve).toContain('Version du serveur MongoDB (db.version()) : 4.4.29');
    expect(preuve).toMatch(/lmej-dev-test-mongo-1 +mongo +Up 1 minute \(healthy\)/);
    expect(preuve).toContain('GET http://localhost:8080/api/sante : 200');
    expect(preuve).toContain('E2E_URL=http://localhost:8080/ E2E_NAVIGATEURS=chromium npx playwright test e2e/apiReelle.e2e.js');
    expect(preuve).toContain('progressions en base : 1');
    expect(preuve).toContain('![Accueil sur le poste du décideur](accueil.png)');
    expect(preuve).toMatch(/Cause : aucun échec/);
    expect(preuve).not.toContain('valeur-fictive-mdp');
    expect(existsSync(join(depot, 'accueil.png'))).toBe(true);
    for (const c of ['Une seule commande', 'Serveur MongoDB 4.4.29', 'GET /api/sante : 200', 'quatre opérations', 'apiReelle.e2e.js', 'mongo --eval', '2e démarrage sans aucune alerte']) {
      expect(preuve).toMatch(new RegExp(`\\| [^|]*${c.replace(/[.*+?()[\]]/g, '\\$&')}[^|]* \\| OK \\|`));
    }
  });

  it('story #227 : chromium préparé avant la capture, une fois, même si E2E_NAVIGATEURS en demande d’autres', () => {
    const { r, preuve, depot } = prouver({ E2E_NAVIGATEURS: 'firefox,chromium' });
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(readFileSync(join(depot, 'navigateurs-prepares'), 'utf8')).toBe('chromium\nfirefox\n');
    expect(preuve).toMatch(/\| Accueil React : quatre opérations, capture jointe \| OK \|/);
  });

  it('story #227 : en CI (job preuve-demarrage-wsl2), lieu « runner » écrit dans le fichier et statut en annotation', () => {
    const { r, preuve } = prouver({ GITHUB_ACTIONS: 'true' });
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(preuve).toContain('sur un runner GitHub Actions (job CI preuve-demarrage-wsl2 ; ne remplace pas la preuve du poste WSL2 du décideur)');
    expect(preuve).toContain('![Accueil sur le runner GitHub Actions](accueil.png)');
    expect(preuve).not.toContain('Accueil sur le poste du décideur');
    expect(r.stdout).toContain('::notice title=preuve-demarrage-wsl2::Statut : CONFORME (runner GitHub Actions');
    expect(prouver().r.stdout).not.toContain('::notice');
  });

  it('volume de la version 8 sans --remise-a-zero : échec consigné (code 62, cause, volume dans docker volume ls), rien effacé, NON CONFORME', () => {
    const { r, preuve, sim } = prouver({ SONDE_CODE: '62' });
    expect(r.status).toBe(1);
    expect(preuve).toMatch(/Statut : NON CONFORME/);
    expect(preuve).toMatch(/Code de sortie : 62\./);
    expect(preuve).toMatch(/Cause : 62 « featureCompatibilityVersion » : volume lmej-dev-test_donnees-mongo créé par la version 8 de MongoDB/);
    expect(preuve).toMatch(/local +lmej-dev-test_donnees-mongo/);
    expect(preuve).toMatch(/\| Volume de la version 8 : .* \| OK \|/);
    expect(preuve).toMatch(/relancer avec --remise-a-zero/);
    expect(sim.volumes()).toEqual([VOLUME]);
    expect(sim.appels().some((a) => a.includes('volume rm'))).toBe(false);
  });

  it('avec --remise-a-zero : down (sans -v) puis docker volume rm, redémarrage qui recrée le volume', () => {
    // La sonde répond 62 au premier passage seulement (volume de la version 8), puis le volume neuf est absent.
    const { r, preuve, sim } = prouver({ SONDE_CODE: '62' }, [VOLUME], ['--remise-a-zero']);
    expect(preuve).toContain(`$ docker volume rm ${VOLUME}`);
    expect(sim.appels()).toContain(`docker volume rm ${VOLUME}`);
    expect(sim.appels()).toContain(`docker compose -p ${PROJET} -f docker-compose.yml down`);
    expect(preuve).toMatch(/Volume lmej-dev-test_donnees-mongo absent : premier démarrage/);
    // Le 2e démarrage resonde le volume recréé : la sonde simulée répond toujours 62 → critère non conforme ici.
    expect(r.status).toBe(1);
  });

  it.each([
    [{ CODE_HTTP: '502' }, /\| GET \/api\/sante : 200 \| NON CONFORME \(code HTTP 502\) \|/],
    [{ E2E_CODE: '1' }, /\| apiReelle\.e2e\.js .* \| NON CONFORME \(code 1\) \|/],
    [{ PROGRESSIONS: '0' }, /\| Progression relue .* \| NON CONFORME \(aucune progression relue/],
    [{ OPERATIONS: 'Addition' }, /\| Accueil React .* \| NON CONFORME \(quatre opérations absentes\) \|/],
  ])('%j → critère NON CONFORME, code 1', (env, motif) => {
    const { r, preuve } = prouver(env);
    expect(r.status).toBe(1);
    expect(preuve).toMatch(motif);
  });

  it('journal d’échec fourni (JOURNAL_ECHEC + CODE_ECHEC) : consigné tel quel, cause AVX reconnue', () => {
    const journal = join(dossier(), 'echec.txt');
    writeFileSync(journal, 'mongo-1  | Illegal instruction (core dumped)\nmongo-1 exited with code 132\n');
    const { preuve } = prouver({ JOURNAL_ECHEC: journal, CODE_ECHEC: '132' });
    expect(preuve).toContain('mongo-1  | Illegal instruction (core dumped)');
    expect(preuve).toMatch(/Cause : 132 « Illegal instruction » : instructions AVX absentes/);
  });

  it('Docker inutilisable : code 3, rien écrit ; option inconnue : code 2', () => {
    const a = prouver({ DOCKER_KO: '1' });
    expect(a.r.status).toBe(3);
    expect(a.preuve).toBeNull();
    expect(prouver({}, [VOLUME], ['--effacer']).r.status).toBe(2);
  });
});

// ---------------------------------------------------------------- preuve versionnée et documentation
describe('preuve versionnée et documentation (story #219)', () => {
  const preuve = lire('docs/preuves/demarrage-wsl2-mongo44.md');

  it('preuve : statut explicite, jamais de sortie inventée tant qu’elle est EN ATTENTE', () => {
    const statut = /^Statut : (EN ATTENTE|CONFORME|NON CONFORME)$/m.exec(preuve)?.[1];
    expect(statut).toBeDefined();
    expect(preuve).toContain('./scripts/preuve-demarrage-wsl2.sh');
    if (statut === 'EN ATTENTE') {
      expect(preuve).not.toMatch(/```text/);
    } else {
      for (const section of ['## Critères', '## Environnement', '## Échec actuel du démarrage', '## Démarrage en une commande', '## Accueil', '## Progression relue en base (mongo --eval)']) {
        expect(preuve).toContain(section);
      }
      expect(preuve).toContain('$ grep -c avx /proc/cpuinfo');
    }
    if (statut === 'CONFORME') expect(preuve).not.toMatch(/\| NON CONFORME/);
  });

  it('README : démarrage en une commande et remise à zéro unique du volume (quand, commande, effacement)', () => {
    const readme = lire('README.md');
    const section = readme.split(/^## /m).find((s) => s.startsWith('Démarrer en développement'));
    expect(section).toBeDefined();
    expect(section).toContain('./scripts/demarrer-dev.sh');
    expect(section).toMatch(/docker volume rm /);
    expect(section).toMatch(/featureCompatibilityVersion/);
    expect(section).toMatch(/efface .*progressions/);
  });

  // Story #227 : le script de preuve rejoué avec le vrai Docker du runner ; la preuve versionnée reste celle du poste.
  it('job CI preuve-demarrage-wsl2 : client installé, script réel, fichier et capture hors dépôt, artefact gardé', () => {
    const ci = parse(lire('.github/workflows/ci.yml'));
    const job = ci.jobs['preuve-demarrage-wsl2'];
    expect(job).toBeDefined();
    expect(job['timeout-minutes']).toBeLessThanOrEqual(60);
    expect(job.services).toBeUndefined();
    const runs = job.steps.map((e) => e.run).filter(Boolean);
    expect(job.steps.find((e) => e.run === 'npm ci')?.['working-directory']).toBe('client');
    const lancement = runs.find((r) => r.includes('scripts/preuve-demarrage-wsl2.sh'));
    expect(lancement).toBe('SORTIE_PREUVE="$RUNNER_TEMP/preuve-demarrage-wsl2/preuve.md" CAPTURE_ACCUEIL="$RUNNER_TEMP/preuve-demarrage-wsl2/demarrage-wsl2-accueil.png" bash scripts/preuve-demarrage-wsl2.sh');
    expect(runs.indexOf(lancement)).toBeGreaterThan(runs.indexOf('npm ci'));
    const artefact = job.steps.find((e) => e.with?.name === 'preuve-demarrage-wsl2');
    expect(artefact?.if).toBe('always()');
    expect(artefact.with.path).toBe('${{ runner.temp }}/preuve-demarrage-wsl2');
    expect(JSON.stringify(job)).not.toContain('docs/preuves');
    expect(JSON.stringify(job)).not.toContain('--remise-a-zero');
  });

  it('preuve versionnée du poste toujours EN ATTENTE tant que le décideur ne l’a pas produite (aucune sortie du runner)', () => {
    if (/^Statut : EN ATTENTE$/m.test(preuve)) expect(preuve).not.toMatch(/runner GitHub Actions/);
    expect(preuve).not.toMatch(/^Produite par .* sur un runner GitHub Actions/m);
  });

  it('scripts vérifiés par shellcheck (CI et devpilot-verify.sh)', () => {
    for (const f of ['scripts/demarrer-dev.sh', 'scripts/preuve-demarrage-wsl2.sh', 'mongo/sonder-volume.sh']) {
      expect(lire('.github/workflows/ci.yml'), f).toContain(f);
      expect(lire('devpilot-verify.sh'), f).toContain(f);
    }
  });
});
