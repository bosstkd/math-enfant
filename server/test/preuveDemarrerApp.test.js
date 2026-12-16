// Story #233 : preuve réelle de ./demarrer-app.sh et des commandes de la section « Lancer l'application » du README
// (scripts/preuve-demarrer-app.sh, job CI « demarrer-app »). Exécutée ici dans un dépôt Git factice (vrai script de
// preuve, vrai README.md, vrai docker-compose.yml) avec docker, curl, sudo, systemctl et ./demarrer-app.sh simulés ;
// le port occupé l'est réellement (écouteur lancé par le script). Les blocs du README sont ceux du vrai README.
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { afterEach, describe, expect, it } from 'vitest';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const lire = (f) => readFileSync(join(racine, f), 'utf8');
const SCRIPT = 'scripts/preuve-demarrer-app.sh';
const PROJET = 'maths-en-jouant-app';
const VOLUME = `${PROJET}_donnees-mongo`;
const LIBELLE =
  'mongo-1  | {"s":"E","c":"STORAGE","msg":"WiredTiger error","attr":{"message":"unsupported WiredTiger file version: this build only supports versions up to 10, and the file is version 11"}}';
const MOTIFS = lire('demarrer-app.sh').match(/^MOTIFS_INCOMPATIBLE=.*$/m)[0];

const temporaires = [];
const dossier = () => {
  const d = mkdtempSync(join(tmpdir(), 'maths-pda-'));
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

/** Ports 8080 et 8081 libres sur la machine de test (sinon les cas de relevé sont sautés). */
const portsLibres = spawnSync('bash', ['-c', 'for p in 8080 8081; do (exec 3<>/dev/tcp/127.0.0.1/$p) 2>/dev/null && exit 1; done; exit 0']).status === 0;

/** ./demarrer-app.sh simulé : lit APP_PORT de .env, port réellement occupé → 5, volume de la version 8 → 62. */
const DEMARRER_SIMULE = `#!/usr/bin/env bash
${MOTIFS}
port=\${APP_PORT:-$(sed -n 's/^APP_PORT=//p' .env 2>/dev/null | tail -n 1)}; port=\${port:-8080}
if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
  echo "ÉCHEC : le port $port est déjà occupé sur ce poste : l'application ne peut pas y être publiée." >&2
  echo "Aucun conteneur créé (docker compose ps -a : vide)."; exit 5
fi
if [ -e "$SIM/docker-active" ] && grep -q 'systemd=true' "$FICHIER_WSL_CONF" 2>/dev/null; then
  echo "systemd=true dans $FICHIER_WSL_CONF et service docker activé : Docker redémarrera avec WSL."
else echo "\${LIGNE_WSL:-Hors WSL : contrôle du redémarrage de Docker avec WSL sans objet.}"; fi
if [ -e "$SIM/v8" ]; then
  touch "$SIM/v8-vu"; printf 'id-mongo\\n' > "$SIM/conteneurs"
  echo "ÉCHEC : MongoDB 4.4.29 refuse d'ouvrir le volume de données" >&2; echo "  docker volume rm ${VOLUME}" >&2; exit 62
fi
grep -qx ${VOLUME} "$SIM/volumes" || echo ${VOLUME} >> "$SIM/volumes"
printf 'id-mongo\\nid-api\\nid-web\\n' > "$SIM/conteneurs"
echo "Application prête : http://localhost:$port/ (port $port)"
`;

/** Dépôt factice : vrai script de preuve, README, Compose, sonde (image de la version 8), faux demarrer-app.sh. */
function depot() {
  const d = dossier();
  for (const f of [SCRIPT, 'scripts/etat-docker.sh', 'scripts/preuve-sonde-volume.sh', 'README.md', 'docker-compose.yml', '.gitattributes', '.env.example']) {
    ecrire(join(d, f), lire(f), f.endsWith('.sh'));
  }
  ecrire(join(d, 'demarrer-app.sh'), DEMARRER_SIMULE, true);
  ecrire(join(d, '.gitignore'), 'journaux/\n.env\n');
  git(d, 'init', '-q', '-b', 'main');
  git(d, 'config', 'user.email', 'test@example.invalid');
  git(d, 'config', 'user.name', 'Test');
  git(d, 'add', '-A');
  git(d, 'commit', '-q', '-m', 'Base');
  return d;
}

/** docker, curl, sudo, systemctl simulés ; état dans SIM (volumes, conteneurs, v8, docker-active). */
function outils() {
  const bin = dossier();
  const sim = dossier();
  writeFileSync(join(sim, 'volumes'), '');
  ecrire(
    join(bin, 'docker'),
    `#!/usr/bin/env bash
echo "docker $*" >> "$SIM/docker.log"
case "$*" in
  info) [ "\${DOCKER_KO:-0}" = 0 ] || { echo "Cannot connect" >&2; exit 1; } ;;
  "info --format "*) echo "\${OS_DOCKER:-Ubuntu 24.04.3 LTS}" ;;
  "compose version") echo "Docker Compose version v2.40.3" ;;
  version) printf 'Client:\\n Version: 29.1.0\\n' ;;
  "ps -a -q --filter "*) cat "$SIM/conteneurs" 2>/dev/null; true ;;
  "volume inspect "*) grep -qxF "$3" "$SIM/volumes" ;;
  "volume rm "*) grep -vxF "\${@: -1}" "$SIM/volumes" > "$SIM/v.n"; mv "$SIM/v.n" "$SIM/volumes"; rm -f "$SIM/v8" ;;
  "volume create "*) echo "\${@: -1}" >> "$SIM/volumes"; echo "\${@: -1}" ;;
  "run -d "*) touch "$SIM/v8"; echo id-ecriture ;;
  "logs "*) echo "{\\"msg\\":\\"Waiting for connections\\"}" ;;
  "inspect --format {{.State.Running}} "*) echo true ;;
  "inspect --format "*) echo "/${PROJET}-\${@: -1}-1 \${SANTE:-healthy} running \${DEMARRE:-2000-01-01T00:00:00Z}" ;;
  "stop "*|"rm -f "*) ;;
  compose\\ *\\ down) rm -f "$SIM/conteneurs" ;;
  compose\\ *"logs --no-color mongo") echo "mongo-1  | Waiting for connections"; [ -e "$SIM/v8-vu" ] && echo "\${LIBELLE_SIM:-}" ;;
  compose\\ *"port web 8080") echo "0.0.0.0:8080" ;;
  *) echo "inattendu : $*" >&2; exit 9 ;;
esac
`,
    true,
  );
  ecrire(
    join(bin, 'curl'),
    `#!/usr/bin/env bash
echo "curl \${@: -1}" >> "$SIM/curl.log"
if [ -s "$SIM/conteneurs" ] && [ "$(wc -l < "$SIM/conteneurs")" -ge 3 ] && [ -z "\${CURL_KO:-}" ]; then printf 200; else printf 000; fi
`,
    true,
  );
  ecrire(join(bin, 'sudo'), '#!/usr/bin/env bash\nexec "$@"\n', true);
  ecrire(join(bin, 'systemctl'), '#!/usr/bin/env bash\n[ "$*" = "enable --now docker" ] && { echo "$*" >> "$SIM/systemctl.log"; touch "$SIM/docker-active"; }\nexit 0\n', true);
  return { bin, sim };
}

const NOYAU_WSL = 'Linux version 6.6.87.2-microsoft-standard-WSL2 (root@machine) #1 SMP\n';
const NOYAU_LINUX = 'Linux version 6.8.0-1017-azure (buildd@lcy02) #20-Ubuntu SMP\n';

function preparer({ noyau = NOYAU_LINUX, wslConf = null } = {}) {
  const d = depot();
  const o = outils();
  const fx = dossier();
  ecrire(join(fx, 'version'), noyau);
  ecrire(join(fx, 'cpuinfo'), 'processor : 0\nflags : fpu sse2 avx avx2\n');
  ecrire(join(fx, 'stat'), 'cpu 1 2 3\nbtime 1000\n');
  if (wslConf !== null) ecrire(join(fx, 'wsl.conf'), wslConf);
  return { d, ...o, fx, preuve: join(d, 'docs/preuves/demarrer-app') };
}

function lancer(ctx, phase, env = {}) {
  const r = spawnSync('bash', [join(ctx.d, SCRIPT), phase], {
    cwd: ctx.d,
    encoding: 'utf8',
    timeout: 120_000,
    env: {
      PATH: `${ctx.bin}:${process.env.PATH}`,
      HOME: ctx.d,
      SIM: ctx.sim,
      DELAI_SANTE: '2',
      DELAI_ECRITURE: '5',
      DOSSIER_CLONE: join(ctx.fx, 'clone'),
      FICHIER_VERSION_NOYAU: join(ctx.fx, 'version'),
      FICHIER_CPUINFO: join(ctx.fx, 'cpuinfo'),
      FICHIER_STAT: join(ctx.fx, 'stat'),
      FICHIER_WSL_CONF: join(ctx.fx, 'wsl.conf'),
      LIBELLE_SIM: LIBELLE,
      ...env,
    },
  });
  const preuve = existsSync(join(ctx.preuve, 'README.md')) ? readFileSync(join(ctx.preuve, 'README.md'), 'utf8') : '';
  return { r, sortie: r.stdout + r.stderr, preuve, docker: () => readFileSync(join(ctx.sim, 'docker.log'), 'utf8') };
}

// Scripts bash simulés : plusieurs secondes sur une machine chargée (délai de 5 s par défaut dépassé).
describe(`${SCRIPT} : relevé réel, rejoué ici avec Docker simulé`, { timeout: 60_000 }, () => {
  it.skipIf(!portsLibres)('hors WSL (runner de la CI) : les 5 blocs du README exécutés à la lettre, CONFORME', () => {
    const ctx = preparer();
    const { r, sortie, preuve } = lancer(ctx, 'releve');
    expect(r.status, sortie).toBe(0);
    expect(preuve).toMatch(/^Statut : CONFORME$/m);
    expect(preuve).toMatch(/^Commit testé : [0-9a-f]{40}$/m);
    expect(preuve).toContain('sortie brute de « docker info --format {{.OperatingSystem}} » : « Ubuntu 24.04.3 LTS »');
    expect(preuve).toContain(`Libellé exact du journal de mongo sur un volume de la version 8 : « ${LIBELLE.replace(/^mongo-1  \| /, '')} »`);
    const criteres = readFileSync(join(ctx.preuve, 'criteres.txt'), 'utf8');
    expect(criteres).not.toMatch(/NON CONFORME/);
    for (const motif of [/Port 8080 occupé : code 5/, /Bloc 1 : code 0/, /Port publié vu depuis WSL \(« 0\.0\.0\.0:8080 »\)/, /Bloc 2 : code 0.*8081/, /Arrêt du README/, /Volume de la version 8 : code 62/, /Bloc 3 : code 0/, /Bloc 4 : systemd=true ajouté/, /Bloc 5 .*: code 0\|OK/, /wsl --shutdown .*SANS OBJET/]) {
      expect(criteres).toMatch(motif);
    }
    // Blocs exécutés tels quels : commande citée en tête de chaque sortie, identique au README.
    const blocs = [...lire('README.md').split("## Lancer l'application")[1].split('\n## ')[0].matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1].trim());
    expect(readFileSync(join(ctx.preuve, '1-releve/bloc2.txt'), 'utf8')).toContain(`$ ${blocs[1]}\n`);
    expect(readFileSync(join(ctx.preuve, '1-releve/bloc3.txt'), 'utf8')).toContain(`$ ${blocs[2]}\n`);
    expect(readFileSync(join(ctx.preuve, '1-releve/bloc5.txt'), 'utf8')).toContain(`$ ${blocs[4]}\n`);
    // Bloc 4 : seule adaptation, le chemin de /etc/wsl.conf.
    expect(readFileSync(join(ctx.fx, 'wsl.conf'), 'utf8')).toBe('[boot]\nsystemd=true\n');
    expect(readFileSync(join(ctx.sim, 'systemctl.log'), 'utf8')).toContain('enable --now docker');
    // .env créé dans le CLONE neuf (jamais dans le dépôt de l'utilisateur), $HOME masqué.
    expect(readFileSync(join(ctx.fx, 'clone/.env'), 'utf8')).toMatch(/APP_PORT=8081\n$/);
    expect(existsSync(join(ctx.d, '.env'))).toBe(false);
    for (const f of readdirSync(join(ctx.preuve, '1-releve'))) expect(readFileSync(join(ctx.preuve, '1-releve', f), 'utf8')).not.toContain(ctx.d);
    expect(readFileSync(join(ctx.preuve, '1-releve/journal-mongo-version8.txt'), 'utf8')).toContain(LIBELLE);
  });

  it.skipIf(!portsLibres)('libellé du journal de mongo non reconnu par demarrer-app.sh : NON CONFORME, code 1', () => {
    const ctx = preparer();
    const { r, preuve, sortie } = lancer(ctx, 'releve', { LIBELLE_SIM: 'mongo-1  | message inconnu' });
    expect(r.status).toBe(1);
    expect(preuve).toMatch(/^Statut : NON CONFORME$/m);
    expect(preuve).toMatch(/Libellé réel du journal de mongo reconnu par demarrer-app.sh \| NON CONFORME/);
    expect(sortie).not.toContain('::'); // hors CI : aucune annotation
  });

  // Story #235 : en CI, la cause d'un job rouge se lit dans les annotations (sans jeton), plus seulement dans l'artefact.
  it.skipIf(!portsLibres)('CI : statut et critère non conforme publiés en annotations', () => {
    const ctx = preparer();
    const { r, sortie } = lancer(ctx, 'releve', { LIBELLE_SIM: 'mongo-1  | message à 100%', GITHUB_ACTIONS: 'true' });
    expect(r.status).toBe(1);
    expect(sortie).toMatch(/^::error title=demarrer-app::releve — Libellé réel du journal de mongo reconnu par demarrer-app.sh : NON CONFORME \(aucun motif/m);
    expect(sortie).toMatch(/^::notice title=demarrer-app::Statut : NON CONFORME \(commit [0-9a-f]{40}, Docker : Ubuntu 24.04.3 LTS\)$/m);
    expect(sortie.match(/^::error /gm)).toHaveLength(1);
  });

  it('CI : Docker inutilisable ou prérequis manquant publiés en annotations', () => {
    const ctx = preparer();
    const ko = lancer(ctx, 'releve', { DOCKER_KO: '1', GITHUB_ACTIONS: 'true' });
    expect(ko.r.status).toBe(3);
    expect(ko.sortie).toMatch(/^::error title=demarrer-app::Docker inutilisable \(/m);
    writeFileSync(join(ctx.sim, 'volumes'), 'maths-en-jouant-app_donnees-mongo\n');
    const prerequis = lancer(ctx, 'releve', { GITHUB_ACTIONS: 'true' });
    expect(prerequis.r.status).toBe(4);
    expect(prerequis.sortie).toMatch(/^::error title=demarrer-app::PRÉREQUIS : volume maths-en-jouant-app_donnees-mongo présent/m);
  });

  it.skipIf(!portsLibres)('Docker Desktop sous WSL : EN COURS après le relevé, puis CONFORME après wsl --shutdown', () => {
    const ctx = preparer({ noyau: NOYAU_WSL });
    const env = { OS_DOCKER: 'Docker Desktop', LIGNE_WSL: 'Docker Desktop détecté : Docker redémarrera avec Windows et WSL.' };
    const releve = lancer(ctx, 'releve', env);
    expect(releve.r.status, releve.sortie).toBe(0);
    expect(releve.preuve).toMatch(/^Statut : EN COURS$/m);
    expect(releve.preuve).toContain('Bloc 4 (systemd dans /etc/wsl.conf) | SANS OBJET (Docker Desktop)');
    expect(releve.sortie).toContain('wsl --shutdown');
    expect(existsSync(join(ctx.fx, 'wsl.conf'))).toBe(false);

    // WSL non redémarré, services non relancés : NON CONFORME.
    const tot = lancer(ctx, 'apres-wsl', env);
    expect(tot.r.status).toBe(1);
    expect(tot.preuve).toMatch(/WSL redémarré après le relevé .*NON CONFORME/);

    const apres = Math.floor(Date.now() / 1000) + 100;
    writeFileSync(join(ctx.fx, 'stat'), `cpu 1\nbtime ${apres}\n`);
    const demarre = new Date((apres + 10) * 1000).toISOString();
    writeFileSync(join(ctx.sim, 'docker.log'), '');
    const ok = lancer(ctx, 'apres-wsl', { ...env, DEMARRE: demarre });
    expect(ok.r.status, ok.sortie).toBe(0);
    expect(ok.preuve).toMatch(/^Statut : CONFORME$/m);
    expect(ok.preuve).toMatch(/mongo, api et web repartis seuls .* \| OK/);
    expect(ok.preuve).toMatch(/Bloc 1 \(Docker Desktop\) : code 0 et « Docker Desktop détecté » \| OK/);
    // Constat sans rien relancer : le script lui-même n'appelle jamais docker compose (up, start, restart…).
    expect(ok.docker()).toMatch(/docker inspect --format/);
    expect(ok.docker()).not.toMatch(/docker compose -p|docker start|docker restart|docker run/);
  });

  it.skipIf(!portsLibres)('Docker installé dans WSL : bloc 4 au relevé, bloc 5 après wsl --shutdown (message systemd du script)', () => {
    const ctx = preparer({ noyau: NOYAU_WSL, wslConf: '[automount]\nenabled = true\n' });
    const env = { LIGNE_WSL: 'AVERTISSEMENT : Docker risque de ne pas redémarrer avec WSL (…).' };
    const releve = lancer(ctx, 'releve', env);
    expect(releve.r.status, releve.sortie).toBe(0);
    expect(releve.preuve).toMatch(/^Statut : EN COURS$/m);
    expect(readFileSync(join(ctx.fx, 'wsl.conf'), 'utf8')).toBe('[automount]\nenabled = true\n[boot]\nsystemd=true\n');
    expect(existsSync(join(ctx.sim, 'systemctl.log'))).toBe(false);
    const apres = Math.floor(Date.now() / 1000) + 100;
    writeFileSync(join(ctx.fx, 'stat'), `btime ${apres}\n`);
    const ok = lancer(ctx, 'apres-wsl', { ...env, DEMARRE: new Date((apres + 10) * 1000).toISOString() });
    expect(ok.r.status, ok.sortie).toBe(0);
    expect(ok.preuve).toMatch(/^Statut : CONFORME$/m);
    expect(ok.preuve).toMatch(/Bloc 5 : code 0 et « systemd=true dans .* : Docker redémarrera avec WSL\. » \| OK/);
  });

  it('section [boot] sans systemd=true : bloc 4 non exécuté, NON CONFORME (ajout à la main, comme le dit le README)', () => {
    if (!portsLibres) return;
    const ctx = preparer({ noyau: NOYAU_WSL, wslConf: '[boot]\ncommand = echo\n' });
    const { r, preuve } = lancer(ctx, 'releve');
    expect(r.status).toBe(1);
    expect(preuve).toMatch(/Bloc 4 \(systemd dans \/etc\/wsl.conf\) \| NON CONFORME \(section \[boot\] sans systemd=true/);
    expect(readFileSync(join(ctx.fx, 'wsl.conf'), 'utf8')).toBe('[boot]\ncommand = echo\n');
  });

  it('Docker inutilisable : code 3, rien d’écrit', () => {
    const ctx = preparer();
    const { r, sortie } = lancer(ctx, 'releve', { DOCKER_KO: '1' });
    expect(r.status).toBe(3);
    expect(sortie).toMatch(/Docker inutilisable .* rien n'est écrit/);
    expect(existsSync(ctx.preuve)).toBe(false);
  });

  it('données de l’application déjà présentes : code 4, rien lancé ni effacé', () => {
    const ctx = preparer();
    writeFileSync(join(ctx.sim, 'volumes'), `${VOLUME}\n`);
    writeFileSync(join(ctx.sim, 'conteneurs'), 'id-mongo\n');
    const { r, sortie, docker } = lancer(ctx, 'releve');
    expect(r.status).toBe(4);
    expect(sortie).toContain(`PRÉREQUIS : volume ${VOLUME} présent`);
    expect(sortie).toMatch(/PRÉREQUIS : conteneurs du projet maths-en-jouant-app présents/);
    expect(sortie).toContain("Rien n'a été lancé ni effacé.");
    expect(docker()).not.toMatch(/volume rm|run -d|rm -f|docker compose -p/);
    expect(readFileSync(join(ctx.sim, 'volumes'), 'utf8')).toBe(`${VOLUME}\n`);
    expect(existsSync(ctx.preuve)).toBe(false);
  });

  it('dépôt modifié ou clone déjà présent : code 4', () => {
    const ctx = preparer();
    writeFileSync(join(ctx.d, 'README.md'), 'modifié\n', { flag: 'a' });
    mkdirSync(join(ctx.fx, 'clone'));
    const { r, sortie } = lancer(ctx, 'releve');
    expect(r.status).toBe(4);
    expect(sortie).toMatch(/PRÉREQUIS : modifications locales/);
    expect(sortie).toMatch(/PRÉREQUIS : dossier .*clone déjà présent/);
  });

  it('apres-wsl sans relevé : code 2 ; phase inconnue : code 2', () => {
    const ctx = preparer();
    expect(lancer(ctx, 'apres-wsl').r.status).toBe(2);
    expect(lancer(ctx, 'autre').r.status).toBe(2);
  });
});

describe('preuve versionnée, CI et vérification', () => {
  const PREUVE = 'docs/preuves/demarrer-app/README.md';

  it('« EN ATTENTE » tant que le poste n’a rien relevé, identique à « rediger » ; jamais de sortie inventée', () => {
    const texte = lire(PREUVE);
    expect(texte).toMatch(/^Statut : EN ATTENTE$/m);
    expect(texte).toContain('Commit testé : aucun (aucun relevé)');
    expect(texte).toContain('./scripts/preuve-demarrer-app.sh releve');
    expect(texte).toContain('./scripts/preuve-demarrer-app.sh apres-wsl');
    expect(texte).not.toMatch(/## Critères/);
    const ctx = preparer();
    const { r, preuve } = lancer(ctx, 'rediger');
    expect(r.status).toBe(0);
    expect(preuve).toBe(texte);
  });

  it('job CI « demarrer-app » : vrai Docker, relevé dans RUNNER_TEMP, preuve en artefact ; shellcheck en CI et dans devpilot-verify.sh', () => {
    const ci = lire('.github/workflows/ci.yml');
    const job = parse(ci).jobs['demarrer-app'];
    expect(job.timeout_minutes ?? job['timeout-minutes']).toBeLessThanOrEqual(60);
    const etapes = job.steps.map((e) => e.run ?? '').join('\n');
    expect(etapes).toContain(`bash ${SCRIPT} releve`);
    expect(etapes).toContain('DOSSIER_PREUVE="$RUNNER_TEMP/preuve-demarrer-app"');
    const artefact = job.steps.find((e) => e.with?.name === 'preuve-demarrer-app');
    expect(artefact.if).toBe('always()');
    expect(ci).toMatch(new RegExp(`run: shellcheck .*${SCRIPT}`));
    expect(lire('devpilot-verify.sh')).toMatch(new RegExp(`scripts_shellcheck=\\(.*${SCRIPT}`));
  });

  it('registre de la dette : les deux dettes de la story #233 renvoient à cette preuve et au job CI', () => {
    const dette = lire('docs/05-dette-technique.md');
    expect(dette).toContain('## Démarrage avec contrôles préalables non constaté sur le poste WSL2');
    expect(dette).toContain('## Commandes du README « Lancer l\'application » non constatées avec le vrai Docker');
    for (const titre of ['Démarrage avec contrôles préalables non constaté sur le poste WSL2', 'Commandes du README « Lancer l\'application » non constatées avec le vrai Docker']) {
      const section = dette.split(`## ${titre}`)[1].split('\n## ')[0];
      expect(section).toContain('docs/preuves/demarrer-app/README.md');
      expect(section).toContain('`demarrer-app`');
    }
  });
});
