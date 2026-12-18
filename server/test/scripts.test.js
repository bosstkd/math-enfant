// Scripts d'exploitation (scripts/, .githooks/) exécutés avec des commandes simulées (docker, gh, git, curl).
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { imageMongoFigee, imageMongoProduction } from './versionMongo.js';
import { DELAI_SCRIPTS_MS } from './delaisScripts.js';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const lire = (chemin) => readFileSync(join(racine, chemin), 'utf8');
const temporaires = [];

function dossierTemporaire() {
  const d = mkdtempSync(join(tmpdir(), 'maths-scripts-'));
  temporaires.push(d);
  return d;
}

afterEach(() => {
  while (temporaires.length) rmSync(temporaires.pop(), { recursive: true, force: true });
});

/** Crée des commandes simulées (bash) dans un dossier placé en tête du PATH ; chaque appel est journalisé. */
function simuler(commandes) {
  const bin = dossierTemporaire();
  const journal = join(bin, 'journal.log');
  writeFileSync(journal, '');
  for (const [nom, corps] of Object.entries(commandes)) {
    const chemin = join(bin, nom);
    // Une ligne de journal par appel (retours à la ligne des arguments remplacés par des espaces).
    writeFileSync(chemin, `#!/usr/bin/env bash\nnl=$'\\n'; a="$*"; echo "${nom} \${a//$nl/ }" >> "${journal}"\n${corps}\n`);
    chmodSync(chemin, 0o755);
  }
  // Sondes de disponibilité (scripts/etat-docker.sh : « docker info », « docker compose version ») non journalisées :
  // seules les commandes qui agissent sont comparées. Elles sont testées à part (etat-docker.sh, tests-conteneurs.sh).
  const appels = () => readFileSync(journal, 'utf8').trim().split('\n').filter((a) => a && !/^docker (info|compose version)$/.test(a));
  return { bin, journal, appels };
}

function executer(script, args, { bin, cwd, env = {}, entree } = {}) {
  const base = { PATH: `${bin}:${process.env.PATH}`, HOME: process.env.HOME };
  return spawnSync('bash', [join(racine, script), ...args], { cwd, env: { ...base, ...env }, encoding: 'utf8', input: entree });
}

describe('mongo/demarrer-mongo.sh (authentification MongoDB active par défaut)', () => {
  // Entrypoint officiel simulé : enregistre son environnement, puis « tourne » brièvement.
  const entrypoint = `printf '%s|%s|%s\n' "$MONGO_INITDB_ROOT_USERNAME" "$MONGO_INITDB_ROOT_PASSWORD" "\${MONGO_INITDB_ROOT_PASSWORD_FILE-absent}" > "$(dirname "$0")/env.txt"
sleep \${DUREE_MONGOD:-0.3}
exit \${CODE_MONGOD:-0}`;
  // Client « mongo » 4.4 simulé : ne répond qu'une fois mongod (entrypoint simulé) démarré, comme le vrai.
  const mongo = '[ -e "$(dirname "$0")/env.txt" ]';
  function demarrer({ existante = false, env = {}, secret } = {}) {
    const sim = simuler({ 'docker-entrypoint.sh': entrypoint, mongo });
    const donnees = dossierTemporaire();
    const secrets = dossierTemporaire();
    const fichier = join(secrets, 'mongo-motdepasse');
    if (existante) writeFileSync(join(donnees, 'WiredTiger'), '');
    if (secret) writeFileSync(fichier, secret);
    const r = executer('mongo/demarrer-mongo.sh', ['mongod'], {
      bin: sim.bin,
      cwd: dossierTemporaire(),
      env: { DOSSIER_DONNEES_MONGO: donnees, MONGO_INITDB_ROOT_PASSWORD_FILE: fichier, ...env },
    });
    const vu = existsSync(join(sim.bin, 'env.txt')) ? readFileSync(join(sim.bin, 'env.txt'), 'utf8').trim().split('|') : [];
    return { r, sim, fichier, vu };
  }

  it('base neuve : mot de passe aléatoire généré dans le volume, compte par défaut, mongod --auth', () => {
    const { r, sim, fichier, vu } = demarrer();
    expect(r.status, r.stderr + r.stdout).toBe(0);
    const secret = readFileSync(fichier, 'utf8');
    expect(secret).toMatch(/^[0-9a-f]{48}$/);
    expect(vu).toEqual(['maths-en-jouant', secret, 'absent']); // *_FILE retiré (refusé par l'entrypoint officiel)
    expect(sim.appels()).toEqual(['docker-entrypoint.sh mongod --auth']); // aucun compte créé à la main
    expect(r.stdout).not.toContain(secret);
  });

  it('secret de session (SESSION_SECRET de l’API) généré à côté du mot de passe, conservé, jamais affiché', () => {
    const { r, fichier } = demarrer();
    expect(r.status, r.stderr + r.stdout).toBe(0);
    const session = join(dirname(fichier), 'session-secret');
    const secret = readFileSync(session, 'utf8');
    expect(secret).toMatch(/^[0-9a-f]{64}$/);
    expect(r.stdout).not.toContain(secret);
    expect(r.stdout).toContain('Secret de session généré');
    // redémarrage (même volume) : conservé
    const secrets = dirname(fichier);
    const sim = simuler({ 'docker-entrypoint.sh': entrypoint, mongo });
    const encore = executer('mongo/demarrer-mongo.sh', ['mongod'], {
      bin: sim.bin,
      cwd: dossierTemporaire(),
      env: { DOSSIER_DONNEES_MONGO: dossierTemporaire(), MONGO_INITDB_ROOT_PASSWORD_FILE: fichier },
    });
    expect(encore.status).toBe(0);
    expect(readFileSync(join(secrets, 'session-secret'), 'utf8')).toBe(secret);
    expect(encore.stdout).not.toContain('Secret de session généré');
  });

  it('redémarrage : le mot de passe généré est conservé', () => {
    const { r, vu } = demarrer({ secret: 'deja-genere' });
    expect(r.status).toBe(0);
    expect(vu[1]).toBe('deja-genere');
  });

  it('mot de passe fourni (.env) : prioritaire, aucun fichier généré', () => {
    const { r, fichier, vu } = demarrer({ env: { MONGO_INITDB_ROOT_USERNAME: 'admin', MONGO_INITDB_ROOT_PASSWORD: 'fourni' } });
    expect(r.status).toBe(0);
    expect(vu.slice(0, 2)).toEqual(['admin', 'fourni']);
    expect(existsSync(fichier)).toBe(false);
  });

  it('base existante sans authentification : compte créé via l’exception localhost, sans mot de passe en ligne de commande', () => {
    const { r, sim, fichier } = demarrer({ existante: true, env: { DUREE_MONGOD: '2' } }); // dure au-delà d'un « sleep 1 » de la boucle de ping
    expect(r.status, r.stderr).toBe(0);
    const appels = sim.appels();
    // L'entrypoint tourne en arrière-plan : un premier ping peut être journalisé avant lui (ordre non garanti).
    const lancement = appels.indexOf('docker-entrypoint.sh mongod --auth');
    expect(lancement).toBeGreaterThanOrEqual(0);
    expect(appels.filter((a) => a.startsWith('docker-entrypoint.sh'))).toHaveLength(1);
    expect(appels.some((a) => /^mongo --quiet --eval db\.adminCommand\(\{ ping: 1 \}\)/.test(a))).toBe(true);
    const creation = appels.find((a) => a.includes('createUser'));
    expect(appels.indexOf(creation)).toBeGreaterThan(lancement); // compte créé une fois mongod --auth prêt
    expect(creation).toMatch(/^mongo admin --quiet --eval .*pwd: _getEnv\("MONGO_INITDB_ROOT_PASSWORD"\)/);
    expect(readFileSync(sim.journal, 'utf8')).not.toContain(readFileSync(fichier, 'utf8'));
  });

  it('code de sortie de mongod transmis (Compose redémarre le service)', () => {
    expect(demarrer({ env: { CODE_MONGOD: '3' } }).r.status).toBe(3);
  });

  it('image mongo/ : mongo officiel + ce script en point d’entrée', () => {
    const dockerfile = lire('mongo/Dockerfile');
    expect(dockerfile).toMatch(new RegExp(`^FROM ${imageMongoProduction().replaceAll('.', '\\.')}$`, 'm'));
    expect(imageMongoProduction()).toBe(imageMongoFigee());
    expect(dockerfile).toMatch(/^COPY mongo\/demarrer-mongo\.sh \/usr\/local\/bin\/demarrer-mongo\.sh$/m);
    expect(dockerfile).toMatch(/^ENTRYPOINT \["demarrer-mongo\.sh"\]$/m);
    expect(dockerfile).toMatch(/^CMD \["mongod"\]$/m);
  });
});

describe('scripts/verifier-clone-docker.sh (clone frais sous Docker)', () => {
  const git = 'if [ "$1" = clone ]; then mkdir -p "$4"; printf "PORT=3000\\n" > "$4/.env.example"; touch "$4/docker-compose.yml"; fi';
  const curlOk = `case "$*" in
  *api/sante*) echo '{"statut":"ok","base":"connectee"}' ;;
  *-o*) exit 0 ;;
  *) echo '<!doctype html><title>Les Maths en Jouant</title><script type="module" src="/assets/index-abc.js"></script><div id="root"></div>' ;;
esac`;

  it('suit le déroulé du README dans l’ordre puis nettoie', () => {
    const sim = simuler({ git, docker: 'exit 0', curl: curlOk, sleep: 'exit 0' });
    const r = executer('scripts/verifier-clone-docker.sh', ['/chemin/du/depot'], { bin: sim.bin, cwd: dossierTemporaire() });
    expect(r.status, r.stderr + r.stdout).toBe(0);
    expect(r.stdout).toMatch(/^OK : clone frais/m);
    const appels = sim.appels();
    const index = (motif) => appels.findIndex((a) => motif.test(a));
    expect(appels[0]).toMatch(/^git clone --quiet \/chemin\/du\/depot .*\/math-enfant$/);
    expect(index(/^docker compose -p maths-clone up --build -d$/)).toBeGreaterThan(0);
    expect(appels).toContain('curl -fsS http://localhost:8080/');
    expect(appels).toContain('curl -fsS -o /dev/null http://localhost:8080/assets/index-abc.js');
    expect(appels).toContain('curl -fsS http://localhost:8080/api/sante');
    expect(appels.at(-1)).toMatch(/^docker compose -p maths-clone down -v --remove-orphans$/);
  });

  it('rejouable : projet fixe nettoyé avant le lancement (restes d’un kill -9), port PORT_FRONT suivi', () => {
    const sim = simuler({ git, docker: 'exit 0', curl: curlOk, sleep: 'exit 0' });
    const r = executer('scripts/verifier-clone-docker.sh', ['/chemin/du/depot'], { bin: sim.bin, cwd: dossierTemporaire(), env: { PORT_FRONT: '18080' } });
    expect(r.status, r.stderr + r.stdout).toBe(0);
    const docker = sim.appels().filter((a) => a.startsWith('docker '));
    expect(docker[0]).toBe('docker compose -p maths-clone down -v --remove-orphans');
    expect(docker[1]).toBe('docker compose -p maths-clone up --build -d');
    expect(sim.appels()).toContain('curl -fsS http://localhost:18080/');
  });

  it('dépôt par défaut : celui du README', () => {
    const sim = simuler({ git, docker: 'exit 0', curl: curlOk, sleep: 'exit 0' });
    executer('scripts/verifier-clone-docker.sh', [], { bin: sim.bin, cwd: dossierTemporaire() });
    expect(sim.appels()[0]).toContain('git clone --quiet https://github.com/bosstkd/math-enfant.git ');
    expect(lire('README.md')).toContain('git clone https://github.com/bosstkd/math-enfant.git');
  });

  it('échoue si l’accueil ne répond pas, et nettoie quand même', () => {
    const sim = simuler({ git, docker: 'exit 0', curl: 'exit 7', sleep: 'exit 0' });
    const r = executer('scripts/verifier-clone-docker.sh', [], { bin: sim.bin, cwd: dossierTemporaire() });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/ÉCHEC : l'accueil ne répond pas/);
    expect(sim.appels().at(-1)).toMatch(/down -v/);
  });

  it('échoue si l’API ou la base est indisponible', () => {
    const curl = curlOk.replace('"base":"connectee"', '"base":"indisponible"');
    const sim = simuler({ git, docker: 'exit 0', curl, sleep: 'exit 0' });
    const r = executer('scripts/verifier-clone-docker.sh', [], { bin: sim.bin, cwd: dossierTemporaire() });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/API ou base indisponible/);
  });

  it('est exécuté par la CI sur le commit en cours', () => {
    const ci = lire('.github/workflows/ci.yml');
    expect(ci).toMatch(/^  clone-docker:\n/m);
    expect(ci).toContain('bash scripts/verifier-clone-docker.sh "$GITHUB_WORKSPACE"');
  });
});

describe('scripts/verifier-compose-devpilot.sh (environnement DevPilot sous Docker)', () => {
  const html = '<!doctype html><title>Les Maths en Jouant</title><script type="module" src="/test/les-maths-en-jouant/assets/index-abc.js"></script><div id="root"></div>';
  const conf = 'resolver 127.0.0.11 valid=10s ipv6=off;\\n  location /api/ {\\n    set \\$relais_api http://api:3000;\\n    proxy_pass \\$relais_api;\\n    proxy_set_header Host \\$host;\\n  }';
  // Santé lue par « docker inspect » sur l'id renvoyé par « compose ps -a -q <service> » (ETAT_MONGO|API|WEB,
  // défaut « healthy running » ; ABSENTS = services sans conteneur). « up » dure UP_DUREE s puis sort avec UP_CODE.
  const docker = `case "$*" in
  *" build") echo "sortie de construction"; [ -z "\${BUILD_CODE:-}" ] || { echo "failed to solve: process exited with code 1"; exit \${BUILD_CODE}; } ;;
  *" up -d --build") echo "sortie de up"; [ -z "\${UP_DUREE:-}" ] || /bin/sleep "\${UP_DUREE}"; exit \${UP_CODE:-0} ;;
  *" ps -a -q mongo"|*" ps -a -q api"|*" ps -a -q web") s="\${a##* }"; case " \${ABSENTS:-} " in *" $s "*) ;; *) echo "id-$s" ;; esac ;;
  "inspect --format {{.State.Health.Status}} {{.State.Status}} id-mongo") echo "\${ETAT_MONGO:-healthy running}" ;;
  "inspect --format {{.State.Health.Status}} {{.State.Status}} id-api") [ -z "\${LENTEUR_API:-}" ] || /bin/sleep "\${LENTEUR_API}"; echo "\${ETAT_API:-healthy running}" ;;
  "inspect --format {{.State.Health.Status}} {{.State.Status}} id-web") echo "\${ETAT_WEB:-healthy running}" ;;
  "ps -a -q --filter label=com.docker.compose.project=les-maths-en-jouant") echo "\${RESTES:-}" ;;
  *" logs --tail 50 "*) echo "journal du service \${a##* }" ;;
  *" logs --no-color --tail 15 "*) printf 'ligne 1 de %s\\nligne 2 à 100%%\\n' "\${a##* }" ;;
  *"exec -T web cat /etc/nginx/conf.d/default.conf"*) printf "\${CONF:-${conf}}\\n" ;;
  *" logs api"*) [ "\${SANS_REESSAI:-0}" = 1 ] || printf 'MongoDB indisponible\\nMongoDB indisponible\\nMongoDB indisponible\\n' ;;
  *"exec -T mongo mongo --quiet --eval db.getSiblingDB"*) exit \${SANS_AUTH:-1} ;;
  *"exec -T web wget -q -S"*manifest.webmanifest*) printf "\${ENTETES_MANIFESTE:-  HTTP/1.1 200 OK\\n  Content-Type: application/manifest+json\\n}" >&2 ;;
  *"exec -T web wget -q -S"*sw.js*) printf "\${ENTETES_SW:-  HTTP/1.1 200 OK\\n  Cache-Control: no-cache\\n}" >&2 ;;
  *"exec -T web wget"*api/sante*) echo "\${SANTE:-{\\"statut\\":\\"ok\\",\\"base\\":\\"connectee\\"}}" ;;
  *"exec -T web wget"*assets*) exit 0 ;;
  *"exec -T web wget"*) echo '${html}' ;;
  *"exec -T"*" api node"*creerProfilVerification*) echo 0b5f0e2c-8a5d-4c3e-9f1a-2b3c4d5e6f70 ;;
  *"exec -T"*" api node"*api/compte*) echo "\${COOKIE_SIMULE-lmej_session=id.signature}" ;;
  *"exec -T"*" api node"*) exit \${NODE_CODE:-0} ;;
  *) exit 0 ;;
esac`;
  const DC = /^docker compose -p les-maths-en-jouant -f docker-compose\.devpilot\.yml /;
  const sansDc = (appels) => appels.map((a) => a.replace(DC, ''));
  // Pause de la boucle d'attente raccourcie (sleep simulé) ; l'horloge du script (SECONDS) reste réelle.
  const lancer = (env = {}) => {
    const sim = simuler({ docker, sleep: '/bin/sleep 0.05' });
    const debut = Date.now();
    const r = executer('scripts/verifier-compose-devpilot.sh', [], { bin: sim.bin, cwd: dossierTemporaire(), env });
    return { r, appels: sim.appels(), duree: (Date.now() - debut) / 1000 };
  };
  const composeSeul = (appels) => appels.filter((a) => a.startsWith('docker compose'));
  // Processus encore vivants lancés depuis les commandes simulées (lecture de /proc, sans pgrep).
  const processusDe = (bin) =>
    readdirSync('/proc')
      .filter((p) => /^\d+$/.test(p))
      .map((p) => {
        try {
          return readFileSync(`/proc/${p}/cmdline`, 'utf8').replaceAll('\0', ' ');
        } catch {
          return '';
        }
      })
      .filter((c) => c.includes(bin) || /^\/bin\/sleep 60/.test(c));

  it('valide, construit, attend les healthchecks, puis vérifie accueil, préfixe, API et MongoDB', () => {
    const { r, appels } = lancer();
    expect(r.status, r.stderr + r.stdout).toBe(0);
    expect(r.stdout).toMatch(/^OK : environnement DevPilot/m);
    expect(composeSeul(appels).every((a) => DC.test(a))).toBe(true);
    const sans = sansDc(composeSeul(appels));
    // Nettoyage préalable du projet fixe en tout premier (second lancement sans down, kill -9 précédent).
    // « up » tourne en arrière-plan : il peut être journalisé après le premier « ps » de la boucle de santé.
    expect(sans.slice(0, 3)).toEqual(['down -v --remove-orphans', 'config --quiet', 'build']);
    expect(sans.indexOf('up -d --build')).toBeGreaterThan(2);
    expect(r.stdout).toMatch(/^Nettoyage préalable : docker compose -p les-maths-en-jouant down --remove-orphans$/m);
    expect(r.stdout).toMatch(/^Services sains : mongo api web\. Application disponible sur le service web : http:\/\/web:8080\/ .*\/test\/les-maths-en-jouant\//m);
    expect(sans).toContain('exec -T web wget -q -O - http://127.0.0.1:8080/');
    // Le script référencé sous le préfixe est demandé sans le préfixe (retiré par le proxy DevPilot).
    expect(sans).toContain('exec -T web wget -q -O - http://127.0.0.1:8080/assets/index-abc.js');
    expect(sans).toContain('exec -T web wget -q -O - http://127.0.0.1:8080/api/sante');
    // Application installable : en-têtes du manifeste et du service worker lus sur le vrai nginx (story #247).
    expect(sans).toContain('exec -T web wget -q -S -O /dev/null http://127.0.0.1:8080/manifest.webmanifest');
    expect(sans).toContain('exec -T web wget -q -S -O /dev/null http://127.0.0.1:8080/sw.js');
    const session = sans.find((a) => /^exec -T api node .*api\/compte/.test(a));
    expect(session).toContain('http://web:8080/api/session');
    // profil d'enfant créé par le compte de vérification (story #258), après la session
    const creation = sans.findIndex((a) => a.includes('creerProfilVerification'));
    expect(sans[creation]).toMatch(/^exec -T -e COOKIE api node .*http:\/\/web:8080\/api\/profils/);
    expect(creation).toBeGreaterThan(sans.indexOf(session));
    const node = sans.find((a) => /^exec -T (-e \S+ )*api node/.test(a) && !a.includes('creerProfilVerification') && !a.includes('api/compte'));
    expect(node).toMatch(/-e PROFIL=0b5f0e2c-8a5d-4c3e-9f1a-2b3c4d5e6f70 -e COOKIE api node/);
    expect(node).toMatch(/method: "PUT"/);
    expect(node).toContain('http://web:8080/api/profils/');
    expect(sans.at(-1)).toBe('down -v --remove-orphans');
  });

  it('contrôle la configuration nginx réellement générée (substitution API_*, $host intact)', () => {
    const { appels } = lancer();
    expect(appels.some((a) => a.endsWith('exec -T web cat /etc/nginx/conf.d/default.conf'))).toBe(true);
    const { r } = lancer({ CONF: 'resolver 127.0.0.11 valid=10s;\\nset $relais_api http://${API_HOTE}:${API_PORT};' });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/substitution nginx incorrecte \(proxy_pass\)/);
    // Hôte fixe sans résolveur : nginx garderait l'IP de l'API lue au démarrage (502 après son redémarrage).
    expect(lancer({ CONF: 'set $relais_api http://api:3000;\\nproxy_pass $relais_api;' }).r.stderr).toMatch(/substitution nginx incorrecte \(resolver\)/);
    expect(
      lancer({ CONF: 'resolver 127.0.0.11 valid=10s;\\nset $relais_api http://api:3000;\\nproxy_set_header Host ;' }).r.stderr,
    ).toMatch(/remplacées à tort/);
  });

  it('API démarrée sans base : réessaie puis devient prête quand la base revient, sans redémarrage manuel', () => {
    const { r, appels } = lancer();
    expect(r.status, r.stderr).toBe(0);
    const sans = sansDc(appels);
    const i = sans.indexOf('stop mongo');
    expect(i).toBeGreaterThan(0);
    expect(sans.slice(i, i + 2)).toEqual(['stop mongo', 'restart api']);
    expect(sans.indexOf('start mongo')).toBeGreaterThan(sans.indexOf('logs api'));
    // Aucun redémarrage de l'API après le retour de la base, ni plus tard (conversion de la base comprise).
    const apres = sans.slice(sans.indexOf('start mongo'));
    expect(apres.some((a) => /restart api|up .*api/.test(a))).toBe(false);
  });

  it('authentification active par défaut, puis base existante sans compte convertie au redémarrage de mongo', () => {
    const { r, appels } = lancer();
    expect(r.status, r.stderr).toBe(0);
    const sans = sansDc(appels);
    const refus = sans.findIndex((a) => /^exec -T mongo mongo --quiet --eval db\.getSiblingDB/.test(a));
    expect(refus).toBeGreaterThan(sans.indexOf('start mongo'));
    expect(sans).toContain('exec -T api test -s /secrets/mongo-motdepasse');
    const suppression = sans.findIndex((a) => /exec -T mongo mongo admin .*dropUser/.test(a));
    expect(suppression).toBeGreaterThan(refus);
    expect(sans.indexOf('restart mongo')).toBeGreaterThan(suppression);
    expect(sans.findLast((a) => /exec -T mongo mongo --quiet --eval db\.getSiblingDB/.test(a))).toBeDefined();
    expect(sans.findLast((a) => /exec -T .*api node/.test(a))).toMatch(/process\.env\.PROFIL/);
    // Ni activation manuelle ni mot de passe en ligne de commande.
    expect(appels.join('\n')).not.toMatch(/activer-auth|--force-recreate|(?<![0-9a-f])[0-9a-f]{48}(?![0-9a-f])/);
    const ouvert = lancer({ SANS_AUTH: '0' }).r;
    expect(ouvert.status).toBe(1);
    expect(ouvert.stderr).toMatch(/sans identifiants/);
  });

  it('aucune option d’attente de Compose : up -d --build puis docker inspect toutes les 2 s, DELAI_SANTE (120 s par défaut)', () => {
    const script = lire('scripts/verifier-compose-devpilot.sh');
    expect(script).not.toContain('--wait'); // = grep -rn -- '--wait' verifier-compose-devpilot.sh vide
    expect(script).toMatch(/^projet=les-maths-en-jouant$/m);
    expect(script).toMatch(/^DELAI_SANTE=\$\{DELAI_SANTE:-120\}$/m);
    expect(script).toMatch(/^PAUSE_SANTE=2$/m);
    expect(script).toMatch(/^SERVICES=\(mongo api web\)$/m);
    expect(script).toContain(`docker inspect --format '{{.State.Health.Status}} {{.State.Status}}'`);
    expect(script).toMatch(/^trap a_la_sortie EXIT$/m);
    // Groupe du up visé de nouveau après « wait » (enfants nés pendant la création du groupe par setsid).
    expect(script).toMatch(/wait "\$pid_up" 2>\/dev\/null \|\| true\n(?:\s*#.*\n)*\s*kill -TERM -- "-\$pid_up" 2>\/dev\/null \|\| true\n/);
    expect(script).toMatch(/^trap 'interrompre INT 130' INT$/m);
    expect(script).toMatch(/^trap 'interrompre TERM 143' TERM$/m);
    // Services du fichier = services attendus (ordre de démarrage depends_on : mongo → api → web).
    expect(Object.keys(parse(lire('docker-compose.devpilot.yml')).services).sort()).toEqual(['api', 'mongo', 'web']);
  });

  it('attend que chaque service soit healthy (inspect par service), sans relancer up', () => {
    const { r, appels } = lancer({ DELAI_SANTE: '2', ETAT_WEB: 'starting running', UP_DUREE: '0.3' });
    // web reste « starting » : délai dépassé, mais mongo et api ont bien été interrogés à chaque tour.
    expect(r.status).toBe(1);
    expect(appels.filter((a) => a.endsWith('id-mongo')).length).toBeGreaterThan(1);
    expect(appels.filter((a) => /up -d --build$/.test(a))).toHaveLength(1);
    expect(appels.filter((a) => a === 'sleep 2').length).toBeGreaterThan(1);
  }, DELAI_SCRIPTS_MS);

  it.each([
    ['unhealthy', { ETAT_MONGO: 'unhealthy running', UP_DUREE: '30' }, 'mongo', /unhealthy running/],
    ['arrêté', { ETAT_API: 'healthy exited', UP_DUREE: '30' }, 'api', /exited/],
    ['en redémarrage', { ETAT_API: 'starting restarting', UP_DUREE: '30' }, 'api', /restarting/],
  ])('service %s : signalé sans attendre le délai, nommé, 50 lignes de journaux puis down', (_, env, service, etat) => {
    const { r, appels, duree } = lancer({ DELAI_SANTE: '60', ...env });
    expect(r.status).toBe(1);
    expect(duree).toBeLessThan(10); // up (30 s) interrompu, délai (60 s) non attendu
    expect(r.stderr).toContain(`ÉCHEC : Le service ${service} n'est pas en bonne santé`);
    expect(r.stderr).toMatch(etat);
    expect(r.stderr).toContain(`journal du service ${service}`);
    const sans = sansDc(composeSeul(appels));
    const journaux = sans.indexOf(`logs --tail 50 ${service}`);
    expect(journaux).toBeGreaterThan(sans.indexOf('up -d --build'));
    expect(sans.slice(journaux + 1)).toEqual(['down -v --remove-orphans']);
    expect(appels.at(-1)).toBe('docker ps -a -q --filter label=com.docker.compose.project=les-maths-en-jouant');
    expect(sans.some((a) => /logs --tail 80/.test(a))).toBe(false);
  });

  it('en CI : échec aussi en annotation ::error:: avec un extrait du journal du service (lisible sans jeton)', () => {
    const { r, appels } = lancer({ GITHUB_ACTIONS: 'true', ETAT_MONGO: 'unhealthy running', UP_DUREE: '30' });
    expect(r.status).toBe(1);
    const annotation = r.stdout.split('\n').find((l) => l.startsWith('::error title=compose-devpilot::'));
    expect(annotation).toBe("::error title=compose-devpilot::Le service mongo n'est pas en bonne santé (santé et état : unhealthy running).%0Aligne 1 de mongo%0Aligne 2 à 100%25");
    expect(sansDc(composeSeul(appels))).toContain('logs --no-color --tail 15 mongo');
    // hors CI : ni annotation ni lecture de journal supplémentaire
    const local = lancer({ ETAT_MONGO: 'unhealthy running', UP_DUREE: '30' });
    expect(local.r.stdout).not.toContain('::error');
    expect(local.appels.some((x) => x.includes('--tail 15'))).toBe(false);
    // construction en échec : extrait de la sortie de construction
    const build = lancer({ GITHUB_ACTIONS: 'true', BUILD_CODE: '1' });
    expect(build.r.stdout).toContain('::error title=compose-devpilot::la construction des images a échoué. Sortie de la construction :%0Asortie de construction%0Afailed to solve');
  });

  it('premier service non sain nommé (ordre mongo → api → web)', () => {
    const { r } = lancer({ ETAT_API: 'unhealthy running', ETAT_WEB: 'unhealthy running' });
    expect(r.stderr).toContain("Le service api n'est pas en bonne santé");
    expect(r.stderr).not.toContain("Le service web n'est pas");
  });

  it('délai DELAI_SANTE dépassé (service resté « starting ») : échec en DELAI_SANTE s, service nommé, nettoyage', () => {
    const { r, appels, duree } = lancer({ DELAI_SANTE: '2', UP_DUREE: '30', ETAT_MONGO: 'starting running' });
    expect(r.status).toBe(1);
    expect(duree).toBeGreaterThanOrEqual(1);
    expect(duree).toBeLessThan(2 + 10);
    expect(r.stderr).toMatch(/Le service mongo n'est pas en bonne santé \(toujours « starting running » après 2 s\)/);
    expect(r.stderr).toContain('journal du service mongo');
    expect(sansDc(composeSeul(appels)).at(-1)).toBe('down -v --remove-orphans');
  }, DELAI_SCRIPTS_MS);

  it.each(['0', 'abc', '-5'])('DELAI_SANTE=%s refusé avant tout démarrage', (delai) => {
    const { r, appels } = lancer({ DELAI_SANTE: delai });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('DELAI_SANTE invalide');
    expect(appels).toEqual([]);
  });

  it('up en échec : sa sortie affichée, premier service non sain nommé', () => {
    const { r } = lancer({ UP_CODE: '1', ETAT_WEB: 'inconnu created' });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/docker compose up a échoué \(code 1\)/);
    expect(r.stderr).toContain('sortie de up');
    expect(r.stderr).toContain("Le service web n'est pas en bonne santé");
  });

  it('échec de construction : message clair et sortie de la construction, aucun démarrage, nettoyage', () => {
    const { r, appels } = lancer({ BUILD_CODE: '1' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('ÉCHEC : la construction des images a échoué. Sortie de la construction :');
    expect(r.stderr).toContain('failed to solve: process exited with code 1');
    const sans = sansDc(composeSeul(appels));
    expect(sans.some((a) => / up /.test(` ${a}`))).toBe(false);
    expect(sans.at(-1)).toBe('down -v --remove-orphans');
  });

  it('conteneurs restants après down : « nettoyage incomplet », code 1 même si tout allait bien', () => {
    const { r } = lancer({ RESTES: 'abc123' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('nettoyage incomplet');
  });

  // 3e cas (story #226) : signal reçu PENDANT la première interrogation d'api (inspect lent) : le service attendu
  // était encore vide à cet instant (message sans nom de service, constaté sous charge).
  it.each([
    ['SIGINT', 130, 'INT', ''],
    ['SIGTERM', 143, 'TERM', ''],
    ['SIGINT', 130, 'INT', '2'],
  ])('%s pendant l’attente (code %i, %s, inspect d’api lent : « %s » s) : journaux du service attendu, puis down, up arrêté', async (signal, code, nom, lenteur) => {
    const sim = simuler({ docker, sleep: '/bin/sleep 0.05' });
    const enfant = spawn('bash', [join(racine, 'scripts/verifier-compose-devpilot.sh')], {
      cwd: dossierTemporaire(),
      // DELAI_SANTE (40 s) < délai du test (90 s) : signal jamais reçu → le script sort seul en code 1 (assertion
      // lisible), jamais un dépassement du délai de Vitest.
      env: { PATH: `${sim.bin}:${process.env.PATH}`, HOME: process.env.HOME, ETAT_API: 'starting running', UP_DUREE: '60', LENTEUR_API: lenteur, DELAI_SANTE: '40' },
    });
    let stderr = '';
    let stdout = '';
    let attente;
    enfant.stderr.on('data', (d) => (stderr += d));
    enfant.stdout.on('data', (d) => {
      stdout += d;
      // Signal envoyé une fois la boucle de santé en train d'interroger api (pas de délai fixe, sensible à la charge).
      if (stdout.includes('3/8') && !attente) {
        attente = setInterval(() => {
          if (sim.appels().some((a) => a.endsWith('id-api'))) {
            clearInterval(attente);
            enfant.kill(signal);
          }
        }, 50);
      }
    });
    const [sortie] = await once(enfant, 'close');
    clearInterval(attente);
    expect(sortie).toBe(code);
    expect(stderr).toContain(`ÉCHEC : interruption (${nom}) pendant l'attente du service api.`);
    expect(stderr).toContain('journal du service api');
    const sans = sansDc(composeSeul(sim.appels()));
    expect(sans.slice(-2)).toEqual(['logs --tail 50 api', 'down -v --remove-orphans']);
    // Le « up » en arrière-plan (sleep 60 simulé) a été arrêté avec son groupe de processus.
    expect(processusDe(sim.bin)).toEqual([]);
    // Seul test asynchrone de la série : soumis au délai de Vitest pendant tout le lancement simulé (les autres,
    // synchrones, durent jusqu'à 10 s sous la charge de devpilot-verify.sh) → délai large (story #243).
  }, 90000);

  it('progression écrite puis relue pour un profil d’enfant du compte de vérification (story #258)', () => {
    const script = lire('scripts/verifier-compose-devpilot.sh');
    expect(script).not.toMatch(/X-Cle-Parent|partage\/profil\.js/);
    expect(script).toContain('[[ "$PROFIL" =~ ^[0-9a-f-]{36}$ ]] || echec "profil d\'enfant illisible ($PROFIL)"');
    expect(script).toContain('const session = { cookie: process.env.COOKIE };');
    // story #255 : session du compte parent exigée (401 sans elle), ouverte une fois et gardée par MongoDB
    expect(script).toContain('if (sansSession.status !== 401)');
    expect(script).toContain('[[ "$COOKIE" == lmej_session=* ]] || echec "cookie de session absent ($COOKIE)"');
    expect(script).toMatch(/headers: \{ "Content-Type": "application\/json", \.\.\.session \}/);
    expect(script).toContain('fetch(url, { headers: session })');
  });

  it('échoue si le compte parent ou la session ne peuvent être ouverts', () => {
    const { r } = lancer({ COOKIE_SIMULE: '' });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/cookie de session absent/);
  }, DELAI_SCRIPTS_MS);

  it('échoue si la base est indisponible ou si la progression n’est pas relue', () => {
    expect(lancer({ SANTE: '{"statut":"ok","base":"indisponible"}' }).r.stderr).toMatch(/base indisponible/);
    const { r } = lancer({ NODE_CODE: '1' });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/progression non enregistrée/);
  });

  it('échoue si nginx sert le manifeste sans son type ou sw.js sans no-cache (story #247)', () => {
    const manifeste = lancer({ ENTETES_MANIFESTE: '  HTTP/1.1 200 OK\\n  Content-Type: application/octet-stream\\n' }).r;
    expect(manifeste.status).toBe(1);
    expect(manifeste.stderr).toMatch(/manifeste servi sans le type application\/manifest\+json/);
    const sw = lancer({ ENTETES_SW: '  HTTP/1.1 200 OK\\n  Cache-Control: max-age=3600\\n' }).r;
    expect(sw.status).toBe(1);
    expect(sw.stderr).toMatch(/sw\.js servi sans Cache-Control: no-cache/);
  });

  it('est exécuté par la CI', () => {
    const ci = lire('.github/workflows/ci.yml');
    expect(ci).toMatch(/^  compose-devpilot:\n/m);
    expect(ci).toContain('bash scripts/verifier-compose-devpilot.sh');
  });
});

describe('scripts/forcer-panne-mongo-devpilot.sh (panne de mongo forcée, D543)', () => {
  // docker simulé : la santé de mongo dépend du fichier de surcharge reçu (FICHIER_SURCHARGE, copié pour relecture).
  // Copié au « config » (synchrone, avec -f surcharge) : le « up » est lancé en arrière-plan et son groupe est tué dès
  // mongo vu non sain ; sur une machine chargée, la copie faite par le « up » n'avait parfois pas encore eu lieu.
  const docker = `case "$*" in
  info) exit \${INFO_CODE:-0} ;;
  *" -f "*" config --quiet") cp "$FICHIER_SURCHARGE" "$(dirname "$0")/surcharge-vue.yml" ;;
  *" up -d --build") /bin/sleep 30 ;;
  *" ps -a -q mongo"|*" ps -a -q api"|*" ps -a -q web") echo "id-\${a##* }" ;;
  *" id-mongo")
    if grep -q 'sleep 1; false' "$FICHIER_SURCHARGE"; then echo "starting running"
    elif [ "\${PANNE_IGNOREE:-0}" = 1 ]; then echo "healthy running"
    else echo "unhealthy running"; fi ;;
  *" id-api"|*" id-web") echo "\${ETAT_AUTRES:-starting running}" ;;
  "ps -a -q --filter label=com.docker.compose.project=les-maths-en-jouant") echo "\${RESTES:-}" ;;
  *" logs --tail 50 "*) echo "journal du service \${a##* }" ;;
  *"exec -T web wget -q -S"*manifest*) printf '  Content-Type: application/manifest+json\\n' >&2 ;;
  *"exec -T web wget -q -S"*sw.js*) printf '  Cache-Control: no-cache\\n' >&2 ;;
  *"exec -T web wget"*api/sante*) echo '{"base":"connectee"}' ;;
  *"exec -T web wget"*) echo '<div id="root"></div><script src="/test/les-maths-en-jouant/assets/i.js"></script>' ;;
  *"exec -T web cat /etc/nginx/conf.d/default.conf"*) printf 'resolver 127.0.0.11 valid=10s;\\nset $relais_api http://api:3000;\\nproxy_set_header Host $host;\\n' ;;
  *" logs api"*) printf 'MongoDB indisponible\\nMongoDB indisponible\\nMongoDB indisponible\\n' ;;
  *"exec -T mongo mongo --quiet --eval db.getSiblingDB"*) exit 1 ;;
  *creerProfilVerification*) echo 0b5f0e2c-8a5d-4c3e-9f1a-2b3c4d5e6f70 ;;
  *api/compte*) echo lmej_session=id.signature ;;
  *) exit 0 ;;
esac`;
  const lancer = (args, env = {}, commandes = {}) => {
    const sim = simuler({ docker, pgrep: 'echo "${PROCESSUS:-}"; [ -n "${PROCESSUS:-}" ]', sleep: '/bin/sleep 0.05', ...commandes });
    const debut = Date.now();
    const r = executer('scripts/forcer-panne-mongo-devpilot.sh', args, { bin: sim.bin, cwd: dossierTemporaire(), env });
    return { r, sim, duree: (Date.now() - debut) / 1000 };
  };

  it('panne : surcharge Compose (healthcheck de mongo faux), code ≠ 0, mongo nommé, délai tenu, rien ne reste', () => {
    const { r, sim, duree } = lancer(['panne']);
    expect(r.status, r.stderr + r.stdout).toBe(0);
    expect(r.stdout).toMatch(/^OK : panne de mongo signalée et nommée dans le délai/m);
    expect(r.stdout).toContain("Le service mongo n'est pas en bonne santé");
    expect(duree).toBeLessThan(120 + 10);
    const surcharge = parse(readFileSync(join(sim.bin, 'surcharge-vue.yml'), 'utf8'));
    expect(surcharge).toEqual({
      services: { mongo: { healthcheck: { test: ['CMD', 'false'], interval: '2s', timeout: '5s', retries: 3, start_period: '0s' } } },
    });
    const appels = sim.appels();
    // Images construites avant la mesure, puis le script de démarrage avec la surcharge (-f … -f …).
    expect(appels[0]).toBe('docker compose -p les-maths-en-jouant -f docker-compose.devpilot.yml build');
    expect(appels.some((a) => /^docker compose -p les-maths-en-jouant -f docker-compose\.devpilot\.yml -f \S+surcharge-panne\.yml up -d --build$/.test(a))).toBe(true);
    expect(appels).toContain('docker ps -a -q --filter label=com.docker.compose.project=les-maths-en-jouant');
    expect(appels).toContain('pgrep -fa docker compose|docker-compose compose');
  });

  it('delai : mongo resté « starting » → échec au bout de DELAI_SANTE, mongo nommé', () => {
    const { r, sim } = lancer(['delai'], { DELAI_CAS_DELAI: '2' });
    expect(r.status, r.stderr + r.stdout).toBe(0);
    expect(r.stdout).toMatch(/toujours « starting running » après 2 s/);
    expect(readFileSync(join(sim.bin, 'surcharge-vue.yml'), 'utf8')).toContain('retries: 1000');
  }, DELAI_SCRIPTS_MS);

  it.each([
    ['panne ignorée (code 0)', { PANNE_IGNOREE: '1', ETAT_AUTRES: 'healthy running' }, /code de sortie 0/],
    ['conteneurs restants', { RESTES: 'abc' }, /conteneurs restants : abc/],
    ['processus docker compose restants', { PROCESSUS: '42 docker compose up' }, /processus docker compose restants/],
  ])('non conforme si %s : code 1', (_, env, motif) => {
    const { r } = lancer(['panne'], env);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(motif);
  });

  it('Docker inutilisable : code 3, rien lancé', () => {
    const { r, sim } = lancer([], { INFO_CODE: '1' });
    expect(r.status).toBe(3);
    expect(sim.appels()).toEqual([]);
  });

  it('exécuté par la CI après la vérification, avec shellcheck des scripts de démarrage (preuve WSL2 comprise)', () => {
    const job = parse(lire('.github/workflows/ci.yml')).jobs['compose-devpilot'];
    const etapes = job.steps.map((e) => e.run).filter(Boolean);
    expect(etapes).toEqual([
      'shellcheck scripts/verifier-compose-devpilot.sh scripts/forcer-panne-mongo-devpilot.sh scripts/preuve-wsl2-redeploiement.sh scripts/constater-bouton-devpilot.sh scripts/mongo-e2e.sh scripts/preuve-mongodb-44.sh scripts/demarrer-dev.sh scripts/attente-services.sh demarrer-app.sh scripts/preuve-demarrage-wsl2.sh mongo/sonder-volume.sh scripts/preuve-sonde-volume.sh scripts/preuve-mise-en-service.sh scripts/preuve-demarrer-app.sh',
      'bash scripts/verifier-compose-devpilot.sh',
      'bash scripts/forcer-panne-mongo-devpilot.sh',
    ]);
  });
});

describe('scripts/preparer-mongo-binaires.sh (MongoDB 4.4 du service mongo : contrôle de santé exécuté sans Docker)', () => {
  // curl simulé : archive officielle factice (mongo et mongod qui répondent à --version).
  const curl = `while [ $# -gt 0 ]; do [ "$1" = -o ] && { shift; sortie="$1"; }; shift; done
[ -n "\${CURL_ECHEC:-}" ] && exit 22
a=mongodb-linux-x86_64-ubuntu2004-4.4.29; t=$(mktemp -d); mkdir -p "$t/$a/bin"
for b in mongo mongod mongos; do printf '#!/usr/bin/env bash\\necho "%s version v4.4.29"\\n' "$b" > "$t/$a/bin/$b"; chmod +x "$t/$a/bin/$b"; done
tar -czf "$sortie" -C "$t" "$a"`;
  const libssl = { ldconfig: 'echo "\tlibcrypto.so.1.1 (libc6,x86-64) => /usr/lib/libcrypto.so.1.1"', uname: 'echo x86_64' };
  function preparer(env = {}, commandes = {}) {
    const cwd = dossierTemporaire();
    const sim = simuler({ curl, ...libssl, ...commandes });
    const r = executer('scripts/preparer-mongo-binaires.sh', [], { bin: sim.bin, cwd, env: { MATHS_CACHE_MONGO_BINAIRES: join(cwd, 'cache'), ...env } });
    return { r, sim, cwd };
  }

  it('télécharge l’archive ubuntu2004 4.4.29 (base de l’image mongo:4.4.29), garde mongo et mongod en cache, une seule fois', () => {
    const { r, sim, cwd } = preparer();
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toBe(`export MONGO_BINAIRES="${join(cwd, 'cache')}/bin"\n`);
    expect(readdirSync(join(cwd, 'cache/bin')).sort()).toEqual(['mongo', 'mongod']);
    expect(existsSync(join(cwd, 'cache.part'))).toBe(false);
    expect(sim.appels().filter((x) => x.startsWith('curl'))).toEqual([
      `curl -fsSL --retry 3 -o ${join(cwd, 'cache.part')}/archive.tgz https://fastdl.mongodb.org/linux/mongodb-linux-x86_64-ubuntu2004-4.4.29.tgz`,
    ]);
    const sim2 = simuler({ curl, ...libssl });
    const r2 = executer('scripts/preparer-mongo-binaires.sh', [], { bin: sim2.bin, cwd, env: { MATHS_CACHE_MONGO_BINAIRES: join(cwd, 'cache') } });
    expect(r2.status).toBe(0);
    expect(sim2.appels().filter((x) => x.startsWith('curl'))).toEqual([]);
  });

  it('libssl1.1 absente : celle de preparer-mongodb.sh ajoutée (LD_LIBRARY_PATH)', () => {
    const { r, cwd } = preparer({ MATHS_CACHE_LIBS_MONGO: 'CACHE_LIBS' }, {
      ldconfig: 'echo "0 libs found"',
      'dpkg-deb': 'mkdir -p "$3/usr/lib/x86_64-linux-gnu" && touch "$3/usr/lib/x86_64-linux-gnu/libcrypto.so.1.1"',
    });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain(`export MONGO_BINAIRES="${join(cwd, 'cache')}/bin"`);
    expect(r.stdout).toContain('export LD_LIBRARY_PATH="CACHE_LIBS/racine/usr/lib/x86_64-linux-gnu');
    expect(r.stdout).not.toContain('MONGOMS_');
  });

  it('archive indisponible ou machine non x86_64 : code 1, rien sur la sortie, aucun reste', () => {
    const indisponible = preparer({ CURL_ECHEC: '1' });
    expect(indisponible.r.status).toBe(1);
    expect(indisponible.r.stdout).toBe('');
    expect(indisponible.r.stderr).toContain('archive indisponible');
    expect(existsSync(join(indisponible.cwd, 'cache.part'))).toBe(false);
    const arm = preparer({}, { uname: 'echo aarch64' });
    expect(arm.r.status).toBe(1);
    expect(arm.sim.appels().filter((x) => x.startsWith('curl'))).toEqual([]);
  });

  it('binaires impossibles à lancer ici : code 1', () => {
    const { r } = preparer({}, { curl: curl.replace('echo "%s version v4.4.29"', 'exit 127') });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('impossibles à lancer');
  });

  it('lancé par devpilot-verify.sh avant les tests (MONGO_SANTE_OBLIGATOIRE pour l’exiger)', () => {
    const verif = lire('devpilot-verify.sh');
    expect(verif).toContain('./scripts/preparer-mongo-binaires.sh');
    expect(verif.indexOf('./scripts/preparer-mongo-binaires.sh')).toBeLessThan(verif.indexOf('npm test'));
    expect(verif).toMatch(/MONGO_SANTE_OBLIGATOIRE/);
  });
});

describe('scripts/preparer-mongodb.sh (MongoDB des tests d’intégration)'
, () => {
  const curl = 'while [ $# -gt 0 ]; do [ "$1" = -o ] && { shift; touch "$1"; }; shift; done';
  const dpkgDeb = 'mkdir -p "$3/usr/lib/x86_64-linux-gnu" && touch "$3/usr/lib/x86_64-linux-gnu/libcrypto.so.1.1"';
  const ldconfigVide = 'echo "0 libs found"';
  function preparer(commandes, env = {}) {
    const cwd = dossierTemporaire();
    const sim = simuler(commandes);
    const r = executer('scripts/preparer-mongodb.sh', [], {
      bin: sim.bin,
      cwd,
      env: { MATHS_ARCHITECTURE: 'x86_64', MATHS_CACHE_LIBS_MONGO: join(cwd, 'cache'), ...env },
    });
    return { r, sim, cwd };
  }

  it('base fournie (MONGODB_URI_TEST, image des tests) : rien à préparer', () => {
    const { r } = preparer({ curl, 'dpkg-deb': dpkgDeb, ldconfig: ldconfigVide }, { MONGODB_URI_TEST: 'mongodb://127.0.0.1/t' });
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('');
  });

  it('toujours MongoDB 4.4.29 (version unique, aucun binaire récent) et libssl1.1 extraite dans le cache utilisateur (sans sudo)', () => {
    const { r, sim, cwd } = preparer({ curl, 'dpkg-deb': dpkgDeb, ldconfig: ldconfigVide });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain('export MONGOMS_VERSION=4.4.29\n');
    expect(r.stdout).toContain('export MONGOMS_DISTRO=debian-11');
    expect(r.stdout).toContain(`export LD_LIBRARY_PATH="${join(cwd, 'cache')}/racine/usr/lib/x86_64-linux-gnu`);
    const appels = sim.appels();
    expect(appels.some((a) => /^curl .*deb\.debian\.org\/debian\/pool\/main\/o\/openssl\/libssl1\.1_/.test(a))).toBe(true);
    expect(appels.some((a) => a.startsWith('dpkg-deb -x'))).toBe(true);
    expect(appels.join('\n')).not.toMatch(/sudo|apt-get/);

    // Deuxième passage : bibliothèque déjà en cache, aucun téléchargement.
    const sim2 = simuler({ curl, 'dpkg-deb': dpkgDeb, ldconfig: ldconfigVide });
    const r2 = executer('scripts/preparer-mongodb.sh', [], {
      bin: sim2.bin,
      cwd,
      env: { MATHS_ARCHITECTURE: 'x86_64', MATHS_CACHE_LIBS_MONGO: join(cwd, 'cache') },
    });
    expect(r2.status).toBe(0);
    expect(sim2.appels().filter((a) => a.startsWith('curl'))).toEqual([]);
  });

  it('même version que le FROM de mongo/Dockerfile', () => {
    expect(lire('scripts/preparer-mongodb.sh')).toContain(`VERSION_MONGO=${imageMongoProduction().split(':')[1].split('@')[0]}\n`);
  });

  it('libssl1.1 déjà installée : pas de téléchargement', () => {
    const { r, sim } = preparer({ curl, 'dpkg-deb': dpkgDeb, ldconfig: 'echo "\tlibcrypto.so.1.1 (libc6,x86-64) => /usr/lib/libcrypto.so.1.1"' });
    expect(r.status).toBe(0);
    expect(r.stdout).not.toContain('LD_LIBRARY_PATH');
    expect(sim.appels().filter((a) => a.startsWith('curl'))).toEqual([]);
  });

  it('autre architecture : version figée seule, conseil vers le conteneur mongo 4.4.29', () => {
    const { r, sim } = preparer({ curl, 'dpkg-deb': dpkgDeb, ldconfig: ldconfigVide }, { MATHS_ARCHITECTURE: 'aarch64' });
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('export MONGOMS_VERSION=4.4.29\n');
    expect(r.stderr).toContain('MONGODB_URI_E2E');
    expect(sim.appels()).toEqual([]);
  });

  it('échoue si le téléchargement est impossible', () => {
    const { r } = preparer({ curl: 'exit 6', 'dpkg-deb': dpkgDeb, ldconfig: ldconfigVide });
    expect(r.status).not.toBe(0);
  });

  it('utilisé par devpilot-verify.sh ; la CI teste sur le MongoDB obligatoire de docker-compose.test.yml', () => {
    expect(lire('devpilot-verify.sh')).toContain('./scripts/preparer-mongodb.sh');
    expect(lire('.github/workflows/ci.yml')).toContain('run: ./scripts/tests-conteneurs.sh');
    const compose = lire('docker-compose.test.yml');
    expect(compose).toContain(`image: ${imageMongoFigee()}\n`);
    expect(compose).toMatch(/MONGO_OBLIGATOIRE: "1"/);
  });
});

describe('scripts/proteger-branche-main.sh (protection GitHub)', () => {
  const gh = `if [ "$2" = "--method" ]; then cat > "$(dirname "$0")/corps.json"; exit 0; fi
echo "\${ETAT_PROTECTION:-false,false,true}"`;

  it('interdit push --force et suppression de main, admins compris', () => {
    const sim = simuler({ gh });
    const r = executer('scripts/proteger-branche-main.sh', ['bosstkd/math-enfant'], { bin: sim.bin, cwd: dossierTemporaire() });
    expect(r.status, r.stderr).toBe(0);
    expect(sim.appels()[0]).toMatch(/^gh api --method PUT .* repos\/bosstkd\/math-enfant\/branches\/main\/protection --input -$/);
    const corps = JSON.parse(readFileSync(join(sim.bin, 'corps.json'), 'utf8'));
    expect(corps).toEqual({
      required_status_checks: null,
      enforce_admins: true,
      required_pull_request_reviews: null,
      restrictions: null,
      allow_force_pushes: false,
      allow_deletions: false,
    });
    expect(sim.appels()[1]).toMatch(/^gh api repos\/bosstkd\/math-enfant\/branches\/main\/protection --jq/);
  });

  it('échoue si la protection relue est incomplète', () => {
    const sim = simuler({ gh });
    const r = executer('scripts/proteger-branche-main.sh', ['bosstkd/math-enfant'], {
      bin: sim.bin,
      cwd: dossierTemporaire(),
      env: { ETAT_PROTECTION: 'true,false,true' },
    });
    expect(r.status).toBe(1);
  });

  it.each([
    'https://github.com/bosstkd/math-enfant.git',
    'git@github.com:bosstkd/math-enfant.git',
    'ssh://git@github.com/bosstkd/math-enfant',
  ])('déduit le dépôt du remote origin %s', (url) => {
    const sim = simuler({ gh });
    const cwd = dossierTemporaire();
    execFileSync('git', ['init', '-q', cwd]);
    execFileSync('git', ['-C', cwd, 'remote', 'add', 'origin', url]);
    const r = executer('scripts/proteger-branche-main.sh', [], { bin: sim.bin, cwd });
    expect(r.status, r.stderr).toBe(0);
    expect(sim.appels()[0]).toContain(' repos/bosstkd/math-enfant/branches/main/protection ');
  });

  describe('--verifier (contrôle en lecture, job CI « protection-main »)', () => {
    const ghLecture = `echo "\${PROTEGEE:-true}"; exit \${CODE_GH:-0}`;

    it('branche protégée : OK, aucune écriture', () => {
      const sim = simuler({ gh: ghLecture });
      const r = executer('scripts/proteger-branche-main.sh', ['--verifier', 'bosstkd/math-enfant'], { bin: sim.bin, cwd: dossierTemporaire() });
      expect(r.status, r.stderr).toBe(0);
      expect(r.stdout).toContain('OK');
      expect(sim.appels()).toEqual(["gh api repos/bosstkd/math-enfant/branches/main --jq .protected"]);
    });

    it('branche non protégée : avertissement visible en CI (annotation), échec si PROTECTION_OBLIGATOIRE=1', () => {
      const sim = simuler({ gh: ghLecture });
      const options = { bin: sim.bin, cwd: dossierTemporaire(), env: { PROTEGEE: 'false' } };
      let r = executer('scripts/proteger-branche-main.sh', ['--verifier', 'bosstkd/math-enfant'], options);
      expect(r.status).toBe(0);
      expect(r.stdout).toMatch(/^::warning title=Protection de main::main n'est pas protégée/m);
      expect(r.stdout).toContain('./scripts/proteger-branche-main.sh bosstkd/math-enfant');
      r = executer('scripts/proteger-branche-main.sh', ['--verifier', 'bosstkd/math-enfant'], { ...options, env: { ...options.env, PROTECTION_OBLIGATOIRE: '1' } });
      expect(r.status).toBe(1);
      expect(sim.appels().every((a) => !a.includes('--method'))).toBe(true);
    });

    it('non protégée + jeton administrateur (GH_TOKEN_ADMIN) : protection appliquée automatiquement avec ce jeton', () => {
      // Lecture : non protégée ; écriture (--method PUT) acceptée ; relecture de la protection complète.
      const ghAuto = `echo "$* GH_TOKEN=$GH_TOKEN" >> "$(dirname "$0")/jetons.log"
if [ "$2" = "--method" ]; then cat > /dev/null; exit 0; fi
case "$*" in *"/protection "*) echo "\${ETAT_PROTECTION:-false,false,true}" ;; *) echo false ;; esac`;
      const sim = simuler({ gh: ghAuto });
      const env = { GH_TOKEN: 'jeton-ci', GH_TOKEN_ADMIN: 'jeton-admin', PROTECTION_OBLIGATOIRE: '1' };
      const r = executer('scripts/proteger-branche-main.sh', ['--verifier', 'bosstkd/math-enfant'], { bin: sim.bin, cwd: dossierTemporaire(), env });
      expect(r.status, r.stderr + r.stdout).toBe(0);
      expect(r.stdout).toContain('application automatique');
      expect(r.stdout + r.stderr).not.toContain('jeton-admin');
      const jetons = readFileSync(join(sim.bin, 'jetons.log'), 'utf8').trim().split('\n');
      expect(jetons[0]).toMatch(/branches\/main --jq .protected GH_TOKEN=jeton-ci$/); // contrôle : jeton de la CI
      expect(jetons.find((l) => l.includes('--method PUT'))).toMatch(/GH_TOKEN=jeton-admin$/);
      // jeton sans droits (protection relue incomplète) → avertissement, échec si PROTECTION_OBLIGATOIRE=1
      const refus = executer('scripts/proteger-branche-main.sh', ['--verifier', 'bosstkd/math-enfant'], {
        bin: sim.bin,
        cwd: dossierTemporaire(),
        env: { ...env, ETAT_PROTECTION: 'true,true,false' },
      });
      expect(refus.status).toBe(1);
      expect(refus.stdout).toMatch(/^::warning title=Protection de main::.*PROTECTION_ADMIN_TOKEN/m);
    });

    it('état illisible (gh en échec) : avertissement « inconnu »', () => {
      const sim = simuler({ gh: ghLecture });
      const r = executer('scripts/proteger-branche-main.sh', ['--verifier', 'bosstkd/math-enfant'], {
        bin: sim.bin,
        cwd: dossierTemporaire(),
        env: { PROTEGEE: '', CODE_GH: '1' },
      });
      expect(r.status).toBe(0);
      expect(r.stdout).toContain('état : inconnu');
    });
  });

  it('CI : job « protection-main » lance le contrôle sur main avec le jeton du dépôt', () => {
    const ci = lire('.github/workflows/ci.yml');
    const job = ci.split(/^  (?=[\w-]+:$)/m).find((b) => b.startsWith('protection-main:'));
    expect(job, 'job protection-main absent').toBeDefined();
    expect(job).toContain("github.ref == 'refs/heads/main'");
    expect(job).toContain('scripts/proteger-branche-main.sh --verifier');
    expect(job).toContain('GH_TOKEN: ${{ github.token }}');
    expect(job).toContain('GH_TOKEN_ADMIN: ${{ secrets.PROTECTION_ADMIN_TOKEN }}');
    // sans protection (secret absent) : échec, plus un simple avertissement
    expect(parse(ci).jobs['protection-main'].steps.at(-1).env.PROTECTION_OBLIGATOIRE).toBe('1');
  });

  it('CI : job « historique-main » (sans secret) contrôle chaque envoi sur main et peut pousser une étiquette', () => {
    const job = parse(lire('.github/workflows/ci.yml')).jobs['historique-main'];
    expect(job.if).toBe("github.event_name == 'push' && github.ref == 'refs/heads/main'");
    expect(job.permissions).toEqual({ contents: 'write' });
    expect(job.steps[0].with).toEqual({ 'fetch-depth': 0 });
    const etape = job.steps.at(-1);
    expect(etape.env).toEqual({
      AVANT: '${{ github.event.before }}',
      APRES: '${{ github.event.after }}',
      FORCE: '${{ github.event.forced }}',
      RESTAURATION: "${{ vars.RESTAURATION_MAIN || '1' }}",
    });
    expect(etape.run).toBe('bash scripts/verifier-historique-main.sh "$AVANT" "$APRES" "$FORCE"');
    expect(JSON.stringify(job)).not.toContain('secrets.');
  });

  it('refuse un dépôt non GitHub', () => {
    const sim = simuler({ gh });
    const r = executer('scripts/proteger-branche-main.sh', ['pas un depot'], { bin: sim.bin, cwd: dossierTemporaire() });
    expect(r.status).toBe(1);
    expect(sim.appels()).toEqual([]);
  });
});

// Vrai git (aucune simulation) : un dépôt « distant » nu, un clone qui avance puis réécrit main.
describe('scripts/verifier-historique-main.sh (garde de main sans secret)', () => {
  const sansGlobal = { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@exemple.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@exemple.invalid' };
  function depots() {
    const distant = dossierTemporaire();
    const clone = dossierTemporaire();
    const git = (args, cwd = clone) => execFileSync('git', args, { cwd, env: { ...process.env, ...sansGlobal }, encoding: 'utf8' }).trim();
    git(['init', '--quiet', '--bare', '-b', 'main'], distant);
    git(['init', '--quiet', '-b', 'main']);
    git(['remote', 'add', 'origin', distant]);
    const commit = (nom) => {
      writeFileSync(join(clone, nom), nom);
      git(['add', nom]);
      git(['commit', '--quiet', '-m', nom]);
      return git(['rev-parse', 'HEAD']);
    };
    return { distant, clone, git, commit };
  }
  const verifier = (cwd, args, env = {}) =>
    spawnSync('bash', [join(racine, 'scripts/verifier-historique-main.sh'), ...args], { cwd, env: { ...process.env, ...sansGlobal, ...env }, encoding: 'utf8' });

  it('création de main puis avance normale : OK, aucune étiquette', () => {
    const { clone, git, commit } = depots();
    const a = commit('a');
    expect(verifier(clone, ['0'.repeat(40), a]).status).toBe(0);
    const b = commit('b');
    git(['push', '--quiet', 'origin', 'main']);
    const r = verifier(clone, [a, b, 'false']);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain('main avance sans réécriture');
    expect(git(['ls-remote', '--tags', 'origin'])).toBe('');
  });

  it('réécriture (push --force) : échec, annotation, ancien sommet sauvegardé sous une étiquette du dépôt distant', () => {
    const { clone, git, commit } = depots();
    commit('a');
    const b = commit('b');
    git(['push', '--quiet', 'origin', 'main']);
    git(['reset', '--quiet', '--hard', 'HEAD~1']);
    const c = commit('c');
    git(['push', '--quiet', '--force', 'origin', 'main']);
    const r = verifier(clone, [b, c, 'true'], { HORODATAGE: '20261214000000' });
    expect(r.status).toBe(1);
    const etiquette = `sauvegarde-main-20261214000000-${b.slice(0, 12)}`;
    expect(r.stdout).toContain('::error title=Historique de main::historique de main réécrit (push --force)');
    expect(r.stdout).toContain(etiquette);
    expect(git(['ls-remote', '--tags', 'origin'])).toBe(`${b}\trefs/tags/${etiquette}`);
  });

  it('réécriture : historique restauré sans --force (fusion en avance rapide, contenu poussé gardé)', () => {
    const { distant, clone, git, commit } = depots();
    commit('a');
    const b = commit('b');
    git(['push', '--quiet', 'origin', 'main']);
    git(['reset', '--quiet', '--hard', 'HEAD~1']);
    const c = commit('c');
    git(['push', '--quiet', '--force', 'origin', 'main']);
    // le dépôt distant refuse toute réécriture désormais : la restauration ne peut passer que par une avance rapide
    git(['config', 'receive.denyNonFastForwards', 'true'], distant);
    const r = verifier(clone, [b, c, 'true'], { HORODATAGE: '20261214000000' });
    expect(r.status).toBe(1);
    const sommet = git(['rev-parse', 'main'], distant);
    expect(r.stdout).toContain(`Historique restauré automatiquement : main = ${sommet.slice(0, 12)}`);
    expect(git(['rev-list', '--parents', '-n', '1', sommet], distant).split(' ').slice(1)).toEqual([c, b]);
    expect(git(['merge-base', '--is-ancestor', b, sommet], distant)).toBe('');
    expect(git(['rev-parse', `${sommet}^{tree}`], distant)).toBe(git(['rev-parse', `${c}^{tree}`], distant));
    expect(git(['log', '-1', '--format=%s', sommet], distant)).toBe("Restauration de l'historique de main");
    // relancé sur le nouvel état (avance normale) : OK
    expect(verifier(clone, [c, sommet, 'false']).status).toBe(0);
  });

  it('suppression de main : recréée sur l’ancien sommet ; main déplacée entre-temps : restauration refusée, signalée', () => {
    const { distant, clone, git, commit } = depots();
    commit('a');
    const b = commit('b');
    git(['push', '--quiet', 'origin', 'main']);
    git(['config', 'receive.denyDeleteCurrent', 'ignore'], distant);
    git(['push', '--quiet', 'origin', ':main']);
    const r = verifier(clone, [b, '0'.repeat(40), 'false'], { SAUVEGARDE: '0' });
    expect(r.status).toBe(1);
    expect(git(['rev-parse', 'main'], distant)).toBe(b);
    expect(r.stdout).toContain('Historique restauré automatiquement');

    git(['reset', '--quiet', '--hard', 'HEAD~1']);
    const c = commit('c');
    git(['push', '--quiet', '--force', 'origin', 'main']);
    const d = commit('d');
    git(['push', '--quiet', 'origin', 'main']);
    const r2 = verifier(clone, [b, c, 'true'], { SAUVEGARDE: '0' });
    expect(r2.status).toBe(1);
    expect(r2.stdout).toContain('Restauration automatique refusée');
    expect(git(['rev-parse', 'main'], distant)).toBe(d);
  });

  it('ancien sommet inconnu du clone : récupéré par son identifiant ; SAUVEGARDE=0 n’envoie rien', () => {
    const { distant, git, commit } = depots();
    commit('a');
    const b = commit('b');
    git(['push', '--quiet', 'origin', 'main']);
    // clone de la CI fait après la réécriture : il ne connaît pas b
    git(['reset', '--quiet', '--hard', 'HEAD~1']);
    const c = commit('c');
    git(['push', '--quiet', '--force', 'origin', 'main']);
    const ci = dossierTemporaire();
    execFileSync('git', ['clone', '--quiet', distant, ci], { env: { ...process.env, ...sansGlobal } });
    git(['config', 'uploadpack.allowAnySHA1InWant', 'true'], distant);
    const r = verifier(ci, [b, c, 'false'], { SAUVEGARDE: '0', RESTAURATION: '0' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`historique de main réécrit (ancien sommet ${b})`);
    expect(git(['ls-remote', '--tags', 'origin'])).toBe('');
    expect(git(['rev-parse', 'main'], distant)).toBe(c);
  });

  it('push --force qui avance seulement (ancêtre gardé) : OK ; suppression de main : échec', () => {
    const { clone, commit } = depots();
    const a = commit('a');
    const b = commit('b');
    expect(verifier(clone, [a, b, 'true']).status).toBe(0);
    const r = verifier(clone, [b, '0'.repeat(40), 'false'], { SAUVEGARDE: '0', RESTAURATION: '0' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('main a été supprimée');
  });
});

describe('Activation automatique du hook (npm « prepare »)', () => {
  const sansGlobal = { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  const preparer = (module, cwd) =>
    spawnSync('sh', ['-c', JSON.parse(lire(`${module}/package.json`)).scripts.prepare], {
      cwd,
      env: { PATH: process.env.PATH, HOME: process.env.HOME, ...sansGlobal },
      encoding: 'utf8',
    });
  const valeur = (cwd) =>
    spawnSync('git', ['config', 'core.hooksPath'], { cwd, env: { ...process.env, ...sansGlobal }, encoding: 'utf8' }).stdout.trim();

  it.each(['client', 'server'])('npm ci dans %s active .githooks pour le clone (sans écraser un réglage existant)', (module) => {
    const depot = dossierTemporaire();
    execFileSync('git', ['init', '-q', depot]);
    const sous = join(depot, module);
    execFileSync('mkdir', [sous]);
    const r = preparer(module, sous);
    expect(r.status, r.stderr).toBe(0);
    expect(valeur(depot)).toBe('.githooks');
    execFileSync('git', ['-C', depot, 'config', 'core.hooksPath', '.autres-hooks']);
    expect(preparer(module, sous).status).toBe(0);
    expect(valeur(depot)).toBe('.autres-hooks');
  });

  it('hors dépôt Git (construction Docker) : sans effet ni échec', () => {
    const r = preparer('server', dossierTemporaire());
    expect(r.status).toBe(0);
    expect(r.stdout + r.stderr).toBe('');
  });
});

describe('.githooks/pre-push (garde-fou local)', () => {
  const g = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const identite = ['-c', 'user.name=Test', '-c', 'user.email=test@exemple.invalid'];

  function depots() {
    const d = dossierTemporaire();
    const distant = join(d, 'distant.git');
    const local = join(d, 'local');
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', distant]);
    execFileSync('git', ['init', '-q', '-b', 'main', local]);
    g(local, 'remote', 'add', 'origin', distant);
    g(local, 'config', 'core.hooksPath', join(racine, '.githooks'));
    g(local, ...identite, 'commit', '-q', '--allow-empty', '-m', 'un');
    g(local, 'push', '-q', 'origin', 'main');
    return { local, distant };
  }
  const pousser = (cwd, ...args) => spawnSync('git', ['push', '-q', ...args], { cwd, encoding: 'utf8' });

  it('laisse passer un envoi normal (avance rapide)', () => {
    const { local } = depots();
    g(local, ...identite, 'commit', '-q', '--allow-empty', '-m', 'deux');
    expect(pousser(local, 'origin', 'main').status).toBe(0);
  });

  it('refuse un push --force qui réécrit main', () => {
    const { local, distant } = depots();
    const avant = g(distant, 'rev-parse', 'main');
    g(local, ...identite, 'commit', '-q', '--amend', '--allow-empty', '-m', 'réécrit');
    const r = pousser(local, '--force', 'origin', 'main');
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/push --force interdit/);
    expect(g(distant, 'rev-parse', 'main')).toBe(avant);
  });

  it('refuse la suppression de main', () => {
    const { local } = depots();
    const r = pousser(local, 'origin', ':main');
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/suppression de main refusée/);
  });

  it('n’entrave pas le push --force sur une autre branche', () => {
    const { local } = depots();
    g(local, 'checkout', '-q', '-b', 'travail');
    g(local, 'push', '-q', 'origin', 'travail');
    g(local, ...identite, 'commit', '-q', '--amend', '--allow-empty', '-m', 'réécrit');
    expect(pousser(local, '--force', 'origin', 'travail').status).toBe(0);
  });
});

describe('scripts/preparer-navigateur.sh (Chromium, Firefox, WebKit sans droits administrateur)', () => {
  // node simulé pour le seul test de lancement (navigateurDisponible.js) ; le reste passe au vrai node.
  const node = (fanion) => `case "$*" in
  *navigateurDisponible*)
    [ -f "${fanion}" ] && exit 0
    [ "\${LANCABLE:-0}" = 1 ] && exit 0
    [ "\${LANCABLE_CACHE:-0}" = 1 ] && [ -n "\${LD_LIBRARY_PATH:-}" ] && exit 0
    exit 1 ;;
  *executablePath*) echo /nulle-part/webkit/pw_run.sh ;;
  *) exec "${process.execPath}" "$@" ;;
esac`;
  const lancer = (args, env = {}) => {
    const fanion = join(dossierTemporaire(), 'deps-installees');
    const cache = dossierTemporaire();
    const sim = simuler({
      node: node(fanion),
      npx: `[ "$2" = install-deps ] && touch "${fanion}"; exit 0`,
      sudo: '[ "$1" = -n ] && shift; [ "${SUDO:-1}" = 0 ] || exit 1; "$@"',
      curl: 'exit 22',
      'dpkg-deb': 'exit 0',
    });
    const r = executer('scripts/preparer-navigateur.sh', args, { bin: sim.bin, env: { MATHS_CACHE_LIBS: cache, ...env } });
    return { r, appels: sim.appels(), cache };
  };

  it('navigateur déjà lançable : rien à préparer, aucun téléchargement', () => {
    const { r, appels } = lancer(['firefox'], { LANCABLE: '1' });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toBe('');
    expect(appels.filter((a) => !a.startsWith('node'))).toEqual([]);
  });

  it('refuse un navigateur inconnu', () => {
    const { r } = lancer(['safari']);
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/Navigateur inconnu/);
  });

  it('droits administrateur sans mot de passe : vraie installation des dépendances (install-deps)', () => {
    const { r, appels } = lancer(['webkit'], { SUDO: '0' });
    expect(r.status, r.stderr).toBe(0);
    expect(appels).toContain('npx playwright install webkit');
    expect(appels.some((a) => /^sudo -n env PATH=\S+ npx playwright install-deps webkit$/.test(a))).toBe(true);
    expect(appels.some((a) => a.startsWith('curl'))).toBe(false);
  });

  it('miroir injoignable : échec explicite (miroir réglable par MIROIR_PAQUETS), réessais curl', () => {
    const { r, appels } = lancer(['chromium'], { MIROIR_PAQUETS: 'http://miroir.invalide/debian' });
    expect(r.status).toBe(1);
    if (!existsSync('/etc/os-release') || process.arch !== 'x64') return;
    expect(r.stderr).toMatch(/miroir http:\/\/miroir\.invalide\/debian injoignable \(réglable par MIROIR_PAQUETS\)/);
    expect(appels.some((a) => /^curl -fsSL --retry 3 .*http:\/\/miroir\.invalide\/debian\/dists\/.*Packages\.gz$/.test(a))).toBe(true);
  });

  it('bibliothèques déjà extraites dans le cache : affiche les export à évaluer (WebKit : pilote EGL, contrôle ldconfig levé)', () => {
    const cache = dossierTemporaire();
    mkdirSync(join(cache, 'racine'));
    const sim = simuler({ node: node(join(cache, 'aucun')), npx: 'exit 0', curl: 'exit 22' });
    const r = executer('scripts/preparer-navigateur.sh', ['webkit'], {
      bin: sim.bin,
      env: { MATHS_CACHE_LIBS: cache, LANCABLE_CACHE: '1' },
    });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toMatch(new RegExp(`^export LD_LIBRARY_PATH='${cache}/racine/usr/lib/`, 'm'));
    expect(r.stdout).toMatch(/^export PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1$/m);
    expect(r.stdout).toMatch(/^export __EGL_VENDOR_LIBRARY_DIRS=.*glvnd\/egl_vendor\.d'$/m);
    expect(r.stdout).toMatch(/^export LIBGL_DRIVERS_PATH=.*\/dri'$/m);
    expect(sim.appels().some((a) => a.startsWith('curl') || a.startsWith('npx'))).toBe(false);
    const firefox = executer('scripts/preparer-navigateur.sh', ['firefox'], {
      bin: sim.bin,
      env: { MATHS_CACHE_LIBS: cache, LANCABLE_CACHE: '1' },
    });
    expect(firefox.stdout).not.toMatch(/PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS/);
  });

  it('paquets téléchargés via un fichier temporaire, extraction relancée si un paquet est illisible', () => {
    const script = lire('scripts/preparer-navigateur.sh');
    expect(script).toContain('telecharger -o "$1.part" "$miroir/$2" && mv "$1.part" "$1"');
    expect(script).toMatch(/rm -f "\$deb"\n\s*obtenir "\$deb" "\$f" && dpkg-deb -x/);
    expect(script).toContain('node "$scripts/paquets-navigateur.mjs" "$navigateur" "$distribution" "$index"');
  });
});

describe('devpilot-verify.sh : Docker vérifié dès qu’il est disponible', () => {
  const verif = lire('devpilot-verify.sh');
  const blocDocker = verif.split(/elif etat_docker=\$\(\.\/scripts\/etat-docker\.sh\); then\n/)[1];

  it('lance verifier-compose-devpilot.sh si Docker est prêt (etat-docker.sh), DOCKER_OBLIGATOIRE=1 → échec sinon', () => {
    expect(blocDocker).toMatch(/^\s*\.\/scripts\/verifier-compose-devpilot\.sh$/m);
    expect(verif).toMatch(/elif \[ "\$\{DOCKER_OBLIGATOIRE:-0\}" = 1 \]; then\n.*\(\$etat_docker\).*\n\s*exit 1/);
    expect(verif).toMatch(/DOCKER_VERIFICATION:-1\}" = 0/);
  });

  it('puis exécute réellement la procédure du README (tests-docker.sh, diagnostic) sur une copie neuve', () => {
    const bloc = blocDocker.split(/\nelif /)[0];
    expect(bloc).toMatch(/^\s*\.\/scripts\/verifier-readme-tests-docker\.sh$/m);
    expect(bloc.indexOf('verifier-compose-devpilot.sh')).toBeLessThan(bloc.indexOf('verifier-readme-tests-docker.sh'));
  });

  it('Docker inutilisable : cause affichée et redéploiement répété sans Docker (aussi si DOCKER_VERIFICATION=0)', () => {
    const sinon = blocDocker.split(/\nelse\n/)[1].split(/\nfi\n/)[0];
    expect(sinon).toMatch(/AVERTISSEMENT : Docker inutilisable ici \(\$etat_docker\)/);
    expect(sinon).toMatch(/^\s*node scripts\/repeter-deploiement\.mjs$/m);
    const desactive = verif.split(/DOCKER_VERIFICATION:-1\}" = 0 \]; then\n/)[1].split(/\nelif /)[0];
    expect(desactive).toMatch(/^\s*node scripts\/repeter-deploiement\.mjs$/m);
  });
});

describe('scripts/etat-docker.sh (diagnostic de Docker sur la machine)', () => {
  const lancer = (docker, env = {}) => {
    const sim = simuler(docker === null ? {} : { docker });
    // Sans docker simulé : PATH réduit à bash, grep et le dossier simulé (docker réel masqué).
    const outils = dossierTemporaire();
    for (const outil of ['bash', 'grep', 'cat']) {
      const chemin = execFileSync('bash', ['-c', `command -v ${outil}`], { encoding: 'utf8' }).trim();
      writeFileSync(join(outils, outil), `#!/bin/sh\nexec ${chemin} "$@"\n`);
      chmodSync(join(outils, outil), 0o755);
    }
    return spawnSync(execFileSync('bash', ['-c', 'command -v bash'], { encoding: 'utf8' }).trim(), [join(racine, 'scripts/etat-docker.sh')], {
      env: { PATH: `${sim.bin}:${outils}`, ...env }, encoding: 'utf8',
    });
  };

  it.each([
    ['pret', 'exit 0', 0, /^$/],
    ['compose-absent', '[ "$1" = compose ] && exit 1; exit 0', 1, /docker compose/],
    ['permission', '[ "$1" = info ] && { echo "permission denied while trying to connect to the docker API at unix:///var/run/docker.sock" >&2; exit 1; }; exit 0', 1, /groupe docker/],
    ['injoignable', '[ "$1" = info ] && { echo "Cannot connect to the Docker daemon. Is the docker daemon running?" >&2; exit 1; }; exit 0', 1, /Démon Docker injoignable/],
  ])('%s', (etat, docker, code, conseil) => {
    const r = lancer(docker);
    expect(r.stdout.trim()).toBe(etat);
    expect(r.status).toBe(code);
    expect(r.stderr).toMatch(conseil);
  });

  it('absent : commande docker introuvable', () => {
    const r = lancer(null);
    expect(r.stdout.trim()).toBe('absent');
    expect(r.status).toBe(1);
  });
});

// Docker simulé pour les tests conteneurisés : chaque sous-commande Compose répond selon des variables d'environnement.
const dockerTests = `etape=""
# Version du démon (« docker version --format … ») : VERSION_DOCKER (vide = démon muet).
[ "$1" = version ] && { echo "\${VERSION_DOCKER-27.5.1}"; exit 0; }
# MongoDB local de scripts/preuves-docker.sh (« docker run -d … mongo:4.4.29 », « docker rm -f ») : MONGO_LOCAL_SIMULE=1
# ouvre réellement PORT_MONGO_LOCAL (petit serveur TCP Node) jusqu'au « rm -f ».
pid_mongo="$(dirname "$0")/mongo-local.pid"
if [ "$1" = run ] && [ "$2" = -d ]; then
  if [ -n "\${MONGO_LOCAL_SIMULE:-}" ]; then
    node -e "require('net').createServer((s) => s.end()).listen(Number(process.argv[1]), '127.0.0.1')" "$PORT_MONGO_LOCAL" >/dev/null 2>&1 &
    echo $! >"$pid_mongo"
  fi
  echo id-mongo-local; exit 0
fi
if [ "$1" = rm ]; then [ -f "$pid_mongo" ] && kill "$(cat "$pid_mongo")" 2>/dev/null; rm -f "$pid_mongo"; exit 0; fi
# Contrôle des restes (docker ps -a / docker volume ls, hors Compose) : RESTES = identifiants encore présents.
# Après le 2e « down » (nettoyage final de « tout ») : RESTES_FINAL / DOWN_CODE_FINAL.
downs=$(grep -c ' down ' "$(dirname "$0")/journal.log")
if [ "$1" = ps ] || [ "$1" = volume ]; then
  restes="\${RESTES:-}"; [ "$downs" -ge 2 ] && restes="\${RESTES_FINAL:-$restes}"
  [ -z "$restes" ] || echo "$restes"; exit 0
fi
for a in "$@"; do case "$a" in pull|build|up|run|down|ps|logs|config|stop) etape=$a; break ;; esac; done
service="\${@: -1}"
# Copie cassée volontairement (scripts/forcer-echecs-conteneurs.sh) : build du serveur, healthcheck de mongo.
build_casse() { grep -q '^RUN .*exit 1' server/Dockerfile 2>/dev/null; }
sante_cassee() { grep -q 'test: \\["CMD", "false"\\]' docker-compose.test.yml 2>/dev/null; }
# attente-mongo : point d'entrée de mongo qui suspend mongod dès son lancement (copie) → up --wait en échec, mongo
# unhealthy, marque écrite par le conteneur dans ses journaux.
attente_cassee() { grep -q 'Échec forcé attente-mongo' docker-compose.test.yml 2>/dev/null; }
[ "$1" = inspect ] && { echo true; exit 0; }
[ "$1" = kill ] && exit 0
[ "$1" = info ] && [ -n "\${INFO_ERREUR:-}" ] && { echo "$INFO_ERREUR" >&2; exit 1; }
case "$etape" in
  pull) exit \${PULL_CODE:-0} ;;
  build) { [ "$service" = "\${BUILD_ECHEC:-}" ] || { [ "$service" = api ] && build_casse; }; } && { echo "erreur de build $service" >&2; exit 1; }; exit 0 ;;
  up)
    [ -n "\${UP_DUREE:-}" ] && exec sleep "\$UP_DUREE"; sante_cassee && exit 1
    attente_cassee && exit 1
    exit \${UP_CODE:-0} ;;
  run)
    echo "sortie vitest"
    [ -z "\${RUN_SORTIE:-}" ] || printf '%b\\n' "$RUN_SORTIE"
    # RUN_ATTEND_ARRET : tests en échec dès qu'un service est arrêté (« docker compose stop ») pendant leur exécution.
    if [ -n "\${RUN_ATTEND_ARRET:-}" ]; then
      for _ in $(seq 100); do grep -q ' stop ' "$(dirname "$0")/journal.log" && exit 1; sleep 0.1; done
    fi
    exit \${RUN_CODE:-0} ;;
  stop) exit 0 ;;
  down) [ "$downs" -ge 2 ] && exit \${DOWN_CODE_FINAL:-\${DOWN_CODE:-0}}; exit \${DOWN_CODE:-0} ;;
  config) printf 'mongo\\napi\\nfront\\ntests\\n' ;;
  ps)
    case "$*" in
      *"--format json"*)
        # Un objet JSON par conteneur (Compose ≥ 2.21) ; PS_TABLEAU=1 : tableau sur une ligne (anciennes versions).
        # ETAT_<SERVICE> = « état [santé] » (défaut « running healthy », « absent » = aucun conteneur) ;
        # service arrêté par « docker compose stop » → exited. Publishers imbriqué (clés homonymes) et accolades dans une chaîne : ignorés.
        objets=()
        for s in mongo api front tests; do
          v="ETAT_$(echo "$s" | tr a-z- A-Z_)"; etat="\${!v-running healthy}"
          grep -q " stop $s\$" "$(dirname "$0")/journal.log" && etat="exited"
          if sante_cassee; then case "$s" in mongo) etat="running unhealthy" ;; api|front) etat=created ;; esac; fi
          if attente_cassee; then case "$s" in mongo) etat="running unhealthy" ;; api|front) etat=created ;; esac; fi
          [ "$etat" = absent ] && continue
          read -r st sa <<<"$etat"; code=0; [ "$st" = exited ] && code=\${CODE_SORTIE:-1}
          objets+=("{\\"ID\\":\\"id-$s\\",\\"Name\\":\\"lmej-test-$s-1\\",\\"Labels\\":\\"note={a},b=}\\",\\"Service\\":\\"$s\\",\\"State\\":\\"$st\\",\\"Health\\":\\"\${sa:-}\\",\\"ExitCode\\":$code,\\"Publishers\\":[{\\"Service\\":\\"autre\\",\\"State\\":\\"faux\\",\\"TargetPort\\":1}]}")
        done
        if [ -n "\${PS_TABLEAU:-}" ]; then (IFS=,; echo "[\${objets[*]}]"); else for o in "\${objets[@]}"; do echo "$o"; done; fi ;;
      *"ps -q mongo"*) echo id-mongo ;;
      *) echo "NAME STATUS" ;;
    esac ;;
  logs) echo "journal de $service"; [ "$service" = mongo ] && attente_cassee && echo "mongo-1  | mongod suspendu pendant l'attente (échec forcé)"; if [ -n "\${LOGS_TEXTE:-}" ]; then echo "$LOGS_TEXTE"; fi ;;
esac`;

// Contrôle « rien ne reste » après chaque nettoyage (critère d'acceptation de la story #204).
const CONTROLE = [
  'docker ps -a -q --filter label=com.docker.compose.project=lmej-test',
  'docker volume ls -q --filter label=com.docker.compose.project=lmej-test',
];
/** Sous-commande de chaque appel : « docker compose -p P -f F <étape> … » → étape ; « docker ps|volume … » → ps|volume. */
const etapesDocker = (appels) => appels.map((a) => (a.startsWith('docker compose ') ? a.split(' ')[6] : a.split(' ')[1]));
const ETAPES_TOUT = ['down', 'ps', 'volume', 'pull', 'build', 'build', 'build', 'up', 'run', 'down', 'ps', 'volume'];

describe('scripts/tests-conteneurs.sh (commande de test unique, rejouable, mêmes commandes en local et en CI)', () => {
  function lancer(args, env = {}) {
    const sim = simuler({ docker: dockerTests });
    const r = executer('scripts/tests-conteneurs.sh', args, { bin: sim.bin, cwd: dossierTemporaire(), env });
    return { r, appels: sim.appels() };
  }
  const F = 'docker compose -p lmej-test -f docker-compose.test.yml';

  it('construire : mongo téléchargé puis chaque image construite séparément', () => {
    const { r, appels } = lancer(['construire']);
    expect(r.status, r.stderr).toBe(0);
    expect(appels).toEqual([`${F} pull mongo`, `${F} build api`, `${F} build front`, `${F} build tests`]);
  });

  it.each(['api', 'front', 'tests'])('construire : échec de %s nommé, arrêt immédiat', (service) => {
    const { r, appels } = lancer(['construire'], { BUILD_ECHEC: service });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`Échec de construction de l'image ${service}`);
    expect(appels.at(-1)).toBe(`${F} build ${service}`);
  });

  it('construire : image mongo introuvable nommée', () => {
    const { r } = lancer(['construire'], { PULL_CODE: '1' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("Échec de construction de l'image mongo");
  });

  it('annotation GitHub Actions uniquement sous GitHub Actions', () => {
    expect(lancer(['construire'], { BUILD_ECHEC: 'api' }).r.stdout).not.toContain('::error');
    const { r } = lancer(['construire'], { BUILD_ECHEC: 'api', GITHUB_ACTIONS: 'true' });
    expect(r.stdout).toContain("::error title=Tests Docker::Échec de construction de l'image api");
  });

  it('demarrer : up --build --wait (santé de mongo, api et front)', () => {
    const { r, appels } = lancer(['demarrer']);
    expect(r.status, r.stderr).toBe(0);
    expect(appels).toEqual([`${F} up --detach --build --wait mongo api front`]);
  });

  it('demarrer en échec : conteneur en cause nommé avec ses 50 dernières lignes de logs', () => {
    const { r, appels } = lancer(['demarrer'], { UP_CODE: '1', ETAT_API: 'running unhealthy', ETAT_FRONT: 'created' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('ÉCHEC : service api (état : running, santé : unhealthy)');
    expect(r.stderr).toContain('Échec du démarrage des conteneurs');
    expect(r.stdout).toContain('journal de api');
    // état lu en JSON, puis ps et logs du service en cause
    expect(appels.slice(1)).toEqual([`${F} ps --all --format json`, `${F} ps --all`, `${F} logs --no-color --tail=50 api`]);
    expect(r.stdout).toContain('--- docker compose -p lmej-test ps ---');
    // mongo sain, front jamais lancé (attend api) : pas mis en cause
    expect(appels.filter((a) => a.includes(' logs '))).toEqual([`${F} logs --no-color --tail=50 api`]);
    expect(r.stdout).toContain('Service front : non démarré (attend ses dépendances)');
  });

  it('demarrer bloqué (service resté « starting ») : interrompu après DELAI_DEMARRAGE s, service nommé', () => {
    const debut = Date.now();
    const { r, appels } = lancer(['demarrer'], { DELAI_DEMARRAGE: '1', UP_DUREE: '60', ETAT_API: 'running starting', ETAT_FRONT: 'created' });
    expect(Date.now() - debut).toBeLessThan(15000); // bien avant les 60 s du « up » simulé
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('Délai de démarrage dépassé (1 s)');
    expect(r.stderr).toContain('ÉCHEC : service api (état : running, santé : starting)');
    expect(appels).toContain(`${F} logs --no-color --tail=50 api`);
  });

  it('demarrer : délai par défaut de 300 s, sans --wait-timeout (absent des anciennes versions de Compose)', () => {
    const script = lire('scripts/tests-conteneurs.sh');
    expect(script).toMatch(/^DELAI_DEMARRAGE=\$\{DELAI_DEMARRAGE:-300\}$/m);
    expect(script).not.toContain('--wait-timeout');
    const { r } = lancer(['demarrer'], { UP_DUREE: '0.2' }); // « up » un peu lent mais dans les temps
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain('300 s au plus');
  });

  it.each(['0', 'abc', '-5'])('demarrer : DELAI_DEMARRAGE=%s refusé avant tout démarrage', (delai) => {
    const { r, appels } = lancer(['demarrer'], { DELAI_DEMARRAGE: delai });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('DELAI_DEMARRAGE invalide');
    expect(appels).toEqual([]);
  });

  it('tester : code des tests Vitest transmis', () => {
    const ok = lancer(['tester']);
    expect(ok.r.status).toBe(0);
    expect(ok.appels).toEqual([`${F} run --rm -T tests`]);
    const ko = lancer(['tester'], { RUN_CODE: '3' });
    expect(ko.r.status).toBe(1);
    expect(ko.r.stderr).toContain('Échec des tests Vitest (code 3)');
    // services sains : le service « tests » lui-même est mis en cause, avec l'état des conteneurs
    expect(ko.r.stderr).toContain('ÉCHEC : service tests');
    expect(ko.appels).toEqual([`${F} run --rm -T tests`, `${F} ps --all --format json`, `${F} ps --all`]);
  });

  // Story #261 : tests navigateur de l'image de test (Playwright, rapporteur « list ») et suites nommées par
  // : un échec propre au vrai Docker reste lisible dans les annotations, sans jeton.
  it('tester : tests Playwright en échec et suites en échec nommés (annotés en CI, durée retirée, sans doublon)', () => {
    const RUN_SORTIE = [
      '  ✓  1 [chromium] › e2e/application.pwa.js:10:3 › manifeste (2.1s)',
      '  ✘  2 [firefox] › e2e/horsConnexion.pwa.js:42:3 › carte servie hors connexion (31.4s)',
      '\\033[31m  ✘  3 [webkit] › e2e/horsConnexion.pwa.js:80:3 › mise à jour (150ms)\\033[39m',
      '  ✘  4 [chromium] › e2e/application.pwa.js:20:3 › installable',
      '  ✘  2 [firefox] › e2e/horsConnexion.pwa.js:42:3 › carte servie hors connexion (31.4s)',
      'SUITE EN ÉCHEC : client (Playwright : application installable et hors connexion)',
      'SUITE EN ÉCHEC : client (Playwright : application installable et hors connexion)',
    ].join('\\n');
    const ko = lancer(['tester'], { RUN_CODE: '1', GITHUB_ACTIONS: 'true', RUN_SORTIE });
    expect(ko.r.status).toBe(1);
    expect(ko.r.stdout.split('\n').filter((l) => l.startsWith('::error title=Test en échec::'))).toEqual([
      '::error title=Test en échec::[firefox] › e2e/horsConnexion.pwa.js:42:3 › carte servie hors connexion',
      '::error title=Test en échec::[webkit] › e2e/horsConnexion.pwa.js:80:3 › mise à jour',
      '::error title=Test en échec::[chromium] › e2e/application.pwa.js:20:3 › installable',
    ]);
    expect(ko.r.stdout.split('\n').filter((l) => l.startsWith('::error title=Suite en échec::'))).toEqual([
      '::error title=Suite en échec::client (Playwright : application installable et hors connexion)',
    ]);
    expect(ko.r.stderr).toContain('Suite en échec : client (Playwright : application installable et hors connexion)\n');
    // hors CI : nommés sur stderr, aucune annotation
    const local = lancer(['tester'], { RUN_CODE: '1', RUN_SORTIE });
    expect(local.r.stderr).toContain('Test en échec : [chromium] › e2e/application.pwa.js:20:3 › installable\n');
    expect(local.r.stdout).not.toContain('::error');
  });

  it('tester : tests en échec nommés d’après la sortie Vitest (annotés en CI, sans doublon ni couleurs)', () => {
    const RUN_SORTIE = ' FAIL  test/a.test.js > groupe > cas\\n FAIL  test/a.test.js > groupe > cas\\n\\033[31m FAIL \\033[39m test/b.test.js > autre\\n ✓ test/c.test.js';
    const ko = lancer(['tester'], { RUN_CODE: '1', GITHUB_ACTIONS: 'true', RUN_SORTIE });
    expect(ko.r.status).toBe(1);
    expect(ko.r.stdout).toContain('sortie vitest');
    expect(ko.r.stderr).toContain('Test en échec : test/a.test.js > groupe > cas\nTest en échec : test/b.test.js > autre\n');
    expect(ko.r.stdout.split('\n').filter((l) => l.startsWith('::error title=Test en échec::'))).toEqual([
      '::error title=Test en échec::test/a.test.js > groupe > cas',
      '::error title=Test en échec::test/b.test.js > autre',
    ]);
    // tests au vert : rien de nommé
    const ok = lancer(['tester'], { GITHUB_ACTIONS: 'true', RUN_SORTIE });
    expect(ok.r.status).toBe(0);
    expect(ok.r.stdout).not.toContain('::error');
  });

  it('tester : service arrêté pendant les tests nommé avec ps et ses logs', () => {
    const { r, appels } = lancer(['tester'], { RUN_CODE: '1', ETAT_MONGO: 'exited', CODE_SORTIE: '137' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('ÉCHEC : service mongo (état : exited, code 137)');
    expect(r.stderr).not.toContain('ÉCHEC : service tests');
    expect(appels).toContain(`${F} logs --no-color --tail=50 mongo`);
    expect(r.stdout).toContain('journal de mongo');
  });

  it('nettoyer : down -v --remove-orphans du projet lmej-test, puis contrôle qu’il ne reste ni conteneur ni volume', () => {
    const { r, appels } = lancer(['nettoyer']);
    expect(r.status, r.stderr).toBe(0);
    expect(appels).toEqual([`${F} down -v --remove-orphans`, ...CONTROLE]);
    expect(r.stdout).toContain('Aucun conteneur ni volume du projet lmej-test.');
  });

  it('nettoyer : restes du projet signalés, code 1', () => {
    const { r } = lancer(['nettoyer'], { RESTES: 'abc123' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('Nettoyage incomplet : conteneurs ou volumes du projet lmej-test encore présents : abc123');
  });

  it('tout (npm run test:docker) : down -v avant, construction, up --build --wait, run, puis down -v (trap)', () => {
    const ok = lancer([]);
    expect(ok.r.status, ok.r.stderr).toBe(0);
    expect(etapesDocker(ok.appels)).toEqual(ETAPES_TOUT);
    expect(ok.appels[0]).toBe(`${F} down -v --remove-orphans`);
    expect(ok.appels.at(-3)).toBe(`${F} down -v --remove-orphans`);
  });

  it('tout : rejouable, deux lancements consécutifs sans intervention → code 0 les deux fois', () => {
    for (let i = 0; i < 2; i++) {
      const { r, appels } = lancer([]);
      expect(r.status, r.stderr).toBe(0);
      expect(appels.slice(-2)).toEqual(CONTROLE);
    }
  });

  it.each([
    [{ BUILD_ECHEC: 'front' }, 1],
    [{ UP_CODE: '1', ETAT_MONGO: 'exited' }, 1],
    [{ DELAI_DEMARRAGE: '1', UP_DUREE: '60' }, 1],
    [{ RUN_CODE: '1' }, 1], // test rouge volontaire
  ])('tout en échec (%j) : code ≠ 0 conservé par le trap, nettoyage exécuté', (env, code) => {
    const ko = lancer([], env);
    expect(ko.r.status).toBe(code);
    expect(ko.appels.slice(-3)).toEqual([`${F} down -v --remove-orphans`, ...CONTROLE]);
    expect(ko.r.stdout).toContain('Aucun conteneur ni volume du projet lmej-test.');
  });

  // Les trois échecs forcés de la story #205 (rejoués avec le vrai Docker par scripts/forcer-echecs-conteneurs.sh).
  it.each([
    ['docker compose stop mongo pendant les tests', { RUN_CODE: '1', ETAT_MONGO: 'exited', CODE_SORTIE: '0' }, 'mongo', 'ÉCHEC : service mongo (état : exited, code 0)'],
    ['healthcheck MongoDB cassé', { UP_CODE: '1', ETAT_MONGO: 'running unhealthy', ETAT_API: 'created', ETAT_FRONT: 'created' }, 'mongo', 'ÉCHEC : service mongo (état : running, santé : unhealthy)'],
    ['build du serveur cassé', { BUILD_ECHEC: 'api' }, 'api', "ÉCHEC : service api (construction de l'image"],
  ])('tout, échec forcé (%s) : code ≠ 0, service nommé, diagnostic AVANT le nettoyage du trap', (_, env, service, ligne) => {
    const { r, appels } = lancer([], env);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain(ligne);
    expect(r.stderr).toContain(service);
    const dernierDown = appels.lastIndexOf(`${F} down -v --remove-orphans`);
    expect(dernierDown).toBeGreaterThan(0);
    if (service === 'mongo') {
      const logs = appels.indexOf(`${F} logs --no-color --tail=50 mongo`);
      expect(logs).toBeGreaterThan(-1);
      expect(logs).toBeLessThan(dernierDown);
      expect(appels.indexOf(`${F} ps --all`)).toBeLessThan(logs);
      // dans la sortie aussi : journal du service avant l'annonce du nettoyage final
      expect(r.stdout.indexOf('journal de mongo')).toBeLessThan(r.stdout.lastIndexOf('=== Nettoyage'));
    } else {
      expect(appels.indexOf(`${F} build api`)).toBeLessThan(dernierDown);
    }
  });

  it('tout : le nettoyage final ne masque pas le code d’un test rouge, même s’il échoue lui-même', () => {
    const ko = lancer([], { RUN_CODE: '1', DOWN_CODE_FINAL: '1' });
    expect(ko.r.status).toBe(1);
    expect(ko.r.stderr).toContain('Échec des tests Vitest (code 1)');
    expect(ko.r.stderr).toContain('Échec du nettoyage');
  });

  it('tout : tests verts mais restes après nettoyage → code 1 (rien ne doit survivre au lancement)', () => {
    const ko = lancer([], { RESTES_FINAL: 'vol1' });
    expect(ko.r.status).toBe(1);
    expect(ko.r.stdout).toContain('Tous les tests Vitest passent.');
    expect(ko.r.stderr).toContain('Nettoyage incomplet');
  });

  it('tout : restes du lancement précédent supprimés avant de commencer ; échec de ce nettoyage = arrêt', () => {
    const ko = lancer([], { DOWN_CODE: '1' });
    expect(ko.r.status).toBe(1);
    expect(ko.appels).toEqual([`${F} down -v --remove-orphans`]);
  });

  it('script : set -euo pipefail, projet -p lmej-test, trap EXIT qui conserve le code d’origine', () => {
    const script = lire('scripts/tests-conteneurs.sh');
    expect(script).toMatch(/^set -euo pipefail$/m);
    expect(script).toMatch(/^PROJET=lmej-test$/m);
    expect(script).toContain('COMPOSE=(docker compose -p "$PROJET" -f "$FICHIER")');
    expect(script).toContain('trap nettoyer_a_la_sortie EXIT');
    expect(script).toMatch(/nettoyer_a_la_sortie\(\) \{\n {2}local code=\$\?/);
    expect(existsSync(join(racine, 'scripts/tests-docker.sh'))).toBe(false); // un seul script porte la commande
  });

  it('refuse une étape inconnue', () => {
    expect(lancer(['deployer']).r.status).toBe(2);
  });

  it.each(['construire', 'demarrer', 'tester', 'nettoyer', undefined])(
    'Docker inaccessible (socket refusé, cas reproduit sous WSL2) : cause exacte nommée, aucune commande Compose (%s)',
    (etape) => {
      const env = { INFO_ERREUR: 'permission denied while trying to connect to the docker API at unix:///var/run/docker.sock', GITHUB_ACTIONS: 'true' };
      const { r, appels } = lancer(etape ? [etape] : [], env);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain('Docker inutilisable (permission) : Accès au démon Docker refusé');
      expect(r.stderr).not.toContain('Échec de construction');
      expect(r.stdout).toContain('::error title=Tests Docker::Docker inutilisable (permission)');
      expect(appels).toEqual([]);
    },
  );

  it('démon arrêté : cause « injoignable » nommée', () => {
    const { r } = lancer([], { INFO_ERREUR: 'Cannot connect to the Docker daemon. Is the docker daemon running?' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('Docker inutilisable (injoignable)');
  });

});

describe('scripts/diagnostic-conteneurs.sh (services en échec et leurs logs)', () => {
  function diagnostiquer(args, env = {}) {
    const sim = simuler({ docker: dockerTests });
    const r = executer('scripts/diagnostic-conteneurs.sh', args, { bin: sim.bin, cwd: dossierTemporaire(), env });
    return { r, appels: sim.appels() };
  }

  it('tous sains : aucun service en échec, code 0', () => {
    const { r, appels } = diagnostiquer(['docker-compose.test.yml', 'mongo', 'api']);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('Aucun conteneur en échec identifié.');
    expect(appels.some((a) => a.includes(' logs '))).toBe(false);
  });

  it.each([
    ['exited', 'état : exited'],
    ['restarting', 'état : restarting'],
    ['running starting', 'santé : starting'],
    ['running unhealthy', 'santé : unhealthy'],
    ['absent', 'état : absent'],
  ])('mongo « %s » : nommé, logs affichés, code 1', (etat, attendu) => {
    const { r, appels } = diagnostiquer(['docker-compose.test.yml', 'mongo', 'api'], { ETAT_MONGO: etat, ETAT_API: 'created' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('ÉCHEC : service mongo');
    expect(r.stderr).toContain(attendu);
    expect(r.stderr).toContain('Services en échec : mongo');
    expect(r.stdout).toContain('mongo : 50 dernières lignes de logs');
    expect(appels).toEqual([
      'docker compose -f docker-compose.test.yml ps --all --format json',
      'docker compose -f docker-compose.test.yml ps --all',
      'docker compose -f docker-compose.test.yml logs --no-color --tail=50 mongo',
    ]);
  });

  it('sans service indiqué : tous les services du fichier ; service sans healthcheck en marche = prêt', () => {
    const { r, appels } = diagnostiquer(['docker-compose.test.yml'], { ETAT_TESTS: 'running', ETAT_FRONT: 'exited' });
    expect(r.status).toBe(1);
    expect(appels).toContain('docker compose -f docker-compose.test.yml config --services');
    expect(r.stderr).toContain('Services en échec : front');
  });


  it('annotation GitHub Actions du conteneur en cause', () => {
    const { r } = diagnostiquer(['docker-compose.test.yml', 'api'], { ETAT_API: 'exited', GITHUB_ACTIONS: 'true' });
    expect(r.stdout).toContain('::error title=Conteneurs::ÉCHEC : service api (état : exited, code 1)');
  });

  it('ps en tableau JSON (anciennes versions de Compose) : même lecture, objets imbriqués ignorés', () => {
    const tableau = diagnostiquer(['docker-compose.test.yml', 'mongo', 'api', 'front'], { PS_TABLEAU: '1', ETAT_API: 'exited', ETAT_FRONT: 'created' });
    expect(tableau.r.status).toBe(1);
    expect(tableau.r.stderr).toContain('ÉCHEC : service api (état : exited, code 1)');
    expect(tableau.r.stderr).toContain('Services en échec : api\n');
    expect(tableau.r.stderr).not.toContain('autre');
    expect(diagnostiquer(['docker-compose.test.yml', 'mongo', 'api'], { PS_TABLEAU: '1' }).r.status).toBe(0);
  });

  it('ps --format json illisible ou vide : chaque service est signalé « absent »', () => {
    const { r } = diagnostiquer(['docker-compose.test.yml', 'mongo'], { ETAT_MONGO: 'absent' });
    expect(r.stderr).toContain('ÉCHEC : service mongo (état : absent)');
  });
});

describe('scripts/etats-compose.awk (vrai analyseur JSON de « docker compose ps --format json »)', () => {
  // Chaque awk présent sur la machine (mawk, nawk, gawk, busybox) : le script n'emploie que de l'awk POSIX.
  const awks = ['awk', 'mawk', 'nawk', 'gawk']
    .filter((a) => spawnSync('bash', ['-c', `command -v ${a}`]).status === 0)
    .map((a) => [a]);
  if (spawnSync('bash', ['-c', 'command -v busybox']).status === 0) awks.push(['busybox', 'awk']);
  const lireEtats = (awk, json) => {
    const r = spawnSync(awk[0], [...awk.slice(1), '-f', join(racine, 'scripts/etats-compose.awk')], { input: json, encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
    return r.stdout.split('\n').filter(Boolean).map((l) => l.split('\t'));
  };

  describe.each(awks)('%s', (...awk) => {
    it('NDJSON et tableau : service, état, code, santé ; valeur absente, vide ou null → « - »', () => {
      const a = { Service: 'mongo', State: 'running', Health: 'healthy', ExitCode: 0 };
      const b = { Service: 'api', State: 'exited', Health: '', ExitCode: 137, Labels: null };
      const attendu = [['mongo', 'running', '0', 'healthy'], ['api', 'exited', '137', '-']];
      expect(lireEtats(awk, `${JSON.stringify(a)}\n${JSON.stringify(b)}\n`)).toEqual(attendu);
      expect(lireEtats(awk, JSON.stringify([a, b]))).toEqual(attendu);
      expect(lireEtats(awk, JSON.stringify([a, b], null, 2))).toEqual(attendu); // retours à la ligne et indentation
      expect(lireEtats(awk, '{"Service":"front"}')).toEqual([['front', '-', '-', '-']]);
      expect(lireEtats(awk, '[]')).toEqual([]);
      expect(lireEtats(awk, '')).toEqual([]);
    });

    it('chaînes imitant « "State":"…" » (guillemets échappés) et clés homonymes imbriquées : jamais confondues', () => {
      const piege = {
        Command: 'echo "State":"running" "Health":"healthy" {"Service":"faux"}',
        Labels: 'a=\\"State\\":\\"running\\",b=}{',
        Name: 'x\\',
        Publishers: [{ Service: 'autre', State: 'faux', Health: 'healthy', ExitCode: 9 }],
        Mounts: { State: 'faux', liste: [[{ Service: 'z' }], 1, true, false, null, -1.5e3] },
        Service: 'mongo',
        State: 'exited',
        ExitCode: 1,
        Health: 'unhealthy',
        Status: 'Exited (1) "State":"running"',
      };
      expect(lireEtats(awk, JSON.stringify(piege))).toEqual([['mongo', 'exited', '1', 'unhealthy']]);
      // Même piège placé AVANT les vraies clés, puis clé « State » d'abord dans une chaîne seule.
      expect(lireEtats(awk, '{"Note":"\\"State\\":\\"running\\"","State":"restarting","Service":"api"}')).toEqual([['api', 'restarting', '-', '-']]);
    });

    it('échappements déchiffrés (\\" \\\\ \\/ \\n \\t \\u) ; tabulations et retours à la ligne neutralisés', () => {
      expect(lireEtats(awk, '{"Service":"a\\/b\\"c\\\\","State":"x\\ty\\nz","Health":"\\u0068"}')).toEqual([['a/b"c\\', 'x y z', '-', '\\u0068']]);
    });

    it('JSON invalide : objets complets gardés, lecture arrêtée sans erreur', () => {
      expect(lireEtats(awk, 'permission denied')).toEqual([]);
      expect(lireEtats(awk, '{"Service":"mongo","State":"running"}\n{"Service":"api","State":"run')).toEqual([['mongo', 'running', '-', '-']]);
      expect(lireEtats(awk, '{"Service":"api","State":"x\\q"}')).toEqual([]);
      expect(lireEtats(awk, '{"Service":"api","ExitCode":01}')).toEqual([]);
    });
  });

  it('diagnostic-conteneurs.sh l’emploie (plus aucune lecture par expression régulière)', () => {
    const diag = lire('scripts/diagnostic-conteneurs.sh');
    expect(diag).toMatch(/awk -f scripts\/etats-compose\.awk/);
    expect(diag).not.toMatch(/match\(/);
  });
});

describe('scripts/forcer-echecs-conteneurs.sh (échecs forcés rejoués sur une copie neuve, docker simulé)', () => {
  const enGit = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: racine, encoding: 'utf8' }).stdout.trim() === 'true';
  function forcer(args, env = {}) {
    const sim = simuler({ docker: dockerTests });
    const preuves = dossierTemporaire();
    const r = executer('scripts/forcer-echecs-conteneurs.sh', args, { bin: sim.bin, cwd: dossierTemporaire(), env: { DOSSIER_PREUVES: preuves, ...env } });
    const preuve = (cas) => readFileSync(join(preuves, `${cas}.log`), 'utf8');
    return { r, appels: sim.appels(), preuve };
  }
  const F = 'docker compose -p lmej-test -f docker-compose.test.yml';

  it.skipIf(!enGit)('arret-mongo : mongo arrêté une fois les tests lancés → code ≠ 0, « ÉCHEC : service mongo », logs avant nettoyage', () => {
    const { r, appels, preuve } = forcer(['arret-mongo'], { RUN_ATTEND_ARRET: '1' });
    expect(r.status, r.stderr + r.stdout).toBe(0);
    expect(r.stdout).toMatch(/^OK arret-mongo : code 1, ÉCHEC : service mongo \(état : exited/m);
    expect(appels.indexOf(`${F} stop mongo`)).toBeGreaterThan(appels.indexOf(`${F} run --rm -T tests`));
    expect(appels.indexOf(`${F} logs --no-color --tail=50 mongo`)).toBeLessThan(appels.lastIndexOf(`${F} down -v --remove-orphans`));
    expect(preuve('arret-mongo')).toContain('journal de mongo');
  });

  it.skipIf(!enGit)('sante-mongo : healthcheck cassé dans la copie seulement → « ÉCHEC : service mongo (… santé : unhealthy) »', () => {
    const { r, preuve } = forcer(['sante-mongo']);
    expect(r.status, r.stderr + r.stdout).toBe(0);
    expect(preuve('sante-mongo')).toContain('ÉCHEC : service mongo (état : running, santé : unhealthy)');
    expect(preuve('sante-mongo')).toMatch(/code de sortie : [1-9]/);
    expect(lire('docker-compose.test.yml')).toContain('"mongo", "--quiet"'); // dépôt intact
  });

  it.skipIf(!enGit)('build-api : build du serveur cassé dans la copie → « ÉCHEC : service api »', () => {
    const { r, preuve } = forcer(['build-api']);
    expect(r.status, r.stderr + r.stdout).toBe(0);
    expect(r.stdout).toContain("OK build-api : code 1, ÉCHEC : service api (construction de l'image");
    expect(preuve('build-api')).toContain("Échec de construction de l'image api");
    expect(lire('server/Dockerfile')).not.toContain('exit 1');
  });

  it.skipIf(!enGit)('échec attendu non obtenu (code 0) : KO, code 1', () => {
    // Docker simulé dont les tests passent malgré l'arrêt de mongo : code 0 → KO.
    const { r } = forcer(['arret-mongo']);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('KO arret-mongo : code 0');
  });

  it.skipIf(!enGit)('attente-mongo : mongod suspendu dès son lancement pendant « up --wait » → unhealthy, mongo nommé, nettoyage', () => {
    const { r, appels, preuve } = forcer(['attente-mongo']);
    expect(r.status, r.stderr + r.stdout).toBe(0);
    expect(r.stdout).toContain('OK attente-mongo : code 1, ÉCHEC : service mongo (état : running, santé : unhealthy)');
    const sortie = preuve('attente-mongo');
    // marque écrite par le conteneur (journaux de mongo relus par le diagnostic), plus aucun « docker kill » à la course
    expect(sortie).toContain("mongo-1  | mongod suspendu pendant l'attente (échec forcé)");
    expect(sortie).toContain('Échec du démarrage des conteneurs');
    expect(sortie).toContain('Aucun conteneur ni volume du projet lmej-test.');
    expect(appels.some((a) => a.startsWith('docker kill'))).toBe(false);
    expect(appels).toContain(`${F} up --detach --build --wait mongo api front`);
    expect(appels.some((a) => a.includes(' run --rm -T tests'))).toBe(false);
    expect(appels.indexOf(`${F} logs --no-color --tail=50 mongo`)).toBeLessThan(appels.lastIndexOf(`${F} down -v --remove-orphans`));
    expect(lire('docker-compose.test.yml')).not.toContain('attente-mongo'); // dépôt intact
  });

  it.skipIf(!enGit)('attente-mongo sans marque dans les journaux (point d’entrée non exécuté) : KO', () => {
    const sansMarque = simuler({ docker: dockerTests.replace(`echo "mongo-1  | mongod suspendu pendant l'attente (échec forcé)"`, 'true') });
    const k = executer('scripts/forcer-echecs-conteneurs.sh', ['attente-mongo'], { bin: sansMarque.bin, cwd: dossierTemporaire(), env: { DOSSIER_PREUVES: dossierTemporaire() } });
    expect(k.status).toBe(1);
    expect(k.stderr).toContain('KO attente-mongo : marque absente des journaux de mongo');
  });

  // Story #225 : plus de contrôle de santé espacé ; la course est supprimée par construction.
  describe('attente-mongo : copie préparée (--preparer)', () => {
    const preparer = () => {
      const dossier = dossierTemporaire();
      writeFileSync(join(dossier, 'docker-compose.test.yml'), lire('docker-compose.test.yml'));
      const r = executer('scripts/forcer-echecs-conteneurs.sh', ['--preparer', 'attente-mongo', dossier], { bin: simuler({}).bin });
      return { r, services: parse(readFileSync(join(dossier, 'docker-compose.test.yml'), 'utf8')).services };
    };
    const origine = parse(lire('docker-compose.test.yml')).services;

    it('healthcheck de mongo identique (commande ET délais), seul le point d’entrée de mongo ajouté', () => {
      const { r, services } = preparer();
      expect(r.status, r.stderr).toBe(0);
      expect(services.mongo.healthcheck).toEqual(origine.mongo.healthcheck);
      expect(services.mongo.healthcheck.test).toEqual(['CMD', 'mongo', '--quiet', '--eval', "db.adminCommand('ping')"]);
      expect(services.mongo.entrypoint.slice(0, 2)).toEqual(['sh', '-c']);
      const { entrypoint, ...reste } = services.mongo;
      expect(reste).toEqual(origine.mongo);
      for (const nom of Object.keys(origine).filter((n) => n !== 'mongo')) expect(services[nom], nom).toEqual(origine[nom]);
      expect(lire('scripts/forcer-echecs-conteneurs.sh')).not.toMatch(/interval: 30s|retries: 3|docker kill/);
    });

    it('point d’entrée exécuté pour de vrai : mongod suspendu dès son lancement (état T), marque écrite, sortie sur SIGTERM', async () => {
      const { services } = preparer();
      const commande = services.mongo.entrypoint[2].replaceAll('$$', '$'); // interpolation Compose
      const bin = dossierTemporaire();
      const pidFichier = join(bin, 'mongod.pid');
      // Faux point d'entrée officiel : note son PID puis « tourne » comme mongod.
      writeFileSync(join(bin, 'docker-entrypoint.sh'), `#!/bin/sh\necho $$ > "${pidFichier}"\nexec sleep 60\n`, { mode: 0o755 });
      // Groupe de processus propre (detached) : le faux mongod suspendu est tué avec lui à la fin.
      const sh = spawn('sh', ['-c', commande], { detached: true, env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
      let sortie = '';
      sh.stdout.on('data', (d) => { sortie += d; });
      const attendre = async (condition) => { for (let i = 0; i < 100 && !condition(); i++) await new Promise((ok) => setTimeout(ok, 50)); };
      await attendre(() => sortie.includes('échec forcé'));
      expect(sortie).toContain("mongod suspendu pendant l'attente (échec forcé)");
      const etat = () => {
        try { return readFileSync(`/proc/${readFileSync(pidFichier, 'utf8').trim()}/stat`, 'utf8').split(') ')[1][0]; } catch { return null; }
      };
      // Le faux mongod peut ne pas avoir encore écrit son PID s'il a été suspendu avant : alors il n'a rien pu faire.
      await attendre(() => etat() !== null);
      if (etat() !== null) expect(etat()).toBe('T');
      const fin = new Promise((ok) => sh.on('exit', (code, signal) => ok({ code, signal })));
      sh.kill('SIGTERM');
      expect(await fin).toEqual({ code: 143, signal: null });
      for (const signal of ['SIGKILL', 'SIGCONT']) {
        try { process.kill(-sh.pid, signal); } catch { /* groupe déjà vide */ }
      }
    }, DELAI_SCRIPTS_MS);
  });

  it('cas inconnu refusé', () => {
    expect(forcer(['autre']).r.status).toBe(2);
  });
});

describe('scripts/forcer-echecs-conteneurs.sh --verifier (relecture d’un dossier de preuves, ex. artefact CI)', () => {
  const PREUVES_VALIDES = {
    'arret-mongo': "Docker (serveur) : 27.5.1\n--- docker compose stop mongo (échec forcé) ---\nÉCHEC : service mongo (état : exited, code 1)\ncode de sortie : 1\n",
    'sante-mongo': 'Docker (serveur) : 27.5.1\nÉCHEC : service mongo (état : running, santé : unhealthy)\ncode de sortie : 1\n',
    'build-api': "Docker (serveur) : 27.5.1\nÉCHEC : service api (construction de l'image)\nÉchec de construction de l'image api\ncode de sortie : 1\n",
    'attente-mongo': "Docker (serveur) : 27.5.1\nÉCHEC : service mongo (état : running, santé : unhealthy)\nmongo-1  | mongod suspendu pendant l'attente (échec forcé)\ncode de sortie : 1\n",
  };
  function verifier(modifier = {}) {
    const dossier = dossierTemporaire();
    for (const [cas, texte] of Object.entries({ ...PREUVES_VALIDES, ...modifier })) {
      if (texte !== null) writeFileSync(join(dossier, `${cas}.log`), texte);
    }
    return executer('scripts/forcer-echecs-conteneurs.sh', ['--verifier', dossier], { bin: simuler({}).bin, env: { GITHUB_ACTIONS: 'true' } });
  }

  it('quatre preuves complètes : OK par cas, code 0', () => {
    const r = verifier();
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain('Preuve OK arret-mongo : Docker (serveur) : 27.5.1, code de sortie : 1, ÉCHEC : service mongo');
    expect(r.stdout).toContain('Preuve OK build-api');
    expect(r.stdout).toContain('Preuve OK attente-mongo');
  });

  it.each([
    ['sortie du docker simulé (démon muet, version inconnue)', 'sante-mongo', PREUVES_VALIDES['sante-mongo'].replace('27.5.1', 'inconnu'), 'version du démon Docker absente'],
    ['code 0', 'build-api', PREUVES_VALIDES['build-api'].replace('code de sortie : 1', 'code de sortie : 0'), 'code ≠ 0 absent'],
    ['autre service nommé', 'arret-mongo', PREUVES_VALIDES['arret-mongo'].replace('service mongo', 'service api'), '« ÉCHEC : service mongo » absent'],
    ['cause forcée absente', 'arret-mongo', PREUVES_VALIDES['arret-mongo'].replace(/^---.*\n/m, ''), '« stop mongo (échec forcé) » absent'],
    ['fichier manquant', 'sante-mongo', null, 'sortie absente'],
    ['attente-mongo sans marque du conteneur', 'attente-mongo', PREUVES_VALIDES['attente-mongo'].replace(/^mongo-1.*\n/m, ''), "« mongod suspendu pendant l'attente (échec forcé) » absent"],
  ])('%s → KO nommé, annotation CI, code 1', (_, cas, texte, motif) => {
    const r = verifier({ [cas]: texte });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`Preuve KO ${cas} : ${motif}`);
    expect(r.stdout).toContain(`::error title=Preuve ${cas}::`);
  });

  it.skipIf(spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: racine, encoding: 'utf8' }).stdout.trim() !== 'true')(
    'chaque sortie produite commence par la version du démon ; démon muet → preuves refusées (code 1)', () => {
      const preuves = dossierTemporaire();
      const sim = simuler({ docker: dockerTests });
      const ok = executer('scripts/forcer-echecs-conteneurs.sh', [], { bin: sim.bin, cwd: dossierTemporaire(), env: { DOSSIER_PREUVES: preuves, RUN_ATTEND_ARRET: '1' } });
      expect(ok.status, ok.stderr).toBe(0);
      expect(readFileSync(join(preuves, 'build-api.log'), 'utf8')).toMatch(/^Docker \(serveur\) : 27\.5\.1\n/);
      expect(ok.stdout).toContain('Preuve OK sante-mongo');
      const muet = executer('scripts/forcer-echecs-conteneurs.sh', [], {
        bin: simuler({ docker: dockerTests }).bin, cwd: dossierTemporaire(), env: { DOSSIER_PREUVES: dossierTemporaire(), RUN_ATTEND_ARRET: '1', VERSION_DOCKER: '' },
      });
      expect(muet.status).toBe(1);
      expect(muet.stderr).toContain('Preuve KO build-api : version du démon Docker absente');
    }, 120_000);
});

describe('scripts/preuves-docker.sh (clone neuf sous ~, deux lancements, MongoDB local sur 27017 ; docker simulé)', () => {
  const enGit = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: racine, encoding: 'utf8' }).stdout.trim() === 'true';
  const portLibre = () => Number(execFileSync('node', ['-e', "const s=require('net').createServer().listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})"], { encoding: 'utf8' }).trim());

  function prouver(env = {}) {
    const sim = simuler({ docker: dockerTests });
    const maison = dossierTemporaire();
    const preuves = dossierTemporaire();
    const r = executer('scripts/preuves-docker.sh', [], {
      bin: sim.bin, cwd: dossierTemporaire(), env: { HOME: maison, DOSSIER_PREUVES: preuves, PORT_MONGO_LOCAL: String(portLibre()), ...env },
    });
    const preuve = (f) => readFileSync(join(preuves, f), 'utf8');
    return { r, appels: sim.appels(), preuve, preuves, maison };
  }
  const F = 'docker compose -p lmej-test -f docker-compose.test.yml';

  it.skipIf(!enGit)('tout va bien : clone sous ~ sans .env, trois lancements au code 0, aucun reste, MongoDB local démarré puis supprimé', () => {
    const { r, appels, preuve, preuves, maison } = prouver({ MONGO_LOCAL_SIMULE: '1' });
    expect(r.status, r.stderr + r.stdout).toBe(0);
    expect(readdirSync(preuves).sort()).toEqual([
      'environnement.txt', 'etat-docker.txt', 'lancement-1.log', 'lancement-2.log', 'lancement-3.log',
      'restes-1.txt', 'restes-2.txt', 'restes-3.txt', 'resume.md',
    ]);
    const env = preuve('environnement.txt');
    expect(env).toMatch(/^Docker \(serveur\) : 27\.5\.1$/m);
    expect(env).toMatch(/^WSL2 : (oui|non)$/m);
    expect(env).toContain(`Clone : ${maison}/lmej-preuve-`);
    expect(env).toContain('(sous $HOME : oui)');
    expect(env).toMatch(/MongoDB local : conteneur lmej-preuve-mongo publié sur 127\.0\.0\.1:\d+/);
    for (const n of [1, 2, 3]) {
      expect(preuve(`lancement-${n}.log`)).toMatch(/code de sortie : 0\n$/);
      expect(preuve(`restes-${n}.txt`)).toBe(
        '$ docker ps -a -q --filter label=com.docker.compose.project=lmej-test\n$ docker volume ls -q --filter label=com.docker.compose.project=lmej-test\n',
      );
    }
    expect(preuve('resume.md')).toContain('| 3 | MongoDB local sur');
    expect(preuve('resume.md').match(/\| OK \|/g)).toHaveLength(3);
    // Trois commandes complètes (run des tests), MongoDB local lancé avant la 3e seulement, puis supprimé.
    const runs = appels.map((a, i) => [a, i]).filter(([a]) => a === `${F} run --rm -T tests`).map(([, i]) => i);
    expect(runs).toHaveLength(3);
    const lancement = appels.findIndex((a) => a.startsWith('docker run -d --name lmej-preuve-mongo -p 127.0.0.1:'));
    expect(lancement).toBeGreaterThan(runs[1]);
    expect(lancement).toBeLessThan(runs[2]);
    expect(appels.at(-1)).toBe('docker rm -f lmej-preuve-mongo');
    expect(readdirSync(maison)).toEqual([]); // clone supprimé
  }, 60_000);

  it.skipIf(!enGit)('port 27017 déjà occupé sur l’hôte : gardé tel quel, aucun conteneur MongoDB lancé', async () => {
    const { createServer } = await import('node:net');
    const serveur = createServer((s) => s.end());
    await new Promise((ok) => serveur.listen(0, '127.0.0.1', ok));
    try {
      const sim = simuler({ docker: dockerTests });
      const preuves = dossierTemporaire();
      const { spawn } = await import('node:child_process');
      const r = await new Promise((ok) => {
        const p = spawn('bash', [join(racine, 'scripts/preuves-docker.sh')], {
          env: { PATH: `${sim.bin}:${process.env.PATH}`, HOME: dossierTemporaire(), DOSSIER_PREUVES: preuves, PORT_MONGO_LOCAL: String(serveur.address().port) },
        });
        p.on('close', (code) => ok(code));
      });
      expect(r).toBe(0);
      expect(readFileSync(join(preuves, 'environnement.txt'), 'utf8')).toContain('déjà ouvert sur l\'hôte, gardé tel quel');
      expect(sim.appels().some((a) => a.startsWith('docker run -d') || a.startsWith('docker rm'))).toBe(false);
    } finally {
      serveur.close();
    }
  }, 60_000);

  it.skipIf(!enGit)('lancement en échec ou restes : KO dans le résumé, annotation CI, code 1', () => {
    const { r, preuve } = prouver({ MONGO_LOCAL_SIMULE: '1', RUN_CODE: '1', GITHUB_ACTIONS: 'true' });
    expect(r.status).toBe(1);
    expect(preuve('resume.md')).toMatch(/\| 1 \| clone neuf, sans \.env \| 1 \| 0 \| KO \|/);
    expect(r.stdout).toContain('::error title=Preuves Docker::lancement 1');
    const restes = prouver({ MONGO_LOCAL_SIMULE: '1', RESTES: 'abc123' });
    expect(restes.r.status).toBe(1);
    expect(restes.preuve('restes-2.txt')).toContain('abc123');
  }, 120_000);

  it.skipIf(!enGit)('MongoDB local jamais prêt : 3e lancement impossible, KO, code 1', () => {
    const { r, preuve, appels } = prouver({ ATTENTE_MONGO_LOCAL: '1' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('3e lancement impossible');
    expect(preuve('resume.md')).toContain('KO (port jamais ouvert)');
    expect(appels.filter((a) => a === `${F} run --rm -T tests`)).toHaveLength(2);
  }, 60_000);

  it('Docker inutilisable : cause nommée, code 3, aucune commande Compose', () => {
    const sim = simuler({ docker: dockerTests });
    const r = executer('scripts/preuves-docker.sh', [], {
      bin: sim.bin, env: { DOSSIER_PREUVES: dossierTemporaire(), INFO_ERREUR: 'permission denied while trying to connect to the docker API at unix:///var/run/docker.sock' },
    });
    expect(r.status).toBe(3);
    expect(r.stderr).toContain('Docker inutilisable (permission)');
    expect(sim.appels()).toEqual([]);
  });
});

describe('README « Lancer les tests en conteneurs » suivi à la lettre sur un clone neuf (docker simulé)', () => {
  const readme = lire('README.md');
  const section = readme.split(/^## Lancer les tests en conteneurs$/m)[1]?.split('\n## ')[0] ?? '';
  const blocs = [...section.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1].trim().split('\n'));
  const enGit = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: racine, encoding: 'utf8' }).stdout.trim() === 'true';

  /** Copie neuve des fichiers du dépôt (suivis + nouveaux non ignorés), sans .env ni dépendances. */
  function cloneNeuf() {
    const dossier = dossierTemporaire();
    const fichiers = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: racine, encoding: 'utf8' })
      .split('\0').filter((f) => f && existsSync(join(racine, f)));
    for (const f of fichiers) {
      mkdirSync(dirname(join(dossier, f)), { recursive: true });
      writeFileSync(join(dossier, f), readFileSync(join(racine, f)));
      chmodSync(join(dossier, f), statSync(join(racine, f)).mode); // droit d'exécution gardé, comme git clone
    }
    return dossier;
  }

  function suivre(lignes, dossier, sim, env = {}) {
    const base = { PATH: `${sim.bin}:${process.env.PATH}`, HOME: process.env.HOME, ...env };
    return lignes.map((ligne) => spawnSync('bash', ['-c', ligne], { cwd: dossier, env: base, encoding: 'utf8' }));
  }

  it.skipIf(!enGit)('./scripts/tests-conteneurs.sh sans .env : down -v, construction, up --build --wait, run, down -v, code 0', () => {
    const dossier = cloneNeuf();
    expect(existsSync(join(dossier, '.env'))).toBe(false);
    const sim = simuler({ docker: dockerTests });
    const resultats = suivre(blocs[0], dossier, sim);
    resultats.forEach((r, i) => expect(r.status, `${blocs[0][i]}\n${r.stderr}`).toBe(0));
    expect(existsSync(join(dossier, '.env'))).toBe(false);
    expect(etapesDocker(sim.appels())).toEqual(ETAPES_TOUT);
  });

  it.skipIf(!enGit)('relancée aussitôt sur le même clone, sans intervention : code 0 les deux fois', () => {
    const dossier = cloneNeuf();
    const sim = simuler({ docker: dockerTests });
    for (let i = 0; i < 2; i++) suivre(blocs[0], dossier, sim).forEach((r) => expect(r.status, r.stderr).toBe(0));
    expect(etapesDocker(sim.appels())).toEqual([...ETAPES_TOUT, ...ETAPES_TOUT]);
  });

  it.skipIf(!enGit)('un test en échec : code non nul, conteneurs supprimés quand même', () => {
    const dossier = cloneNeuf();
    const sim = simuler({ docker: dockerTests });
    const [lancement] = suivre(blocs[0], dossier, sim, { RUN_CODE: '1' });
    expect(lancement.status).not.toBe(0);
    expect(sim.appels().slice(-3)).toEqual(['docker compose -p lmej-test -f docker-compose.test.yml down -v --remove-orphans', ...CONTROLE]);
  });

  it.skipIf(!enGit)('lecture des logs et arrêt : commandes du README visant le projet lmej-test (docker-compose.test.yml)', () => {
    const dossier = cloneNeuf();
    const sim = simuler({ docker: dockerTests });
    const lignes = [...blocs[1], ...blocs[2]].map((l) => l.replace('<service>', 'api'));
    suivre(lignes, dossier, sim).forEach((r, i) => expect(r.status, `${lignes[i]}\n${r.stderr}`).toBe(0));
    const appels = sim.appels();
    expect(appels).toContain('docker compose -p lmej-test -f docker-compose.test.yml logs api');
    expect(appels.at(-1)).toBe('docker compose -p lmej-test -f docker-compose.test.yml down -v');
    expect(appels.filter((a) => a.startsWith('docker compose ')).every((a) => a.startsWith('docker compose -p lmej-test -f docker-compose.test.yml '))).toBe(true);
  });
});

describe('.github/workflows/ci.yml : job « tests » rejoué étape par étape (copie neuve, docker simulé)', () => {
  const ci = parse(lire('.github/workflows/ci.yml'));
  const enGit = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: racine, encoding: 'utf8' }).stdout.trim() === 'true';

  /** Sémantique GitHub Actions : après un échec, seules les étapes « if: always() » s'exécutent ; « uses » ignoré. */
  function rejouerJob(nom, env = {}) {
    const dossier = dossierTemporaire();
    execFileSync('bash', ['-c', 'git ls-files --cached --others --exclude-standard -z | while IFS= read -r -d "" f; do [ -e "$f" ] && printf "%s\\0" "$f"; done | tar --null -T - -cf - | tar -C "$1" -xf -', '_', dossier], { cwd: racine });
    const sim = simuler({ docker: dockerTests });
    let echoue = false;
    const etapes = [];
    for (const etape of ci.jobs[nom].steps.filter((e) => e.run)) {
      if (echoue && etape.if !== 'always()') {
        etapes.push([etape.name, 'sautée']);
        continue;
      }
      const r = spawnSync('bash', ['-e', '-c', etape.run], {
        cwd: dossier,
        env: { PATH: `${sim.bin}:${process.env.PATH}`, HOME: process.env.HOME, GITHUB_ACTIONS: 'true', ...env },
        encoding: 'utf8',
      });
      etapes.push([etape.name, r.status === 0 ? 'ok' : 'échec']);
      if (r.status !== 0) echoue = true;
    }
    return { etapes, appels: sim.appels(), echoue, dossier };
  }

  it.skipIf(!enGit)('tout va bien : l’étape unique réussit (nettoyer → construire → démarrer → tester → nettoyer)', () => {
    const { etapes, appels, echoue, dossier } = rejouerJob('tests');
    expect(echoue).toBe(false);
    expect(etapes).toEqual([['Tests en conteneurs (script unique)', 'ok']]);
    expect(existsSync(join(dossier, '.env'))).toBe(false); // aucun .env requis
    expect(etapesDocker(appels)).toEqual(ETAPES_TOUT);
  });

  it.skipIf(!enGit)('démarrage bloqué : étape en échec (délai, service nommé), conteneurs supprimés quand même (trap)', () => {
    const { etapes, appels } = rejouerJob('tests', { DELAI_DEMARRAGE: '1', UP_DUREE: '60', ETAT_MONGO: 'running starting' });
    expect(etapes).toEqual([['Tests en conteneurs (script unique)', 'échec']]);
    expect(appels.slice(-3)).toEqual(['docker compose -p lmej-test -f docker-compose.test.yml down -v --remove-orphans', ...CONTROLE]);
  });

  it.skipIf(!enGit)('un test en échec : étape en échec, conteneurs supprimés quand même (trap)', () => {
    const { etapes, appels } = rejouerJob('tests', { RUN_CODE: '1' });
    expect(etapes).toEqual([['Tests en conteneurs (script unique)', 'échec']]);
    expect(appels.slice(-3)).toEqual(['docker compose -p lmej-test -f docker-compose.test.yml down -v --remove-orphans', ...CONTROLE]);
  });

  it('chaque job Docker a une limite de durée (timeout-minutes) bien inférieure aux 6 h par défaut', () => {
    for (const nom of ['tests', 'readme-tests-docker', 'echecs-forces', 'preuves-docker', 'clone-docker', 'compose-devpilot']) {
      expect(ci.jobs[nom]['timeout-minutes'], nom).toBeGreaterThan(0);
      expect(ci.jobs[nom]['timeout-minutes'], nom).toBeLessThanOrEqual(60);
    }
  });

  it('job « echecs-forces » : les trois échecs forcés rejoués, sorties gardées en artefact même en échec', () => {
    const job = ci.jobs['echecs-forces'];
    expect(job.services).toBeUndefined();
    expect(job.steps.map((e) => e.run).filter(Boolean)).toEqual([
      'DOSSIER_PREUVES="$RUNNER_TEMP/preuves-echecs" bash scripts/forcer-echecs-conteneurs.sh',
      'bash scripts/forcer-echecs-conteneurs.sh --verifier "$RUNNER_TEMP/preuves-echecs"',
    ]);
    expect(job.steps.find((e) => e.run?.includes('--verifier')).if).toBe('always()');
    const artefact = job.steps.find((e) => e.uses?.startsWith('actions/upload-artifact'));
    expect(artefact.if).toBe('always()');
    expect(artefact.with.path).toContain('preuves-echecs');
  });

  it('job « preuves-docker » : clone neuf, trois lancements, artefact gardé même en échec, durée bornée', () => {
    const job = ci.jobs['preuves-docker'];
    expect(job.services).toBeUndefined();
    expect(job['timeout-minutes']).toBeLessThanOrEqual(60);
    expect(job.steps.map((e) => e.run).filter(Boolean)).toEqual(['DOSSIER_PREUVES="$RUNNER_TEMP/preuves-docker" bash scripts/preuves-docker.sh']);
    const artefact = job.steps.find((e) => e.uses?.startsWith('actions/upload-artifact'));
    expect(artefact.if).toBe('always()');
    expect(artefact.with).toEqual({ name: 'preuves-docker', path: '${{ runner.temp }}/preuves-docker' });
  });

  it('job « readme-tests-docker » : procédure du README exécutée à la lettre sur une copie neuve', () => {
    const job = ci.jobs['readme-tests-docker'];
    expect(job.services).toBeUndefined();
    expect(job.steps.map((e) => e.run).filter(Boolean)).toEqual(['bash scripts/verifier-readme-tests-docker.sh']);
  });
});

describe('scripts/verifier-readme-tests-docker.sh (procédure du README à la lettre, copie neuve)', () => {
  const enGit = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: racine, encoding: 'utf8' }).stdout.trim() === 'true';
  function lancer(args, env = {}) {
    const sim = simuler({ docker: dockerTests });
    const tmp = dossierTemporaire();
    const r = executer('scripts/verifier-readme-tests-docker.sh', args, { bin: sim.bin, cwd: dossierTemporaire(), env: { TMPDIR: tmp, ...env } });
    return { r, appels: sim.appels(), tmp };
  }
  const F = 'docker compose -p lmej-test -f docker-compose.test.yml';

  it.skipIf(!enGit)('exécute les commandes du README dans la copie, sans toucher au dépôt, puis supprime la copie', () => {
    const envAvant = existsSync(join(racine, '.env'));
    const { r, appels, tmp } = lancer([]);
    expect(r.status, r.stderr + r.stdout).toBe(0);
    expect(r.stdout).not.toContain('$ cp .env.example .env');
    expect(r.stdout).toContain('$ ./scripts/tests-conteneurs.sh');
    expect(r.stdout).toMatch(/^OK : procédure du README suivie sur une copie neuve \(1 commandes\)/m);
    expect(etapesDocker(appels.slice(0, ETAPES_TOUT.length))).toEqual(ETAPES_TOUT);
    expect(appels.at(-1)).toBe(`${F} down -v --remove-orphans`);
    expect(existsSync(join(racine, '.env'))).toBe(envAvant);
    expect(readdirSync(tmp).filter((n) => n.startsWith('tmp.'))).toEqual([]); // copie (mktemp -d) supprimée
  });

  it.skipIf(!enGit)('un test en échec : commande du README nommée, code 1, conteneurs supprimés', () => {
    const { r, appels } = lancer([], { RUN_CODE: '1', GITHUB_ACTIONS: 'true' });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/ÉCHEC : « \.\/scripts\/tests-conteneurs\.sh » a échoué \(code 1\)/);
    expect(r.stdout).toContain('::error title=Procédure README::');
    expect(appels.at(-1)).toBe(`${F} down -v --remove-orphans`);
  });

  it('README sans la section : échec explicite, aucune commande Docker', () => {
    const depot = dossierTemporaire();
    execFileSync('git', ['init', '-q', depot]);
    writeFileSync(join(depot, 'README.md'), '# Projet\n\n## Autre\n\n```bash\nrm -rf /\n```\n');
    const { r, appels } = lancer([depot]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('aucune commande trouvée dans la section « ## Lancer les tests en conteneurs »');
    expect(appels).toEqual([]);
  });

  it('dossier hors Git : refusé', () => {
    const { r } = lancer([dossierTemporaire()]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("n'est pas un dépôt Git");
  });
});

describe('scripts/gitleaks.sh (fichiers + historique Git complet, même script en local et en CI)', () => {
  /** Dépôt Git temporaire d'un commit ; `superficiel` → clone --depth 1 de ce dépôt. */
  function depot({ superficiel = false } = {}) {
    const d = dossierTemporaire();
    execFileSync('bash', ['-c', 'git init -q && git -c user.name=t -c user.email=t@t commit -q --allow-empty -m a && git -c user.name=t -c user.email=t@t commit -q --allow-empty -m b'], { cwd: d });
    if (!superficiel) return d;
    const c = join(dossierTemporaire(), 'clone');
    execFileSync('git', ['clone', '-q', '--depth', '1', `file://${d}`, c]);
    return c;
  }
  const gitleaks = 'case "$*" in *--no-git*) exit ${CODE_FICHIERS:-0} ;; *) exit ${CODE_HISTORIQUE:-0} ;; esac';
  function lancer(dossier, commandes, env = {}) {
    const sim = simuler(commandes);
    const r = executer('scripts/gitleaks.sh', [dossier], { bin: sim.bin, cwd: dossier, env: { XDG_CACHE_HOME: dossierTemporaire(), ...env } });
    return { r, appels: sim.appels().map((a) => a.replace(dossier, '<dépôt>').replace(racine, '<racine>')) };
  }

  it('configuration du projet (.gitleaks.toml) toujours passée ; absente → échec, aucune analyse', () => {
    const copie = dossierTemporaire();
    mkdirSync(join(copie, 'scripts'));
    writeFileSync(join(copie, 'scripts/gitleaks.sh'), lire('scripts/gitleaks.sh'));
    const sim = simuler({ gitleaks });
    const d = depot();
    const r = spawnSync('bash', [join(copie, 'scripts/gitleaks.sh'), d], { cwd: d, env: { PATH: `${sim.bin}:${process.env.PATH}`, HOME: process.env.HOME }, encoding: 'utf8' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`configuration gitleaks absente : ${copie}/.gitleaks.toml`);
    expect(sim.appels()).toEqual([]);
  });

  it('fichiers puis historique complet (sans --no-git) : code 0', () => {
    const { r, appels } = lancer(depot(), { gitleaks });
    expect(r.status, r.stderr).toBe(0);
    expect(appels).toEqual([
      'gitleaks detect --no-git --source <dépôt> --config <racine>/.gitleaks.toml --redact --no-banner',
      'gitleaks detect --source <dépôt> --config <racine>/.gitleaks.toml --redact --no-banner',
    ]);
    expect(r.stdout).toContain('historique Git complet (2 commits)');
  });

  it('secret dans l’historique : code 1, message nommé (annotation en CI)', () => {
    const { r } = lancer(depot(), { gitleaks }, { CODE_HISTORIQUE: '1', GITHUB_ACTIONS: 'true' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("ÉCHEC : secret trouvé dans l'historique Git");
    expect(r.stdout).toContain('::error title=gitleaks::');
  });

  it('secret dans les fichiers : code 1, historique non analysé', () => {
    const { r, appels } = lancer(depot(), { gitleaks }, { CODE_FICHIERS: '1' });
    expect(r.status).toBe(1);
    expect(appels).toHaveLength(1);
  });

  it('clone superficiel (historique tronqué) ou hors Git : code 4 après l’analyse des fichiers', () => {
    const superficiel = lancer(depot({ superficiel: true }), { gitleaks });
    expect(superficiel.r.status).toBe(4);
    expect(superficiel.r.stderr).toContain('clone superficiel');
    expect(superficiel.appels).toHaveLength(1);
    const horsGit = lancer(dossierTemporaire(), { gitleaks });
    expect(horsGit.r.status).toBe(4);
  });

  it('gitleaks absent du PATH : version figée téléchargée en cache, puis réutilisée', () => {
    // PATH réduit : ni gitleaks réel ni autre, seulement les outils simulés + système.
    const curl = `while [ $# -gt 0 ]; do [ "$1" = -o ] && { shift; sortie="$1"; }; shift; done
t=$(mktemp -d); printf '#!/usr/bin/env bash\\necho "gitleaks $*" >> "${'$'}{JOURNAL_GL}"\\n' > "$t/gitleaks"; tar -czf "$sortie" -C "$t" gitleaks`;
    const d = depot();
    const sim = simuler({ curl });
    const cache = dossierTemporaire();
    const journal = join(cache, 'gl.log');
    const env = { PATH: `${sim.bin}:/usr/bin:/bin`, HOME: process.env.HOME, XDG_CACHE_HOME: cache, JOURNAL_GL: journal };
    for (let i = 0; i < 2; i++) {
      const r = spawnSync('bash', [join(racine, 'scripts/gitleaks.sh'), d], { cwd: d, env, encoding: 'utf8' });
      expect(r.status, r.stderr).toBe(0);
    }
    expect(sim.appels().filter((a) => a.startsWith('curl'))).toHaveLength(1);
    expect(sim.appels()[0]).toMatch(/releases\/download\/v8\.30\.1\/gitleaks_8\.30\.1_linux_/);
    expect(existsSync(join(cache, 'maths-en-jouant/gitleaks-8.30.1/gitleaks'))).toBe(true);
    expect(readFileSync(journal, 'utf8').trim().split('\n')).toHaveLength(4);
  });

  it('téléchargement impossible : code 3 (indisponible), aucune analyse', () => {
    const d = depot();
    const sim = simuler({ curl: 'exit 22' });
    const r = spawnSync('bash', [join(racine, 'scripts/gitleaks.sh'), d], {
      cwd: d, env: { PATH: `${sim.bin}:/usr/bin:/bin`, HOME: process.env.HOME, XDG_CACHE_HOME: dossierTemporaire() }, encoding: 'utf8',
    });
    expect(r.status).toBe(3);
    expect(r.stderr).toContain('gitleaks 8.30.1 indisponible');
  });

  it('CI (job « secrets », historique complet) et devpilot-verify.sh lancent ce même script', () => {
    const job = parse(lire('.github/workflows/ci.yml')).jobs.secrets;
    expect(job.steps[0].with).toEqual({ 'fetch-depth': 0 });
    expect(job.steps.map((e) => e.run).filter(Boolean)).toEqual(['bash scripts/gitleaks.sh']);
    const verif = lire('devpilot-verify.sh');
    expect(verif).toContain('./scripts/gitleaks.sh || code_gitleaks=$?');
    expect(verif).toMatch(/GITLEAKS_OBLIGATOIRE/);
  });
});

describe('scripts/constater-ci-main.sh (CI de main constatée au vert sur GitHub Actions)', () => {
  const SHA = 'a'.repeat(40);
  // API GitHub simulée par curl : réponses par adresse ; l'entrée standard (configuration curl, jeton) est gardée.
  const curl = [
    'url="${@: -1}"; cat > "$(dirname "$0")/entree-curl.txt"',
    '[ -n "${CURL_ECHEC:-}" ] && exit 22',
    'case "$url" in',
    '  */check-runs/*/annotations\\?*) [ -n "${ANNOTATIONS_JSON:-}" ] || exit 22; printf \'%s\' "$ANNOTATIONS_JSON" ;;',
    '  */branches/*) printf \'{"commit":{"sha":"%s"}}\' "$SHA_SOMMET" ;;',
    '  */jobs\\?*) printf \'%s\' "$JOBS_JSON" ;;',
    '  */runs\\?*) printf \'%s\' "$RUNS_JSON" ;;',
    '  *) exit 22 ;;',
    'esac',
  ].join('\n');
  const run = (attributs = {}) => ({ id: 42, run_number: 7, run_attempt: 1, head_sha: SHA, status: 'completed', conclusion: 'success', html_url: 'https://github.com/o/d/actions/runs/42', ...attributs });
  const job = (name, conclusion = 'success', status = 'completed') => ({ name, status, conclusion });
  const VERTS = [job('tests'), job('secrets'), job('e2e (chromium)', 'failure')];

  function constater({ runs = [run()], jobs = VERTS, env = {}, args = ['o/d'] } = {}) {
    const sim = simuler({ curl });
    const r = executer('scripts/constater-ci-main.sh', args, {
      bin: sim.bin,
      cwd: dossierTemporaire(),
      env: { SHA_SOMMET: SHA, RUNS_JSON: JSON.stringify({ workflow_runs: runs }), JOBS_JSON: JSON.stringify({ jobs }), ...env },
    });
    const entree = existsSync(join(sim.bin, 'entree-curl.txt')) ? readFileSync(join(sim.bin, 'entree-curl.txt'), 'utf8') : '';
    return { r, appels: sim.appels(), entree };
  }

  it('tests et secrets au vert sur le sommet de main : code 0 (les autres jobs ne comptent pas)', () => {
    const { r, appels } = constater();
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain('  tests : success\n  secrets : success\n');
    expect(r.stdout).toContain('OK : CI verte constatée sur main (aaaaaaa, run n°7) : tests secrets au vert. https://github.com/o/d/actions/runs/42');
    const urls = appels.map((a) => a.split(' ').at(-1));
    expect(urls).toEqual([
      'https://api.github.com/repos/o/d/branches/main',
      `https://api.github.com/repos/o/d/actions/workflows/ci.yml/runs?branch=main&head_sha=${SHA}&event=push&per_page=20`,
      'https://api.github.com/repos/o/d/actions/runs/42/jobs?filter=latest&per_page=100',
    ]);
  });

  it('job requis rouge : code 1, annotation d’erreur en CI, constat écrit (fichier et résumé du run)', () => {
    const dossier = dossierTemporaire();
    const fichier = join(dossier, 'constat.md');
    const resume = join(dossier, 'resume.md');
    const { r } = constater({
      jobs: [job('tests'), job('secrets', 'failure')],
      env: { GITHUB_ACTIONS: 'true', FICHIER_CONSTAT: fichier, GITHUB_STEP_SUMMARY: resume },
    });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('ÉCHEC : CI rouge sur main (aaaaaaa, run n°7) : tests : success ; secrets : failure.');
    expect(r.stdout).toContain('::error title=CI de main::ÉCHEC : CI rouge');
    const constat = readFileSync(fichier, 'utf8');
    expect(constat).toContain('| Job | État |\n| --- | --- |\n| tests | success |\n| secrets | failure |');
    expect(constat).toContain(`Commit \`${SHA}\`, run n°7`);
    expect(readFileSync(resume, 'utf8')).toBe(constat);
  });

  it('job requis en échec : ses annotations d’échec relues comme causes (message générique du runner écarté)', () => {
    const dossier = dossierTemporaire();
    const fichier = join(dossier, 'constat.md');
    const annotations = [
      { annotation_level: 'warning', title: '', message: 'Node.js 20 is deprecated.' },
      { annotation_level: 'failure', title: '', message: 'Process completed with exit code 1.' },
      { annotation_level: 'failure', title: 'Test en échec', message: 'test/a.test.js > cas' },
      { annotation_level: 'failure', title: 'compose-devpilot', message: 'Le service mongo n’est pas en bonne santé.\nligne 1\nligne 2' },
    ];
    const { r, appels } = constater({
      jobs: [{ ...job('tests', 'failure'), id: 99 }, job('secrets')],
      env: { ANNOTATIONS_JSON: JSON.stringify(annotations), FICHIER_CONSTAT: fichier },
    });
    expect(r.status).toBe(1);
    expect(appels.at(-1).split(' ').at(-1)).toBe('https://api.github.com/repos/o/d/check-runs/99/annotations?per_page=50');
    expect(r.stdout).toContain([
      '  tests : failure',
      '  secrets : success',
      '    cause — tests : Test en échec : test/a.test.js > cas',
      '    cause — tests : compose-devpilot : Le service mongo n’est pas en bonne santé. / ligne 1 / ligne 2',
    ].join('\n'));
    expect(r.stdout).not.toMatch(/Process completed|Node\.js 20/);
    expect(readFileSync(fichier, 'utf8')).toContain('Causes relevées (annotations des jobs en échec) :\n\n- tests : Test en échec : test/a.test.js > cas\n');
    // annotations illisibles : constat inchangé, sans cause
    const sans = constater({ jobs: [{ ...job('tests', 'failure'), id: 99 }, job('secrets')] });
    expect(sans.r.status).toBe(1);
    expect(sans.r.stdout).not.toContain('cause —');
  });

  it('job requis absent ou annulé : code 1', () => {
    expect(constater({ jobs: [job('secrets')] }).r.status).toBe(1);
    expect(constater({ jobs: [job('tests', 'cancelled'), job('secrets')] }).r.stderr).toContain('tests : cancelled');
  });

  it('run en cours : code 2 (pas encore constatable), un rouge l’emporte', () => {
    const enCours = constater({ runs: [run({ status: 'in_progress', conclusion: null })], jobs: [job('tests', null, 'in_progress'), job('secrets')] });
    expect(enCours.r.status).toBe(2);
    expect(enCours.r.stderr).toContain('Pas encore constatable : run n°7 en cours');
    expect(constater({ jobs: [job('tests', null, 'queued'), job('secrets', 'failure')] }).r.status).toBe(1);
  });

  it('aucun run de CI pour ce commit (non poussé) : code 2 ; runs d’autres commits ignorés', () => {
    const { r } = constater({ runs: [run({ head_sha: 'b'.repeat(40) })] });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('aucun run de CI pour o/d@main (aaaaaaa)');
  });

  it('dernière tentative du run retenue', () => {
    const { r } = constater({ runs: [run({ id: 41, run_attempt: 1 }), run({ id: 42, run_attempt: 2 })] });
    expect(r.status).toBe(0);
  });

  it('SHA_ATTENDU (commit du run CI, workflow_run) : branche non relue ; JOBS_REQUIS modifiable', () => {
    const { r, appels } = constater({ env: { SHA_ATTENDU: SHA, JOBS_REQUIS: 'tests' }, jobs: [job('tests')] });
    expect(r.status).toBe(0);
    expect(appels.some((a) => a.includes('/branches/'))).toBe(false);
    expect(r.stdout).not.toContain('secrets');
  });

  it('API injoignable ou commit illisible : code 3', () => {
    expect(constater({ env: { CURL_ECHEC: '1' } }).r.status).toBe(3);
    expect(constater({ env: { SHA_ATTENDU: 'pas-un-commit' } }).r.status).toBe(3);
    expect(constater({ args: ['pas un dépôt'] }).r.status).toBe(3);
  });

  it('jeton transmis à curl par l’entrée standard, jamais en argument ni affiché', () => {
    const jeton = 'jeton-de-lecture-fictif';
    const { r, appels, entree } = constater({ env: { GH_TOKEN: jeton } });
    expect(r.status).toBe(0);
    expect(entree).toBe(`header = "Authorization: Bearer ${jeton}"\n`);
    expect(appels.join('\n')).not.toContain(jeton);
    expect(r.stdout + r.stderr).not.toContain(jeton);
    expect(constater().entree).toBe('\n'); // sans jeton : lecture anonyme (dépôt public)
  });

  it('dépôt déduit du remote origin par défaut', () => {
    const d = dossierTemporaire();
    execFileSync('bash', ['-c', 'git init -q && git remote add origin https://github.com/o/d.git'], { cwd: d });
    const sim = simuler({ curl });
    const r = executer('scripts/constater-ci-main.sh', [], {
      bin: sim.bin, cwd: d,
      env: { SHA_SOMMET: SHA, RUNS_JSON: JSON.stringify({ workflow_runs: [run()] }), JOBS_JSON: JSON.stringify({ jobs: VERTS }) },
    });
    expect(r.status, r.stderr).toBe(0);
    expect(sim.appels()[0]).toMatch(/repos\/o\/d\/branches\/main$/);
  });

  it('workflow « Constat CI main » : après chaque run de CI sur main, lecture seule, ce script', () => {
    const wf = parse(lire('.github/workflows/constat-ci.yml'));
    expect(wf.on.workflow_run).toEqual({ workflows: ['CI'], types: ['completed'], branches: ['main'] });
    expect(parse(lire('.github/workflows/ci.yml')).name).toBe('CI');
    expect(wf.permissions).toEqual({ actions: 'read', contents: 'read' });
    const job = wf.jobs['constat-ci-main'];
    expect(job['timeout-minutes']).toBeLessThanOrEqual(10);
    const etape = job.steps.find((e) => e.run);
    expect(etape.run).toBe('bash scripts/constater-ci-main.sh "$GITHUB_REPOSITORY" main');
    expect(etape.env).toEqual({ GH_TOKEN: '${{ github.token }}', SHA_ATTENDU: '${{ github.event.workflow_run.head_sha }}' });
    // Les jobs requis par défaut existent bien dans ci.yml, sous ces noms.
    const jobsCi = parse(lire('.github/workflows/ci.yml')).jobs;
    const requis = /JOBS_REQUIS:-([^}]*)\}/.exec(lire('scripts/constater-ci-main.sh'))[1].split(' ');
    expect(requis).toEqual(['tests', 'secrets']);
    for (const nom of requis) expect(jobsCi[nom]?.name ?? nom).toBe(nom);
    expect(jobsCi.tests.steps.at(-1).run).toBe('./scripts/tests-conteneurs.sh');
    expect(jobsCi.secrets.steps.at(-1).run).toBe('bash scripts/gitleaks.sh');
  });

  it('devpilot-verify.sh : constat informatif, CONSTAT_CI_OBLIGATOIRE=1 → échec', () => {
    const verif = lire('devpilot-verify.sh');
    expect(verif).toContain('./scripts/constater-ci-main.sh || code_constat=$?');
    expect(verif).toMatch(/CONSTAT_CI_OBLIGATOIRE:-0\}" = 1/);
  });
});
