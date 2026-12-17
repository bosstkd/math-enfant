#!/usr/bin/env node
// Répétition du redéploiement SANS Docker (machine dont le démon Docker est injoignable) :
// 1. contexte de build = fichiers du dépôt (suivis + nouveaux non ignorés) moins ceux exclus par .dockerignore ;
// 2. chaque Dockerfile (api : server/Dockerfile, web : client/Dockerfile) est rejoué étape par étape dans des
//    dossiers temporaires : ARG/ENV, WORKDIR, COPY (contexte ou --from=<étape>), RUN (commandes npm seulement,
//    exécutées pour de vrai : npm ci --omit=dev, npm run build avec BASE_HREF) ;
// 3. api : la commande CMD de l'image est lancée (sans base) et son contrôle de santé (src/verifierSante.js)
//    doit passer ; web : index.html sous le préfixe, chaque ressource référencée présente, modèle nginx
//    substitué comme le fait l'image (variables API_* seulement) ; tests (tests/Dockerfile, service « tests » de
//    docker-compose.test.yml = job CI « tests ») : la CMD (toute la suite Vitest) est lancée dans la disposition
//    de l'image, SANS .git (exclu par .dockerignore), comme en CI : un test qui suppose un dépôt Git y échoue ici.
//    Ses paquets système (apt-get) ne sont pas rejoués : leurs commandes (git) doivent exister sur la machine ; ni les
//    dépendances système des navigateurs (playwright install-deps), préparées ici par scripts/preparer-navigateur.sh.
// Ne remplace pas la construction réelle (images de base, nginx, MongoDB) : jobs CI compose-devpilot / DevPilot.
// Usage : node scripts/repeter-deploiement.mjs [--images api,web,tests] [--base-href /test/les-maths-en-jouant/]
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

export const IMAGES = { api: 'server/Dockerfile', web: 'client/Dockerfile', tests: 'tests/Dockerfile' };

// Paquets système (apt-get install) dont la commande doit exister sur la machine pour rejouer l'image sans Docker.
export const COMMANDES_PAQUETS = { git: 'git' };

/**
 * Nature d'un RUN : « npm » (parties npm ou cd, exécutées), « systeme » (apt-get / nettoyage du cache apt, non
 * rejoué ; renvoie les paquets installés), sinon null (non rejouable).
 */
export function natureRun(args) {
  const parties = args.split('&&').map((p) => p.trim());
  if (parties.some((p) => /[;|&$`<>(){}\n]/.test(p.replace('/var/lib/apt/lists/*', '')))) return null; // aucun autre opérateur shell
  // Dépendances système d'un navigateur Playwright (apt-get lancé par Playwright) : non rejouées, comme apt-get ; les
  // bibliothèques viennent ici de scripts/preparer-navigateur.sh (LD_LIBRARY_PATH transmis au conteneur rejoué).
  const sansCd = parties.filter((p) => !/^cd\s+\S+$/.test(p));
  if (sansCd.length && sansCd.every((p) => /^npm exec -- playwright install-deps\s/.test(p))) return { nature: 'systeme', paquets: [] };
  if (parties.every((p) => /^npm\s/.test(p) || /^cd\s+\S+$/.test(p)) && parties.some((p) => /^npm\s/.test(p))) return { nature: 'npm' };
  if (parties.every((p) => /^apt-get\s/.test(p) || p === 'rm -rf /var/lib/apt/lists/*')) {
    const paquets = parties.filter((p) => /^apt-get\s+install\s/.test(p))
      .flatMap((p) => p.split(/\s+/).slice(2).filter((m) => !m.startsWith('-')));
    return { nature: 'systeme', paquets };
  }
  return null;
}
export const BASE_HREF_DEFAUT = '/test/les-maths-en-jouant/';

/** Règles de .dockerignore (ordre conservé, « ! » = réinclusion ; la dernière règle qui correspond l'emporte). */
export function reglesDockerignore(texte) {
  return texte.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
    .map((l) => ({ negation: l.startsWith('!'), motif: l.replace(/^!/, '').replace(/^\/+|\/+$/g, '') }));
}

function correspond(chemin, motif) {
  const morceaux = chemin.split('/');
  if (motif.startsWith('**/')) {
    const fin = motif.slice(3);
    if (fin.includes('*')) {
      const re = new RegExp(`^${fin.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')}$`);
      return morceaux.some((m) => re.test(m));
    }
    return morceaux.includes(fin);
  }
  const re = new RegExp(`^${motif.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')}(/|$)`);
  return re.test(chemin);
}

/** Vrai si le chemin (relatif à la racine) est exclu du contexte de build. */
export function exclu(chemin, regles) {
  let resultat = false;
  for (const { negation, motif } of regles) if (correspond(chemin, motif)) resultat = !negation;
  return resultat;
}

/** Étapes d'un Dockerfile : [{ nom, base, instructions: [{ type, args }] }] (lignes « \ » jointes). */
export function lireEtapes(texte) {
  const lignes = texte.replace(/\\\n\s*/g, ' ').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const etapes = [];
  for (const ligne of lignes) {
    const [, type, args] = /^(\S+)\s*(.*)$/.exec(ligne);
    if (type.toUpperCase() === 'FROM') {
      const [, base, nom] = /^(\S+)(?:\s+AS\s+(\S+))?$/i.exec(args);
      etapes.push({ nom: nom ?? String(etapes.length), base, instructions: [] });
    } else {
      etapes.at(-1).instructions.push({ type: type.toUpperCase(), args });
    }
  }
  return etapes;
}

/** Substitution ${VAR} limitée aux variables dont le nom passe le filtre (comme envsubst de l'image nginx). */
export function substituerModele(modele, env, filtre = /.*/) {
  return modele.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (tout, nom) => (nom in env && filtre.test(nom) ? env[nom] : tout));
}

/** Ressources (src/href) d'index.html attendues sous le préfixe ; renvoie celles qui manquent. */
export function ressourcesManquantes(html, baseHref, dossier) {
  const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]).filter((r) => r.startsWith(`${baseHref}assets/`));
  if (refs.length === 0) return [`aucune ressource ${baseHref}assets/ dans index.html`];
  return refs.filter((r) => !existsSync(join(dossier, r.slice(baseHref.length))));
}

const developper = (valeur, variables) => valeur.replace(/\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?/g, (tout, nom) => variables[nom] ?? tout);

/** Contexte de build : fichiers du dépôt non exclus par .dockerignore, copiés dans `destination`. */
export function preparerContexte(racine, destination) {
  const regles = reglesDockerignore(readFileSync(join(racine, '.dockerignore'), 'utf8'));
  const fichiers = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: racine, encoding: 'utf8' })
    .split('\0').filter((f) => f && existsSync(join(racine, f)) && !exclu(f, regles));
  for (const f of fichiers) {
    mkdirSync(dirname(join(destination, f)), { recursive: true });
    cpSync(join(racine, f), join(destination, f));
  }
  return fichiers.length;
}

/**
 * Rejoue un Dockerfile : chaque étape a son dossier (racine de son système de fichiers).
 * Renvoie { racineFinale, workdir, variables, cmd } de la dernière étape.
 */
export function rejouerDockerfile(texte, { contexte, travail, argumentsBuild = {}, journal = console.log, env = process.env }) {
  const etapes = lireEtapes(texte);
  const racines = {};
  let resultat;
  const etats = {};
  for (const etape of etapes) {
    // FROM <étape précédente> : son système de fichiers, ses variables et son dossier de travail sont repris (le
    // dossier est partagé : l'étape parente ne peut plus servir de source à un COPY --from).
    const parent = etats[etape.base];
    if (parent) parent.absorbee = true;
    const racineEtape = parent?.racine ?? join(travail, `etape-${etape.nom}`);
    mkdirSync(racineEtape, { recursive: true });
    racines[etape.nom] = racineEtape;
    const variables = { ...parent?.variables };
    let workdir = parent?.workdir ?? '/';
    let cmd = parent?.cmd ?? null;
    const dans = (chemin) => join(racineEtape, posix.isAbsolute(chemin) ? chemin : posix.join(workdir, chemin));
    for (const { type, args } of etape.instructions) {
      if (type === 'ARG') {
        const [, nom, defaut] = /^([A-Za-z_][A-Za-z0-9_]*)(?:=(.*))?$/.exec(args);
        variables[nom] = argumentsBuild[nom] ?? defaut ?? '';
      } else if (type === 'ENV') {
        for (const [, nom, valeur] of args.matchAll(/([A-Za-z_][A-Za-z0-9_]*)=(\S*)/g)) variables[nom] = developper(valeur, variables);
      } else if (type === 'WORKDIR') {
        workdir = posix.isAbsolute(args) ? args : posix.join(workdir, args);
        mkdirSync(dans('.'), { recursive: true });
      } else if (type === 'COPY') {
        const mots = args.split(/\s+/);
        const depuis = mots[0].startsWith('--from=') ? mots.shift().slice(7) : null;
        if (mots.some((m) => m.startsWith('--'))) throw new Error(`COPY non rejouable : ${args}`);
        const cible = mots.pop();
        const origine = depuis === null ? contexte : racines[depuis];
        if (!origine) throw new Error(`COPY --from=${depuis} : étape inconnue`);
        if (depuis !== null && etats[depuis]?.absorbee) throw new Error(`COPY --from=${depuis} : étape reprise par un FROM, non rejouable`);
        const versDossier = mots.length > 1 || /(^\.|\/)$/.test(cible);
        for (const source of mots) {
          const chemin = join(origine, source);
          if (!existsSync(chemin)) throw new Error(`COPY : « ${source} » absent ${depuis === null ? 'du contexte de build (.dockerignore ?)' : `de l'étape ${depuis}`}`);
          const destination = statSync(chemin).isDirectory() || !versDossier ? dans(cible) : join(dans(cible), basename(source));
          mkdirSync(dirname(destination), { recursive: true });
          cpSync(chemin, destination, { recursive: true });
        }
      } else if (type === 'RUN') {
        const run = natureRun(args);
        if (!run) throw new Error(`RUN non rejouable sans Docker (seules les commandes npm le sont) : ${args}`);
        if (run.nature === 'systeme') {
          const verifies = run.paquets.filter((p) => COMMANDES_PAQUETS[p]);
          for (const p of verifies) {
            if (spawnSync('sh', ['-c', `command -v ${COMMANDES_PAQUETS[p]}`], { env }).status !== 0) {
              throw new Error(`paquet système ${p} non rejouable sans Docker : commande « ${COMMANDES_PAQUETS[p]} » absente de cette machine`);
            }
          }
          journal(`  [${etape.nom}] RUN système non rejoué (paquets système : ${run.paquets.join(' ') || 'aucun'} ; présents ici : ${verifies.join(' ') || 'aucun à vérifier'})`);
          continue;
        }
        journal(`  [${etape.nom}] RUN ${args}`);
        const r = spawnSync('sh', ['-c', args], { cwd: dans('.'), env: { ...env, ...variables }, stdio: 'inherit' });
        if (r.status !== 0) throw new Error(`RUN ${args} : code ${r.status}`);
      } else if (type === 'CMD') {
        cmd = JSON.parse(args);
      } else if (!['EXPOSE', 'USER', 'LABEL', 'ENTRYPOINT'].includes(type)) {
        throw new Error(`instruction non rejouable : ${type}`);
      }
    }
    etats[etape.nom] = { racine: racineEtape, variables, workdir, cmd };
    resultat = { racineFinale: racineEtape, workdir, variables, cmd };
  }
  return resultat;
}

function portLibre() {
  return new Promise((resoudre, rejeter) => {
    const s = createServer().once('error', rejeter).listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resoudre(port));
    });
  });
}

const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });

/** Lance la commande de l'image api (sans base) et attend que son contrôle de santé passe. */
export async function verifierImageApi({ racineFinale, workdir, variables, cmd }, { delaiMs = 30000, journal = console.log } = {}) {
  if (!cmd || cmd[0] !== 'node') throw new Error(`image api : CMD inattendue ${JSON.stringify(cmd)}`);
  const port = await portLibre();
  const cwd = join(racineFinale, workdir);
  const { PATH, HOME } = process.env; // environnement minimal, comme dans le conteneur
  // SESSION_SECRET aléatoire, comme celui que Compose génère (volume secrets-mongo) : l'API refuse de démarrer sans.
  const env = { PATH, HOME, ...variables, PORT: String(port), MONGO_AUTH_OBLIGATOIRE: '0', SESSION_SECRET: randomBytes(32).toString('hex') };
  const api = spawn(process.execPath, cmd.slice(1), { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let sortie = '';
  api.stdout.on('data', (d) => { sortie += d; });
  api.stderr.on('data', (d) => { sortie += d; });
  try {
    const fin = Date.now() + delaiMs;
    while (Date.now() < fin) {
      if (api.exitCode !== null) throw new Error(`image api : arrêt immédiat (code ${api.exitCode})\n${sortie}`);
      const sante = spawnSync(process.execPath, ['src/verifierSante.js'], { cwd, env });
      if (sante.status === 0) {
        const reponse = await (await fetch(`http://127.0.0.1:${port}/api/sante`)).json();
        if (reponse.statut !== 'ok') throw new Error(`image api : /api/sante inattendu ${JSON.stringify(reponse)}`);
        journal(`  api : « ${cmd.join(' ')} » démarrée, contrôle de santé OK (port ${port}, sans base)`);
        return;
      }
      await pause(300);
    }
    throw new Error(`image api : contrôle de santé toujours en échec après ${delaiMs / 1000} s\n${sortie}`);
  } finally {
    api.kill();
  }
}

// Variables de la machine transmises au conteneur de tests rejoué : préparation de MongoDB (scripts/preparer-mongodb.sh,
// mongod temporaire de compatibilité sur un processeur sans AVX) ; rien d'autre (ni MONGODB_URI_TEST ni *_OBLIGATOIRE).
// Bibliothèques des navigateurs préparées par scripts/preparer-navigateur.sh (WebKit : EGL/Mesa, contrôle d'hôte) et
// moteurs retenus (E2E_NAVIGATEURS) : la suite application (hors connexion dans les trois moteurs) en dépend.
export const VARIABLES_TESTS_TRANSMISES = [
  'PATH', 'HOME', 'LD_LIBRARY_PATH', 'MONGOMS_VERSION', 'MONGOMS_DISTRO', 'MONGOMS_DOWNLOAD_DIR',
  'E2E_NAVIGATEURS', 'PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS', '__EGL_VENDOR_LIBRARY_DIRS', 'LIBGL_DRIVERS_PATH',
];

/** Image tests : lance sa CMD (suite Vitest) dans la disposition de l'image, hors dépôt Git ; code ≠ 0 → échec. */
export function verifierImageTests({ racineFinale, workdir, variables, cmd }, { journal = console.log, env = process.env } = {}) {
  if (!cmd || cmd[0] !== 'bash') throw new Error(`image tests : CMD inattendue ${JSON.stringify(cmd)}`);
  const cwd = join(racineFinale, workdir);
  if (spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd }).status === 0) {
    throw new Error('image tests : disposition rejouée dans un dépôt Git (.git doit en être absent, comme dans l\'image)');
  }
  const transmises = Object.fromEntries(VARIABLES_TESTS_TRANSMISES.filter((n) => env[n] !== undefined).map((n) => [n, env[n]]));
  journal(`  tests : « ${cmd.join(' ')} » dans ${workdir}, sans .git (comme le conteneur « tests » de la CI)`);
  const r = spawnSync(cmd[0], cmd.slice(1), { cwd, env: { ...transmises, ...variables }, stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`image tests : suite Vitest en échec dans la disposition de l'image (code ${r.status})`);
  journal('  tests : suite Vitest au vert dans la disposition de l\'image');
}

/** Vérifie le contenu final de l'image web (fichiers servis + configuration nginx générée au démarrage). */
export function verifierImageWeb({ racineFinale, variables }, { baseHref, journal = console.log }) {
  const html = join(racineFinale, 'usr/share/nginx/html');
  if (!existsSync(join(html, 'index.html'))) throw new Error('image web : /usr/share/nginx/html/index.html absent');
  const manquantes = ressourcesManquantes(readFileSync(join(html, 'index.html'), 'utf8'), baseHref, html);
  if (manquantes.length) throw new Error(`image web : ressources manquantes : ${manquantes.join(', ')}`);
  const modele = join(racineFinale, 'etc/nginx/templates/default.conf.template');
  if (!existsSync(modele)) throw new Error('image web : modèle nginx absent de /etc/nginx/templates');
  const filtre = new RegExp(variables.NGINX_ENVSUBST_FILTER ?? '.*');
  const conf = substituerModele(readFileSync(modele, 'utf8'), variables, filtre);
  if (/\$\{API_/.test(conf)) throw new Error('image web : variable API_* non substituée dans la configuration nginx');
  if (!conf.includes(`set $relais_api http://${variables.API_HOTE}:${variables.API_PORT};`) || !conf.includes('proxy_pass $relais_api;')) {
    throw new Error('image web : relais /api/ absent');
  }
  if (!conf.includes(`resolver ${variables.API_RESOLVEUR} valid=`)) throw new Error('image web : résolveur DNS du relais /api/ absent');
  if (!conf.includes('$host')) throw new Error('image web : variables nginx altérées par la substitution');
  journal(`  web : index.html et ressources sous ${baseHref}, relais /api/ → ${variables.API_HOTE}:${variables.API_PORT}`);
}

export async function repeterDeploiement({ racine, images = Object.keys(IMAGES), baseHref = BASE_HREF_DEFAUT, journal = console.log, env = process.env }) {
  const travail = mkdtempSync(join(tmpdir(), 'repetition-deploiement-'));
  try {
    const contexte = join(travail, 'contexte');
    journal(`Contexte de build : ${preparerContexte(racine, contexte)} fichiers (après .dockerignore)`);
    for (const image of images) {
      if (!IMAGES[image]) throw new Error(`image inconnue : ${image} (connues : ${Object.keys(IMAGES).join(', ')})`);
      journal(`Image ${image} (${IMAGES[image]}) :`);
      const finale = rejouerDockerfile(readFileSync(join(contexte, IMAGES[image]), 'utf8'), {
        contexte, travail: join(travail, image), argumentsBuild: { BASE_HREF: baseHref }, journal, env,
      });
      if (image === 'api') await verifierImageApi(finale, { journal });
      else if (image === 'tests') verifierImageTests(finale, { journal, env });
      else verifierImageWeb(finale, { baseHref, journal });
    }
  } finally {
    rmSync(travail, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const option = (nom) => { const i = process.argv.indexOf(nom); return i > 0 ? process.argv[i + 1] : undefined; };
  const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
  try {
    await repeterDeploiement({
      racine,
      images: (option('--images') ?? Object.keys(IMAGES).join(',')).split(','),
      baseHref: option('--base-href') ?? BASE_HREF_DEFAUT,
    });
    console.log('Répétition du déploiement sans Docker : OK');
  } catch (erreur) {
    console.error(`ÉCHEC de la répétition du déploiement : ${erreur.message}`);
    process.exit(1);
  }
}
