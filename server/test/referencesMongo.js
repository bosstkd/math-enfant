// Une seule version MongoDB dans tout le dépôt : 4.4.29 (FROM de mongo/Dockerfile). Détecteur des références
// interdites (test : referencesMongo.test.js) : image mongo d'un autre tag, shell moderne, Stable API, version
// MongoDB autre que 4.4.29 (en prose, « 4 » et « 4.4 » désignent la même version : préfixes admis), opérateurs et
// fonctionnalités réservés à MongoDB 5.0 et plus (OPERATEURS_MONGO_5, collections time series… : story #216).
// Ce fichier et son test (qui citent les motifs interdits) sont les seuls exclus de la recherche.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const VERSION_MONGO = '4.4.29';
export const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const FICHIERS_EXCLUS = ['server/test/referencesMongo.js', 'server/test/referencesMongo.test.js'];
const DOSSIERS_IGNORES = new Set(['.git', 'node_modules', 'dist', 'build', 'coverage', 'test-results', 'playwright-report', 'blob-report', '.vite']);

// Opérateurs et étapes apparus avec MongoDB 5.0 ou plus : absents de 4.4, ils ne lèveraient une erreur qu'à
// l'exécution contre la vraie base (story #216). Recherchés comme « $nom » suivi d'une frontière de mot.
export const OPERATEURS_MONGO_5 = [
  // 5.0
  'setWindowFields', 'dateAdd', 'dateDiff', 'dateSubtract', 'dateTrunc', 'getField', 'setField', 'unsetField',
  'sampleRate', 'covariancePop', 'covarianceSamp', 'derivative', 'integral', 'expMovingAvg', 'rank', 'denseRank',
  'documentNumber', 'shift',
  // 5.1 à 5.3
  'tsIncrement', 'tsSecond', 'densify', 'documents', 'fill', 'locf', 'linearFill', 'top', 'topN', 'bottom', 'bottomN',
  'firstN', 'lastN', 'maxN', 'minN', 'sortArray',
  // 6.0 et plus
  'bitAnd', 'bitOr', 'bitXor', 'bitNot', 'median', 'percentile', 'changeStreamSplitLargeEvent', 'shardedDataDistribution',
  'listSampledQueries', 'queryStats', 'vectorSearch', 'toHashedIndexKey', 'toUUID', 'encStrStartsWith', 'encStrEndsWith',
  'encStrContains', 'encStrNormalizedEq', 'listClusterCatalog',
];
const MOTIF_OPERATEURS_5 = new RegExp(`\\$(?:${OPERATEURS_MONGO_5.join('|')})(?![\\w])`, 'g');

const prefixeAdmis = (v) => VERSION_MONGO === v || VERSION_MONGO.startsWith(`${v}.`);

/** Références interdites d'une ligne : [{ motif, extrait }]. */
export function referencesInterdites(ligne) {
  const trouvees = [];
  // Image « mongo:<tag> » (pas l'hôte d'une URI « //mongo:27017 » ni « @mongo:27017 », ni un port seul).
  for (const m of ligne.matchAll(/(?<![\w/@.-])mongo:([\w][\w.-]*)/gi)) {
    const tag = m[1].replace(/\.+$/, ''); // point final de phrase
    if (/^\d{4,5}$/.test(tag)) continue;
    if (tag !== VERSION_MONGO) trouvees.push({ motif: `image mongo:${tag} (seule mongo:${VERSION_MONGO} est admise)`, extrait: `mongo:${tag}` });
  }
  for (const m of ligne.matchAll(/mongosh/gi)) trouvees.push({ motif: 'shell mongosh (client « mongo » de MongoDB 4.4 seulement)', extrait: m[0] });
  for (const m of ligne.matchAll(/serverApi|stable[\s_-]?api/gi)) trouvees.push({ motif: 'Stable API (absente de MongoDB 4.4)', extrait: m[0] });
  for (const m of ligne.matchAll(MOTIF_OPERATEURS_5)) trouvees.push({ motif: `opérateur ${m[0]} (MongoDB 5.0 ou plus)`, extrait: m[0] });
  // Collections time series, index cluster, pré/post-images de flux de modifications (5.0 / 5.3 / 6.0), variable $$USER_ROLES (7.0).
  for (const m of ligne.matchAll(/\btime[\s_-]?series\b|\bclusteredIndex\b|\bchangeStreamPreAndPostImages\b|\$\$USER_ROLES\b/gi)) {
    trouvees.push({ motif: 'fonctionnalité de MongoDB 5.0 ou plus', extrait: m[0] });
  }
  for (const m of ligne.matchAll(/MONGOMS_VERSION(?:=|:\s*)["']?(\d[\w.-]*)/g)) {
    if (m[1] !== VERSION_MONGO) trouvees.push({ motif: `MONGOMS_VERSION ${m[1]} (seule ${VERSION_MONGO} est admise)`, extrait: m[0] });
  }
  // Version en prose ou dans un nom d'archive : « MongoDB 8 », « mongod 5.0 », « mongodb-linux-x86_64-ubuntu2004-4.4.29 ».
  for (const m of ligne.matchAll(/\bmongo(?:db|d)?(?:-linux-\w+-\w+-| v?)(\d+(?:\.\d+){0,2})(?![\d])/gi)) {
    if (/^\d{4,5}$/.test(m[1])) continue; // port (« MongoDB 27017 »)
    if (!prefixeAdmis(m[1])) trouvees.push({ motif: `version MongoDB ${m[1]} (seule ${VERSION_MONGO} est admise)`, extrait: m[0] });
  }
  return trouvees;
}

function parcourir(dossier, fichiers) {
  for (const nom of readdirSync(dossier)) {
    if (DOSSIERS_IGNORES.has(nom) || nom === '.env' || (nom.startsWith('.env.') && nom !== '.env.example')) continue;
    const chemin = join(dossier, nom);
    const etat = statSync(chemin, { throwIfNoEntry: false });
    if (etat?.isDirectory()) parcourir(chemin, fichiers);
    else if (etat?.isFile()) fichiers.push(relative(racine, chemin).split('\\').join('/'));
  }
  return fichiers;
}

/** Fichiers du dépôt : suivis et non ignorés par Git ; hors dépôt Git (image des tests), parcours du dossier. */
export function fichiersDuDepot(dossier = racine) {
  if (existsSync(join(dossier, '.git'))) {
    return execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: dossier, encoding: 'utf8' })
      .split('\0')
      .filter((f) => f && existsSync(join(dossier, f)));
  }
  return parcourir(dossier, []);
}

/** « fichier:ligne : motif — extrait » pour chaque référence interdite du dépôt. */
export function rechercherDansDepot(fichiers = fichiersDuDepot(), lire = (f) => readFileSync(join(racine, f))) {
  const resultats = [];
  for (const fichier of fichiers) {
    if (FICHIERS_EXCLUS.includes(fichier)) continue;
    const contenu = lire(fichier);
    if (contenu.includes(0)) continue; // binaire
    contenu
      .toString('utf8')
      .split('\n')
      .forEach((ligne, i) => {
        for (const r of referencesInterdites(ligne)) resultats.push(`${fichier}:${i + 1} : ${r.motif} — « ${r.extrait} »`);
      });
  }
  return resultats;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(rechercherDansDepot().join('\n'));
