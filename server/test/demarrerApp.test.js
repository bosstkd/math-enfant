// Story #221 : ./demarrer-app.sh, démarrage de toute l'application avec contrôles préalables. Exécuté dans un dépôt
// factice (vrais scripts + vrai docker-compose.yml) avec docker et systemctl simulés, faux /proc/cpuinfo,
// /proc/version et /etc/wsl.conf, faux .env et override ; le port occupé l'est réellement (serveur TCP local).
// Les références aux versions récentes de MongoDB sont construites à l'exécution (détecteur referencesMongo.js).
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DELAI_SCRIPTS_MS } from './delaisScripts.js';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const lire = (f) => readFileSync(join(racine, f), 'utf8');
const PROJET = 'lmej-app-test';
const VOLUME = `${PROJET}_donnees-mongo`;
/** Image mongo d'un tag donné, écrite « mongo<sep><tag> » sans littéral dans ce fichier. */
const mongo = (tag, sep = ':') => ['mongo', tag].join(sep);

const temporaires = [];
const serveurs = [];
const dossier = () => {
  const d = mkdtempSync(join(tmpdir(), 'maths-app-'));
  temporaires.push(d);
  return d;
};
afterEach(async () => {
  while (temporaires.length) rmSync(temporaires.pop(), { recursive: true, force: true });
  while (serveurs.length) await new Promise((ok) => serveurs.pop().close(ok));
});

const ecouter = (port = 0) =>
  new Promise((ok, ko) => {
    const s = createServer((c) => c.destroy());
    s.once('error', ko);
    s.listen(port, '127.0.0.1', () => ok(s));
  });
/** Port libre (ouvert puis refermé aussitôt). */
const portLibre = async () => {
  const s = await ecouter();
  const { port } = s.address();
  await new Promise((ok) => s.close(ok));
  return port;
};
/** Port réellement occupé pendant le test. */
const portOccupe = async () => {
  const s = await ecouter();
  serveurs.push(s);
  return s.address().port;
};

const ecrireExecutable = (chemin, corps) => {
  mkdirSync(dirname(chemin), { recursive: true });
  writeFileSync(chemin, `#!/usr/bin/env bash\n${corps}\n`);
  chmodSync(chemin, 0o755);
};
const ecrire = (chemin, texte) => {
  mkdirSync(dirname(chemin), { recursive: true });
  writeFileSync(chemin, texte);
};

const CPU_AVX = 'processor\t: 0\nflags\t\t: fpu vme sse sse2 avx avx2 f16c\n\nprocessor\t: 1\nflags\t\t: fpu vme sse sse2 avx avx2 f16c\n';
const CPU_SANS_AVX = 'processor\t: 0\nflags\t\t: fpu vme sse sse2 ssse3 sse4_1 sse4_2\n';
const NOYAU_WSL = 'Linux version 6.6.87.2-microsoft-standard-WSL2 (root@machine) #1 SMP\n';
const NOYAU_LINUX = 'Linux version 6.8.0-49-generic (buildd@lcy02) #49-Ubuntu SMP\n';
const WSL_SYSTEMD = '[automount]\nenabled = true\n\n[boot]\nsystemd = true\n';
const IMAGES_SAINES = `${PROJET}-mongo latest\n${PROJET}-api latest\n${mongo('4.4.29', ' ')}\nnode 22-alpine\n`;

/** docker simulé : journal des appels, volumes, conteneurs créés seulement par « up -d ». */
function simuler(bin) {
  const journal = join(bin, 'appels.log');
  writeFileSync(journal, '');
  writeFileSync(join(bin, 'volumes'), `${VOLUME}\n`);
  ecrireExecutable(
    join(bin, 'docker'),
    `a="$*"; echo "docker \${a//$'\\n'/ }" >> "${journal}"
v="${bin}/volumes"; cree="${bin}/cree"
case "$*" in
  info) [ "\${DOCKER_KO:-0}" = 0 ] || { echo "permission denied" >&2; exit 1; } ;;
  "info --format "*) echo "\${OS_DOCKER:-Ubuntu 24.04.1 LTS}" ;;
  "compose version") echo "Docker Compose version v2.40.3" ;;
  "image ls "*) [ "\${IMAGES_KO:-0}" = 0 ] || exit 1; printf '%s' "\${IMAGES:-}" ;;
  "volume ls -q "*) cat "$v" ;;
  "volume rm "*) grep -vxF "$3" "$v" > "$v.n"; mv "$v.n" "$v" ;;
  compose\\ *\\ build) exit "\${BUILD_CODE:-0}" ;;
  compose\\ *\\ "up -d") echo "PORT_FRONT=$PORT_FRONT APP_PORT=$APP_PORT" >> "${journal}"; touch "$cree"; exit "\${UP_CODE:-0}" ;;
  compose\\ *"ps -a -q") [ -e "$cree" ] && printf 'id-mongo\\nid-api\\nid-web\\n'; [ -n "\${RESTES:-}" ] && echo "$RESTES"; true ;;
  compose\\ *"ps -a -q "*) [ -e "$cree" ] && echo "id-\${@: -1}"; true ;;
  compose\\ *\\ ps) for s in mongo api web; do echo "${PROJET}-$s-1   $s   Up 1 minute (healthy)"; done ;;
  "inspect --format "*) s=\${@: -1}; s=\${s#id-}; var=ETAT_\${s^^}; echo "\${!var:-healthy running}" ;;
  compose\\ *"logs --no-color mongo") if [ -n "\${LOGS_MONGO:-}" ]; then cat "$LOGS_MONGO"; else echo "Waiting for connections"; fi ;;
  compose\\ *logs*) echo "journal du service" ;;
esac`,
  );
  // systemctl simulé : « enable --now docker » active le service (README « Lancer l'application »).
  ecrireExecutable(
    join(bin, 'systemctl'),
    `[ "$1 $2 $3" = "enable --now docker" ] && { echo "enable --now docker" >> "${journal}"; touch "${bin}/docker-active"; exit 0; }
[ "$1 $2" = "is-enabled docker" ] || exit 1
s=\${SYSTEMCTL_DOCKER:-enabled}; [ -e "${bin}/docker-active" ] && s=enabled
echo "$s"; [ "$s" = enabled ]`,
  );
  ecrireExecutable(join(bin, 'sudo'), 'exec "$@"');
  ecrireExecutable(join(bin, 'sleep'), '/bin/sleep 0.01');
  return {
    appels: () => readFileSync(journal, 'utf8').trim().split('\n').filter(Boolean),
    volumes: () => readFileSync(join(bin, 'volumes'), 'utf8').trim().split('\n').filter(Boolean),
  };
}

/** Dépôt factice : vrais scripts et Compose de l'application, plus les fichiers donnés ({chemin: contenu}). */
function depotFactice(fichiers = {}) {
  const d = dossier();
  for (const f of ['demarrer-app.sh', 'scripts/attente-services.sh', 'scripts/etat-docker.sh', 'docker-compose.yml', 'docker-compose.test.yml', 'mongo/Dockerfile', '.env.example']) {
    mkdirSync(dirname(join(d, f)), { recursive: true });
    copyFileSync(join(racine, f), join(d, f));
  }
  for (const [f, contenu] of Object.entries(fichiers)) ecrire(join(d, f), contenu);
  return d;
}

let PORT;
beforeAll(async () => {
  PORT = await portLibre();
});

/** commande : texte bash lancé à la racine du dépôt factice (défaut : ./demarrer-app.sh) ; volumes : volumes existants. */
function demarrer({ env = {}, fichiers = {}, cpuinfo = CPU_AVX, noyau = NOYAU_WSL, wslConf = WSL_SYSTEMD, commande, volumes } = {}) {
  const depot = depotFactice(fichiers);
  const bin = dossier();
  const sim = simuler(bin);
  if (volumes) writeFileSync(join(bin, 'volumes'), volumes.map((v) => `${v}\n`).join(''));
  const fx = dossier();
  ecrire(join(fx, 'cpuinfo'), cpuinfo);
  ecrire(join(fx, 'version'), noyau);
  if (wslConf !== null) ecrire(join(fx, 'wsl.conf'), wslConf);
  const r = spawnSync('bash', commande === undefined ? [join(depot, 'demarrer-app.sh')] : ['-c', commande], {
    cwd: depot,
    encoding: 'utf8',
    timeout: DELAI_SCRIPTS_MS,
    env: {
      PATH: `${bin}:${process.env.PATH}`,
      HOME: bin,
      PROJET_APP: PROJET,
      PAUSE_SANTE: '1',
      APP_PORT: String(PORT),
      IMAGES: IMAGES_SAINES,
      FICHIER_CPUINFO: join(fx, 'cpuinfo'),
      FICHIER_VERSION_NOYAU: join(fx, 'version'),
      FICHIER_WSL_CONF: join(fx, 'wsl.conf'),
      ...env,
    },
  });
  const cheminJournal = join(depot, 'journaux/demarrage-app.log');
  const journal = existsSync(cheminJournal) ? readFileSync(cheminJournal, 'utf8') : '';
  const lancees = (motif) => sim.appels().filter((a) => motif.test(a));
  return { r, sim, depot, fx, journal, sortie: r.stdout + r.stderr, lancees };
}

describe('./demarrer-app.sh : démarrage normal', () => {
  it('Compose de l’application seulement, santé attendue, URL et port affichés, journal écrit', () => {
    const { r, sortie, journal, lancees, sim } = demarrer();
    expect(r.status, sortie).toBe(0);
    expect(r.stdout).toContain(`Application prête : http://localhost:${PORT}/ (port ${PORT})`);
    expect(r.stdout).toMatch(/Services sains : mongo api web/);
    expect(sortie).not.toMatch(/ÉCHEC|AVERTISSEMENT/);
    expect(lancees(/ up -d$/)).toEqual([`docker compose -p ${PROJET} -f docker-compose.yml up -d`]);
    expect(sim.appels()).toContain(`PORT_FRONT=${PORT} APP_PORT=${PORT}`); // port retenu transmis au Compose
    expect(sim.appels().some((a) => a.includes('docker-compose.test.yml'))).toBe(false);
    const appels = sim.appels();
    const indice = (motif) => appels.findIndex((a) => motif.test(a));
    expect(indice(/^docker image ls/)).toBeLessThan(indice(/ build$/));
    expect(indice(/ build$/)).toBeLessThan(indice(/ up -d$/));
    for (const s of ['mongo', 'api', 'web']) expect(appels).toContain(`docker inspect --format {{.State.Health.Status}} {{.State.Status}} id-${s}`);
    expect(journal).toMatch(/AVX présent/);
    expect(journal).toContain(`Application prête : http://localhost:${PORT}/ (port ${PORT})`);
    expect(journal).toMatch(/Fin du démarrage \(code 0\)/);
  });

  it('story #222 : sans PROJET_APP, projet = « name: » de docker-compose.yml (maths-en-jouant-app), jamais un projet de test', () => {
    const { r, sortie, lancees } = demarrer({ env: { PROJET_APP: '' } });
    expect(r.status, sortie).toBe(0);
    expect(lancees(/ up -d$/)).toEqual(['docker compose -p maths-en-jouant-app -f docker-compose.yml up -d']);
    expect(lancees(/lmej-test|lmej-e2e|les-maths-en-jouant |down -v/)).toEqual([]);
  });

  it('override de l’application présent et sain : inspecté et ajouté au Compose (comme docker compose up)', () => {
    const { r, sortie, lancees } = demarrer({ fichiers: { 'docker-compose.override.yml': 'services:\n  web:\n    environment:\n      DEBUG: "1"\n' } });
    expect(r.status, sortie).toBe(0);
    expect(r.stdout).toMatch(/Fichiers inspectés : docker-compose\.yml docker-compose\.override\.yml mongo\/Dockerfile/);
    expect(lancees(/ up -d$/)).toEqual([`docker compose -p ${PROJET} -f docker-compose.yml -f docker-compose.override.yml up -d`]);
  });

  it('APP_PORT lu dans .env (l’environnement prime), sinon PORT_FRONT, sinon 8080', () => {
    const a = demarrer({ env: { APP_PORT: '' }, fichiers: { '.env': `PORT_FRONT=9999\nAPP_PORT="${PORT}"\r\n` } });
    expect(a.r.status, a.sortie).toBe(0);
    expect(a.r.stdout).toContain(`(port ${PORT})`);
    const b = demarrer({ env: { APP_PORT: '', PORT_FRONT: String(PORT) } });
    expect(b.r.stdout).toContain(`(port ${PORT})`);
    expect(demarrer({ env: { APP_PORT: 'abc' } }).r.status).toBe(2);
  });
});

describe('contrôle AVX (/proc/cpuinfo)', () => {
  it('AVX absent : affiché et journalisé, démarrage poursuivi (MongoDB 4.4.29 sans AVX)', () => {
    const { r, journal, sortie } = demarrer({ cpuinfo: CPU_SANS_AVX });
    expect(r.status, sortie).toBe(0);
    expect(r.stdout).toMatch(/^AVX absent$/m);
    expect(journal).toMatch(/AVX absent/);
    expect(journal).not.toMatch(/AVX présent/);
  });

  it('AVX présent : affiché et journalisé', () => {
    const { r, journal } = demarrer();
    expect(r.stdout).toMatch(/^AVX présent$/m);
    expect(journal).toMatch(/\d{4}-\d\d-\d\d \d\d:\d\d:\d\d AVX présent/);
  });

  it('avx512 seul ne compte pas pour AVX ; fichier illisible = absent', () => {
    expect(demarrer({ cpuinfo: 'flags\t: sse avx512f\n' }).r.stdout).toMatch(/^AVX absent$/m);
    expect(demarrer({ env: { FICHIER_CPUINFO: '/nulle/part' } }).r.stdout).toMatch(/^AVX absent$/m);
  });
});

describe('images MongoDB de version 5 ou plus : code 4, fichier ou image nommés, rien démarré', () => {
  it.each([
    ['docker-compose.override.yml', `services:\n  mongo:\n    image: ${mongo('8.0.4')}\n`, 3],
    ['compose.override.yaml', `services:\n  mongo:\n    image: "${mongo('7.0')}"\n`, 3],
    ['docker-compose.override.yaml', `services:\n  mongo:\n    image: docker.io/library/${mongo('6.0.19')}\n`, 3],
    ['.env', `PORT=3000\nIMAGE_BASE=${mongo('latest')}\n`, 2],
    ['.env', 'IMAGE_BASE=mongo\n', 1], // sans tag : la version la plus récente
  ])('%s : référence nommée avec sa ligne', (fichier, contenu, ligne) => {
    const { r, lancees, journal } = demarrer({ fichiers: { [fichier]: contenu } });
    expect(r.status).toBe(4);
    expect(r.stderr).toMatch(new RegExp(`ÉCHEC : image MongoDB de version 5 ou plus référencée dans ${fichier.replace(/\./g, '\\.')} \\(ligne ${ligne}\\)`));
    expect(r.stderr).toMatch(/utilise uniquement MongoDB 4\.4\.29/);
    expect(journal).toMatch(/ÉCHEC : image MongoDB de version 5 ou plus/);
    expect(lancees(/ (build|up -d)$/)).toEqual([]);
  });

  it('docker-compose.yml modifié pour une image récente : nommé', () => {
    const compose = lire('docker-compose.yml').replace('  mongo:\n', `  mongo:\n    image: ${mongo('8.0')}\n`);
    const { r } = demarrer({ fichiers: { 'docker-compose.yml': compose } });
    expect(r.status).toBe(4);
    expect(r.stderr).toContain(`référencée dans docker-compose.yml (ligne `);
    expect(r.stderr).toContain(mongo('8.0'));
  });

  it('image récente présente dans le cache (docker image ls) : nommée, commande de retrait affichée sans être exécutée', () => {
    const { r, lancees } = demarrer({ env: { IMAGES: `${IMAGES_SAINES}${mongo('8.0.4', ' ')}\n` } });
    expect(r.status).toBe(4);
    expect(r.stderr).toContain(`présente dans le cache Docker (docker image ls) : ${mongo('8.0.4')}`);
    expect(r.stderr).toContain(`docker image rm ${mongo('8.0.4')}`);
    expect(lancees(/image rm|rmi|build|up -d/)).toEqual([]);
  });

  it('aucun faux positif : URI mongodb://mongo:27017, ligne commentée, image du projet, mongo 4.4.29 du cache', () => {
    const { r, sortie } = demarrer({
      fichiers: {
        '.env': 'MONGODB_URI=mongodb://mongo:27017/maths-en-jouant\n# IMAGE=' + mongo('8.0') + '\n',
        'compose.override.yml': `services:\n  api:\n    environment:\n      MONGODB_URI: mongodb://mongo:27017/x\n    depends_on:\n      mongo:\n        condition: service_healthy\n`,
      },
      env: { IMAGES: `${IMAGES_SAINES}registre.local:5000/${mongo('4.4.29', ' ')}\n${mongo('<none>', ' ')}\n` },
    });
    expect(r.status, sortie).toBe(0);
    expect(r.stdout).toMatch(/aucune image MongoDB de version 5 ou plus/);
  });

  it('docker image ls en échec : avertissement, démarrage poursuivi', () => {
    const { r, sortie } = demarrer({ env: { IMAGES_KO: '1' } });
    expect(r.status, sortie).toBe(0);
    expect(r.stderr).toMatch(/AVERTISSEMENT : « docker image ls » a échoué/);
  });
});

describe('port déjà occupé : code 5 avant tout docker compose up', () => {
  it('port de l’environnement occupé : port nommé, APP_PORT dans .env expliqué, aucun conteneur (ps -a vide)', async () => {
    const occupe = await portOccupe();
    const { r, lancees, journal, sim } = demarrer({ env: { APP_PORT: String(occupe) } });
    expect(r.status).toBe(5);
    expect(r.stderr).toContain(`ÉCHEC : le port ${occupe} est déjà occupé`);
    expect(r.stderr).toMatch(/dans le fichier \.env[\s\S]*écrire APP_PORT=\d+ puis relancer \.\/demarrer-app\.sh/);
    expect(r.stdout).toContain(`Aucun conteneur créé (docker compose -p ${PROJET} -f docker-compose.yml ps -a : vide)`);
    expect(lancees(/ (build|up)/)).toEqual([]);
    expect(sim.appels()).toContain(`docker compose -p ${PROJET} -f docker-compose.yml ps -a -q`);
    expect(journal).toContain(`le port ${occupe} est déjà occupé`);
  });

  it('APP_PORT de .env occupé : même arrêt', async () => {
    const occupe = await portOccupe();
    const { r, lancees } = demarrer({ env: { APP_PORT: '' }, fichiers: { '.env': `APP_PORT=${occupe}\n` } });
    expect(r.status).toBe(5);
    expect(r.stderr).toContain(`le port ${occupe} est déjà occupé`);
    expect(lancees(/ up/)).toEqual([]);
  });

  it('conteneurs du projet déjà présents : signalés (application peut-être déjà démarrée)', async () => {
    const occupe = await portOccupe();
    const { r } = demarrer({ env: { APP_PORT: String(occupe), RESTES: 'id-ancien' } });
    expect(r.status).toBe(5);
    expect(r.stderr).toMatch(/existent déjà : l'application est peut-être déjà démarrée/);
  });
});

describe('volume créé par la version 8 de MongoDB (journal « featureCompatibilityVersion »)', () => {
  it('message français, commande exacte « docker volume rm <volume> » affichée, jamais exécutée, volume toujours là', () => {
    const logs = join(dossier(), 'mongo.log');
    writeFileSync(
      logs,
      'mongo-1  | {"s":"F","c":"CONTROL","msg":"UPGRADE PROBLEM: Found an invalid featureCompatibilityVersion document (ERROR: Location4926900: Invalid featureCompatibilityVersion document"}\n',
    );
    const { r, sim, journal } = demarrer({ env: { ETAT_MONGO: ' exited', LOGS_MONGO: logs } });
    expect(r.status).toBe(62);
    expect(r.stderr).toMatch(/ÉCHEC : Le service mongo n'est pas en bonne santé/);
    expect(r.stderr).toContain(`ÉCHEC : MongoDB 4.4.29 refuse d'ouvrir le volume de données « ${VOLUME} »`);
    expect(r.stderr).toMatch(/créé par une version plus récente de MongoDB/);
    expect(r.stderr).toContain(`\n  docker volume rm ${VOLUME}\n`);
    expect(r.stderr).toMatch(/Rien n'a été effacé/);
    expect(sim.appels().some((a) => /volume rm|down/.test(a))).toBe(false);
    expect(sim.volumes()).toEqual([VOLUME]);
    expect(journal).toContain(`docker volume rm ${VOLUME}`);
  });

  // Story #233 : le libellé réel du journal dépend de la version qui a écrit le volume (fichiers WiredTiger refusés
  // avant toute lecture de featureCompatibilityVersion) : mêmes motifs que la sonde mongo/sonder-volume.sh.
  it.each([
    'mongo-1  | {"s":"E","c":"STORAGE","msg":"WiredTiger error","attr":{"message":"unsupported WiredTiger file version: this build only supports versions up to 10, and the file is version 11"}}',
    'mongo-1  | {"s":"F","c":"STORAGE","msg":"WiredTiger version mismatch"}',
    'mongo-1  | Version incompatibility detected',
  ])('journal « %s » : code 62, ligne du journal citée', (ligne) => {
    const logs = join(dossier(), 'mongo.log');
    writeFileSync(logs, `mongo-1  | Waiting for connections\n${ligne}\n`);
    const { r, sim } = demarrer({ env: { ETAT_MONGO: ' restarting', LOGS_MONGO: logs } });
    expect(r.status, r.stderr).toBe(62);
    expect(r.stderr).toContain(`Journal de mongo : ${ligne}`);
    expect(r.stderr).toContain(`\n  docker volume rm ${VOLUME}\n`);
    expect(sim.volumes()).toEqual([VOLUME]);
  });

  it('motifs du volume incompatible identiques à ceux de la sonde mongo/sonder-volume.sh', () => {
    const motifs = (f) => lire(f).match(/^MOTIFS_INCOMPATIBLE='([^']+)'$/m)?.[1];
    expect(motifs('demarrer-app.sh')).toBeTruthy();
    expect(motifs('demarrer-app.sh')).toBe(motifs('mongo/sonder-volume.sh'));
  });

  it('autre panne de mongo (journal sans featureCompatibilityVersion) : code 1, service nommé, aucun message de volume', () => {
    const { r } = demarrer({ env: { ETAT_MONGO: 'unhealthy running' } });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/ÉCHEC : Le service mongo n'est pas en bonne santé \(santé et état : unhealthy running\)/);
    expect(r.stderr).not.toMatch(/docker volume rm/);
  });
});

describe('service non sain dans le délai : nommé (modèle #207/#208)', () => {
  it.each([
    [{ ETAT_API: 'unhealthy running' }, /ÉCHEC : Le service api n'est pas en bonne santé \(santé et état : unhealthy running\)/],
    [{ ETAT_WEB: 'starting running', DELAI_SANTE: '1' }, /ÉCHEC : Le service web n'est pas en bonne santé \(toujours « starting running » après 1 s\)/],
    [{ UP_CODE: '1', ETAT_API: 'starting running' }, /ÉCHEC : Le service (mongo|api) n'est pas en bonne santé \(docker compose up a échoué \(code 1\)/],
    [{ BUILD_CODE: '1' }, /ÉCHEC : la construction des images a échoué/],
  ])('%j : code 1', (env, motif) => {
    const { r, journal } = demarrer({ env });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(motif);
    expect(journal).toMatch(/ÉCHEC/);
  });

  it('Docker inutilisable : code 3 après les contrôles AVX et WSL, aucune commande Compose', () => {
    const { r, lancees } = demarrer({ env: { DOCKER_KO: '1' } });
    expect(r.status).toBe(3);
    expect(r.stderr).toMatch(/Docker inutilisable \(permission\)/);
    expect(lancees(/^docker compose -p/)).toEqual([]);
    // AVX et redémarrage avec WSL contrôlés avant : l'avertissement explique aussi un Docker arrêté.
    expect(r.stdout).toMatch(/AVX présent[\s\S]*systemd=true dans .*service docker activé/);
  });
});

describe('redémarrage de Docker avec WSL : avertissement seulement, rien modifié', () => {
  it('systemd=true dans [boot] et service docker activé : confirmé', () => {
    const { r } = demarrer();
    expect(r.stdout).toMatch(/systemd=true dans .*wsl\.conf et service docker activé/);
  });

  it('Docker Desktop : confirmé sans regarder wsl.conf', () => {
    const { r, sortie } = demarrer({ env: { OS_DOCKER: 'Docker Desktop' }, wslConf: null });
    expect(r.status, sortie).toBe(0);
    expect(r.stdout).toMatch(/Docker Desktop détecté/);
    expect(sortie).not.toMatch(/AVERTISSEMENT/);
  });

  it.each([
    ['wsl.conf sans systemd', { wslConf: '[automount]\nsystemd=true\n[boot]\ncommand = echo\n' }, /systemd=true absent de la section \[boot\]/],
    ['wsl.conf absent', { wslConf: null }, /systemd=true absent/],
    ['service docker désactivé', { env: { SYSTEMCTL_DOCKER: 'disabled' } }, /service docker non activé \(systemctl is-enabled docker : disabled\)/],
  ])('%s : AVERTISSEMENT en français + marche à suivre, démarrage poursuivi, fichier inchangé', (_, options, cause) => {
    const { r, fx, journal } = demarrer(options);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stderr).toMatch(/AVERTISSEMENT : Docker risque de ne pas redémarrer avec WSL/);
    expect(r.stderr).toMatch(cause);
    expect(r.stderr).toMatch(/Rien n'a été modifié[\s\S]*\[boot\]\n\s+systemd=true[\s\S]*wsl --shutdown[\s\S]*sudo systemctl enable --now docker/);
    expect(journal).toMatch(/AVERTISSEMENT : Docker risque/);
    if (options.wslConf !== null && options.wslConf !== undefined) expect(readFileSync(join(fx, 'wsl.conf'), 'utf8')).toBe(options.wslConf);
    if (options.wslConf === null) expect(existsSync(join(fx, 'wsl.conf'))).toBe(false);
  });

  it('hors WSL : contrôle sans objet', () => {
    const { r } = demarrer({ noyau: NOYAU_LINUX, wslConf: null });
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/Hors WSL : contrôle du redémarrage de Docker avec WSL sans objet/);
  });
});

describe('script versionné', () => {
  const script = lire('demarrer-app.sh');
  const code = script.split('\n').filter((l) => !/^\s*#/.test(l));

  it('exécutable, à la racine, jamais le Compose des tests, jamais d’effacement exécuté', () => {
    expect(statSync(join(racine, 'demarrer-app.sh')).mode & 0o111).not.toBe(0);
    expect(code.join('\n')).not.toContain('docker-compose.test.yml');
    expect(script).toMatch(/^readonly FICHIER_APP=docker-compose\.yml$/m);
    // Commandes d'effacement : seulement à l'intérieur des messages (lignes affichées), jamais lancées.
    const lancees = code.filter((l) => /^\s*(dc|docker)\b/.test(l) && !/^  docker volume rm \$volume$/.test(l));
    expect(lancees.join('\n')).not.toMatch(/volume rm|image rm|down -v|rmi/);
    expect(script).not.toMatch(/--wait/);
  });

  it('fonctions d’attente et de service en panne communes avec scripts/demarrer-dev.sh', () => {
    for (const f of ['demarrer-app.sh', 'scripts/demarrer-dev.sh']) {
      expect(lire(f), f).toMatch(/^\. "\$racine\/scripts\/attente-services\.sh"$/m);
      expect(lire(f), f).toMatch(/^attendre_services$/m);
      expect(lire(f), f).not.toMatch(/^echec_service\(\)/m);
    }
  });

  it('shellcheck en CI et dans devpilot-verify.sh ; journal ignoré par Git ; APP_PORT dans .env.example', () => {
    for (const f of ['demarrer-app.sh', 'scripts/attente-services.sh']) {
      expect(lire('.github/workflows/ci.yml'), f).toContain(f);
      expect(lire('devpilot-verify.sh'), f).toContain(f);
    }
    expect(lire('.gitignore')).toMatch(/^\/journaux\/$/m);
    expect(lire('.env.example')).toMatch(/^APP_PORT=8080$/m);
  });
});

// Story #224 : chaque commande de la section « Lancer l'application » du README.md est exécutée telle quelle
// (docker, systemctl et sudo simulés, à la racine d'un dépôt factice). Seule adaptation : /etc/wsl.conf → faux fichier.
describe('README « Lancer l’application » : commandes exécutées à la lettre', () => {
  const readme = lire('README.md');
  const section = readme.split(/^## Lancer l'application$/m)[1]?.split('\n## ')[0] ?? '';
  const blocs = [...section.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1].trim());
  const bloc = (motif) => blocs.find((b) => motif.test(b));
  const SANS_PROJET = { PROJET_APP: '', APP_PORT: '' };
  const VOLUME_APP = 'maths-en-jouant-app_donnees-mongo';
  const portEstLibre = (port) =>
    ecouter(port).then(
      (s) => new Promise((ok) => s.close(() => ok(true))),
      () => false,
    );

  it('la section a 5 blocs, tous rejoués ci-dessous', () => {
    expect(blocs).toHaveLength(5);
    expect(blocs[0]).toBe('./demarrer-app.sh');
  });

  it('./demarrer-app.sh : application prête sur http://localhost:8080/ (port par défaut), sinon port occupé nommé', async () => {
    const libre = await portEstLibre(8080);
    const { r, sortie } = demarrer({ commande: blocs[0], env: SANS_PROJET });
    if (libre) {
      expect(r.status, sortie).toBe(0);
      expect(r.stdout).toContain('Application prête : http://localhost:8080/ (port 8080)');
      expect(section).toContain('« Application prête : http://localhost:8080/ (port 8080) »');
      // Commande d'arrêt citée par le README = celle affichée par le script.
      const arret = r.stdout.match(/^Arrêt \(données gardées\) : (.+)$/m)[1];
      expect(section).toContain(`Arrêt, données gardées : \`${arret}\`.`);
    } else {
      expect(r.status, sortie).toBe(5);
      expect(r.stderr).toContain('ÉCHEC : le port 8080 est déjà occupé');
    }
  });

  it('changement de port par APP_PORT dans .env : le script retient le port écrit', async () => {
    const commandes = bloc(/APP_PORT=/);
    const port = commandes.match(/APP_PORT=(\d+)/)[1];
    const libre = await portEstLibre(Number(port));
    const { r, sortie, depot, sim } = demarrer({ commande: commandes, env: SANS_PROJET });
    expect(readFileSync(join(depot, '.env'), 'utf8')).toBe(`${lire('.env.example')}APP_PORT=${port}\n`);
    if (libre) {
      expect(r.status, sortie).toBe(0);
      expect(r.stdout).toContain(`Application prête : http://localhost:${port}/ (port ${port})`);
      expect(sim.appels()).toContain(`PORT_FRONT=${port} APP_PORT=${port}`);
      expect(section).toContain(`<http://localhost:${port}>`);
    } else {
      expect(r.status, sortie).toBe(5);
      expect(r.stderr).toContain(`le port ${port} est déjà occupé`);
    }
    // Rejoué sur un clone qui a déjà un .env : il est gardé, APP_PORT ajouté à la fin.
    const garde = demarrer({ commande: commandes, env: SANS_PROJET, fichiers: { '.env': 'PORT=3000\n' } });
    expect(readFileSync(join(garde.depot, '.env'), 'utf8')).toBe(`PORT=3000\nAPP_PORT=${port}\n`);
  });

  it('données de la version 8 : commandes du README = celles affichées par le script (code 62), puis repart', async () => {
    const logs = join(dossier(), 'mongo.log');
    writeFileSync(logs, 'mongo-1  | UPGRADE PROBLEM: Found an invalid featureCompatibilityVersion document\n');
    const echec = demarrer({ env: { ...SANS_PROJET, APP_PORT: String(PORT), ETAT_MONGO: ' exited', LOGS_MONGO: logs }, volumes: [VOLUME_APP] });
    expect(echec.r.status, echec.sortie).toBe(62);
    const commandes = bloc(/volume rm/).split('\n');
    expect(commandes).toEqual([
      'docker compose -p maths-en-jouant-app -f docker-compose.yml down',
      `docker volume rm ${VOLUME_APP}`,
      './demarrer-app.sh',
    ]);
    for (const c of commandes.slice(0, 2)) expect(echec.r.stderr).toContain(`\n  ${c}\n`);
    expect(echec.r.stderr).toContain('puis relancer : ./demarrer-app.sh');
    expect(echec.sim.volumes()).toEqual([VOLUME_APP]); // rien effacé par le script

    const remise = demarrer({ commande: commandes.join('\n'), env: { ...SANS_PROJET, APP_PORT: String(PORT) }, volumes: [VOLUME_APP] });
    expect(remise.r.status, remise.sortie).toBe(0);
    expect(remise.sim.volumes()).toEqual([]);
    expect(remise.lancees(/ down$| volume rm /)).toEqual(commandes.slice(0, 2));
    expect(section).toMatch(/Attention : ces commandes effacent définitivement les progressions/);
  });

  it('redémarrage avec WSL : wsl.conf complété + service docker activé → confirmé par le script', () => {
    const wslConf = bloc(/wsl\.conf/);
    const activer = bloc(/systemctl enable/);
    expect(wslConf).toBe("printf '[boot]\\nsystemd=true\\n' | sudo tee -a /etc/wsl.conf");
    expect(activer.split('\n')).toEqual(['sudo systemctl enable --now docker', './demarrer-app.sh']);
    const fx = dossier();
    const fichier = join(fx, 'wsl.conf');
    writeFileSync(fichier, '[automount]\nenabled = true\n');
    const { r, sortie, sim } = demarrer({
      commande: `${wslConf.replace('/etc/wsl.conf', fichier)}\n${activer}`,
      env: { ...SANS_PROJET, APP_PORT: String(PORT), SYSTEMCTL_DOCKER: 'disabled', FICHIER_WSL_CONF: fichier },
    });
    expect(r.status, sortie).toBe(0);
    expect(readFileSync(fichier, 'utf8')).toBe('[automount]\nenabled = true\n[boot]\nsystemd=true\n');
    expect(sim.appels()).toContain('enable --now docker');
    expect(r.stdout).toMatch(/systemd=true dans .*wsl\.conf et service docker activé : Docker redémarrera avec WSL\./);
    expect(sortie).not.toMatch(/AVERTISSEMENT/);
    // Sans ces commandes : avertissement du script, dont la marche à suivre est celle du README.
    const avant = demarrer({ env: { APP_PORT: String(PORT), SYSTEMCTL_DOCKER: 'disabled' }, wslConf: null });
    expect(avant.r.stderr).toMatch(/AVERTISSEMENT : Docker risque de ne pas redémarrer avec WSL/);
    expect(avant.r.stderr).toContain('sudo systemctl enable --now docker');
    expect(section).toContain('Docker risque de ne pas redémarrer avec WSL');
  });
});
