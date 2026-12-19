// Modèle de progression : un document par profil anonyme et par opération.
// Collection `progressions` : { profilId, operation, niveau (1–3), derniereSerie?, creeLe, misAJourLe },
// index unique { profilId, operation }. Le niveau ne descend jamais et n'est relevé que par une série
// réussie (≥ 4/5) jouée au niveau atteint : règle revérifiée ici (`niveauRetenu`), jamais crue sur parole.
// Seuil et niveaux : source unique partagée avec le client (partage/niveaux.js).
// `derniereSerie` = { niveau (de la série), bonnes (0–5, réussis du 1er coup), le (Date) } : dernière série jouée.
// `totaux` = { bonnes, exercices } : cumul de toutes les séries ($inc), pour le taux de bonnes réponses (mode parent).
// `dernierNumero` = plus grand numéro de série reçu (`serie.numero`, croissant par profil côté client) : une série
// renvoyée (numéro ≤ dernierNumero) n'est jamais recomptée, sans limite de nombre (un seul entier gardé).
// `idsSeries` = ancien anti-doublon par `id` (clients antérieurs, sans `numero`) : 100 derniers identifiants.
import { COLLECTION_ALBUMS, IDS_ATTRIBUTIONS_GARDES, albumDepuis } from './album.js';
import { COLLECTION_REGLAGES, reglagesDepuis } from './reglages.js';
import { depotComptesMemoire, depotComptesMongo } from './compte.js';
import { COLLECTION_PROGRESSIONS, depotProfilsMemoire, depotProfilsMongo } from './enfants.js';
import { depotMigrationMongo, migrerDonneesSansProfil } from './migration.js';
import { depotRattachementMemoire, depotRattachementMongo, rattacherAncienProfil } from './rattachement.js';
import { CALCUL_MONGO, NIVEAU_MAX, NIVEAU_MIN, SEUIL_MONTEE, TAILLE_SERIE, niveauxReussis, regleNiveau } from '../../partage/niveaux.js';
import { IDS_NOTIONS, IDS_OPERATIONS } from '../../partage/referentiel.js';

// Listes communes au client (source unique : partage/referentiel.js).
// Notions suivies dans la progression : les quatre opérations + le jeu « Dizaines et unités » (`dizaines`).
// Les réglages parent ne portent que sur OPERATIONS.
export const OPERATIONS = IDS_OPERATIONS;
export const NOTIONS = IDS_NOTIONS;
export { NIVEAU_MAX, NIVEAU_MIN, SEUIL_MONTEE, TAILLE_SERIE };
export const COLLECTION = COLLECTION_PROGRESSIONS;
export const COLLECTION_LIMITES = 'limites'; // compteurs des limites de requêtes (limiteur.js)
const COMPTEURS_MEMOIRE_MAX = 10_000; // dépôt mémoire : compteurs expirés purgés au-delà
export const IDS_SERIES_GARDES = 100;
export const CUMUL_MAX = 500000; // calculs regroupés au plus dans un envoi compacté (`serie.cumul`)
export const AVANCE_HORLOGE_MS = 5 * 60 * 1000; // tolérance d'horloge du navigateur pour `serie.le`

const FORMAT_PROFIL = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export const profilValide = (id) => typeof id === 'string' && FORMAT_PROFIL.test(id);
export const operationValide = (op) => OPERATIONS.includes(op);
export const notionValide = (n) => NOTIONS.includes(n);
export const niveauValide = (n) => Number.isInteger(n) && n >= NIVEAU_MIN && n <= NIVEAU_MAX;
export const bonnesValide = (n) => Number.isInteger(n) && n >= 0 && n <= TAILLE_SERIE;
// Identifiant de série facultatif (UUID v4, créé par le navigateur) pour ignorer les renvois.
export const idSerieValide = (id) => id === undefined || profilValide(id);
// Numéro de série facultatif : entier ≥ 1, croissant par profil (anti-doublon exact et sans borne).
export const numeroSerieValide = (n) => n === undefined || (Number.isSafeInteger(n) && n >= 1);
// Date où la série a été jouée (horloge du navigateur), facultative : chaîne ISO lisible.
export const dateSerieValide = (le) =>
  le === undefined || (typeof le === 'string' && le.length <= 40 && Number.isFinite(Date.parse(le)));
// Séries plus anciennes regroupées dans cet envoi (file d'envois compactée) : cumul exact à ajouter aux totaux.
export const cumulValide = (c) =>
  c === undefined ||
  (c !== null &&
    typeof c === 'object' &&
    Number.isInteger(c.bonnes) &&
    Number.isInteger(c.exercices) &&
    c.bonnes >= 0 &&
    c.bonnes <= c.exercices &&
    c.exercices % TAILLE_SERIE === 0 &&
    c.exercices <= CUMUL_MAX);
// Niveaux des séries réussies regroupées dans cet envoi (file compactée) : au plus un par niveau.
export const niveauxReussisValide = (l) =>
  l === undefined || (Array.isArray(l) && l.length <= NIVEAU_MAX - NIVEAU_MIN + 1 && l.every(niveauValide));
// Bilan d'une série envoyé par le client : { niveau, bonnes, id?, numero?, le?, cumul?, niveauxReussis? }.
export const serieValide = (s) =>
  s !== null &&
  typeof s === 'object' &&
  !Array.isArray(s) &&
  niveauValide(s.niveau) &&
  bonnesValide(s.bonnes) &&
  idSerieValide(s.id) &&
  numeroSerieValide(s.numero) &&
  dateSerieValide(s.le) &&
  cumulValide(s.cumul) &&
  niveauxReussisValide(s.niveauxReussis);

// Date retenue pour la série : celle où elle a été jouée (envoyée par le navigateur, même en retard),
// jamais dans le futur (horloge en avance → date de réception) ; absente → date de réception.
export function dateSerie(le, maintenant = new Date()) {
  const jouee = le === undefined ? NaN : Date.parse(le);
  if (!Number.isFinite(jouee) || jouee > maintenant.getTime() + AVANCE_HORLOGE_MS) return maintenant;
  return new Date(Math.min(jouee, maintenant.getTime()));
}

// Ajouts aux totaux pour une série (et les séries regroupées avec elle).
const ajoutsTotaux = (serie) => ({
  bonnes: serie.bonnes + (serie.cumul?.bonnes ?? 0),
  exercices: TAILLE_SERIE + (serie.cumul?.exercices ?? 0),
});

// Niveau conservé après un envoi : la règle de passage (partage/niveaux.js) est recalculée par le serveur.
// - `stocke` : niveau déjà enregistré ; `demande` : niveau envoyé par le client (plafond) ; `serie` : bilan joué.
// - Seule une série d'au moins 4/5 jouée au niveau enregistré (pas au-dessus) débloque le niveau suivant (3 au plus).
// - Envoi compacté (`serie.niveauxReussis`) : chaque série réussie regroupée est rejouée dans l'ordre croissant,
//   donc deux séries fusionnées (niveau 1 puis 2) justifient chacune leur montée.
// - Sans série, ou série insuffisante : le niveau reste celui enregistré. Jamais de baisse.
export function niveauRetenu(stocke, demande, serie) {
  return regleNiveau(stocke, niveauxReussis(serie), demande);
}

// Même règle (`regleNiveau`, écrite une seule fois dans partage/niveaux.js) traduite en expression MongoDB par
// `CALCUL_MONGO` : le niveau enregistré est lu et réécrit par une seule opération atomique, donc deux envois
// simultanés ne peuvent pas s'écraser (le second voit le niveau écrit par le premier).
export function etapeNiveau(demande, serie) {
  return { $set: { niveau: regleNiveau('$niveau', niveauxReussis(serie), demande, CALCUL_MONGO) } };
}

const DOUBLON = 11000; // code MongoDB « clé en double »

// Niveaux de toutes les opérations (niveau 1 si rien n'est enregistré).
export function niveauxParOperation(documents) {
  const niveaux = Object.fromEntries(NOTIONS.map((op) => [op, NIVEAU_MIN]));
  for (const d of documents) if (notionValide(d.operation) && niveauValide(d.niveau)) niveaux[d.operation] = d.niveau;
  return niveaux;
}

const totalValide = (n) => Number.isInteger(n) && n >= 0;

// Progression complète : niveaux, dernière série et cumul des réponses.
// L'état des notions (acquise / à revoir / à découvrir) n'est pas calculé ici : il se déduit de `series`
// côté client (`etatNotion`, client/src/logique/progression.js), seule source de cette règle.
export function progressionParOperation(documents) {
  const niveaux = niveauxParOperation(documents);
  const series = Object.fromEntries(NOTIONS.map((op) => [op, null]));
  const totaux = Object.fromEntries(NOTIONS.map((op) => [op, { bonnes: 0, exercices: 0 }]));
  for (const d of documents) {
    const t = d.totaux;
    if (notionValide(d.operation) && t && totalValide(t.bonnes) && totalValide(t.exercices) && t.bonnes <= t.exercices) {
      totaux[d.operation] = { bonnes: t.bonnes, exercices: t.exercices };
    }
    const s = d.derniereSerie;
    if (notionValide(d.operation) && s && serieValide({ niveau: s.niveau, bonnes: s.bonnes })) {
      const le = s.le instanceof Date ? s.le.toISOString() : typeof s.le === 'string' ? s.le : null;
      series[d.operation] = { niveau: s.niveau, bonnes: s.bonnes, le };
    }
  }
  return { niveaux, series, totaux };
}

// Dépôt MongoDB.
export function creerDepotMongo(db) {
  const collection = db.collection(COLLECTION);
  const reglages = db.collection(COLLECTION_REGLAGES);
  const albums = db.collection(COLLECTION_ALBUMS);
  const limites = db.collection(COLLECTION_LIMITES);
  return {
    // comptes parents, sessions et tentatives de connexion (compte.js, story #255)
    ...depotComptesMongo(db),
    // profils d'enfants du compte (enfants.js, story #256) : suppression en cascade des données ci-dessous
    ...depotProfilsMongo(db),
    // migration des données d'avant les profils d'enfants (migration.js, story #258)
    ...depotMigrationMongo(db),
    // rattachement manuel des anciens progrès d'un appareil (rattachement.js, story #298)
    ...depotRattachementMongo(db),
    async rattacherAncienProfil(demande) {
      return rattacherAncienProfil(this, demande);
    },
    async migrerDonneesSansProfil() {
      return migrerDonneesSansProfil(this);
    },
    async initialiser() {
      await this.initialiserComptes();
      await this.initialiserProfils();
      await collection.createIndex({ profilId: 1, operation: 1 }, { unique: true });
      await reglages.createIndex({ profilId: 1 }, { unique: true });
      await albums.createIndex({ profilId: 1 }, { unique: true });
      // compteurs de limites de requêtes supprimés par MongoDB une fois leur fenêtre passée
      await limites.createIndex({ expire: 1 }, { expireAfterSeconds: 0 });
    },
    // Limites de requêtes (limiteur.js) : +1 sur le compteur `cle` (une fenêtre), créé avec sa date d'expiration
    // `fin` ; une seule requête atomique, commune à toutes les instances de l'API. Renvoie le nombre compté.
    async compterRequete(cle, fin) {
      const maj = { $inc: { n: 1 }, $setOnInsert: { expire: new Date(fin) } };
      try {
        return (await limites.findOneAndUpdate({ _id: cle }, maj, { upsert: true, returnDocument: 'after' })).n;
      } catch (err) {
        // deux instances créent le même compteur en même temps : l'une est refusée par l'index _id, elle recompte
        if (err?.code !== DOUBLON) throw err;
        return (await limites.findOneAndUpdate({ _id: cle }, { $inc: { n: 1 } }, { returnDocument: 'after' })).n;
      }
    },
    async lireAlbum(profilId) {
      return albumDepuis(await albums.findOne({ profilId }, { projection: { _id: 0, autocollants: 1 } }));
    },
    // Ajoute un exemplaire de l'autocollant, sauf si l'attribution `id` a déjà été reçue ; renvoie l'album.
    async ajouterAutocollant(profilId, autocollant, id) {
      const maintenant = new Date();
      try {
        await albums.updateOne(
          { profilId, idsAttributions: { $ne: id } },
          {
            $inc: { [`autocollants.${autocollant}`]: 1 },
            $push: { idsAttributions: { $each: [id], $slice: -IDS_ATTRIBUTIONS_GARDES } },
            $set: { misAJourLe: maintenant },
            $setOnInsert: { creeLe: maintenant },
          },
          { upsert: true },
        );
      } catch (err) {
        // attribution déjà reçue : l'upsert a tenté une insertion en double, refusée par l'index unique
        if (err?.code !== DOUBLON) throw err;
      }
      return this.lireAlbum(profilId);
    },
    async lireReglages(profilId) {
      return reglagesDepuis(await reglages.findOne({ profilId }, { projection: { _id: 0 } }));
    },
    // Enregistre les réglages du profil (`sons` booléen ; undefined = inchangé) ; renvoie les réglages retenus.
    // Accès déjà vérifié par l'API (profil du compte connecté). Deux premiers enregistrements simultanés : l'un
    // crée le document, l'autre (refusé par l'index unique) recommence et l'incrémente.
    async enregistrerReglages(profilId, operationsActives, sons) {
      const champs = { operationsActives, misAJourLe: new Date() };
      if (typeof sons === 'boolean') champs.sons = sons;
      const maj = { $set: champs, $inc: { version: 1 }, $setOnInsert: { creeLe: champs.misAJourLe } };
      const options = { upsert: true, returnDocument: 'after' };
      try {
        return reglagesDepuis(await reglages.findOneAndUpdate({ profilId }, maj, options));
      } catch (err) {
        if (err?.code !== DOUBLON) throw err;
        return reglagesDepuis(await reglages.findOneAndUpdate({ profilId }, maj, options));
      }
    },
    async lire(profilId) {
      const documents = await collection
        .find({ profilId }, { projection: { _id: 0, operation: 1, niveau: 1, derniereSerie: 1, totaux: 1 } })
        .toArray();
      return progressionParOperation(documents);
    },
    // Enregistre la dernière série si fournie et le niveau justifié (`niveauRetenu`) ; renvoie le niveau conservé.
    // Une série déjà reçue (numéro ≤ dernierNumero, ou même `id` pour les anciens clients) n'est pas recomptée :
    // seul le niveau est pris en compte.
    // Une seule requête atomique (mise à jour par pipeline, MongoDB ≥ 4.2) : le niveau enregistré est lu et
    // réécrit par la base elle-même ; des envois simultanés sont appliqués l'un après l'autre, sans s'écraser.
    async enregistrer(profilId, operation, niveauDemande, serie) {
      const maintenant = new Date();
      const commun = { misAJourLe: { $literal: maintenant }, creeLe: { $ifNull: ['$creeLe', { $literal: maintenant }] } };
      const niveau = etapeNiveau(niveauDemande, serie);
      const etapes = [niveau, { $set: commun }];
      const filtre = { profilId, operation };
      const options = { upsert: true, returnDocument: 'after', projection: { _id: 0, niveau: 1 } };
      if (serie) {
        const ajout = ajoutsTotaux(serie);
        const $set = {
          derniereSerie: { $literal: { niveau: serie.niveau, bonnes: serie.bonnes, le: dateSerie(serie.le, maintenant) } },
          'totaux.bonnes': { $add: [{ $ifNull: ['$totaux.bonnes', 0] }, ajout.bonnes] },
          'totaux.exercices': { $add: [{ $ifNull: ['$totaux.exercices', 0] }, ajout.exercices] },
        };
        if (serie.numero) {
          Object.assign(filtre, { $or: [{ dernierNumero: { $exists: false } }, { dernierNumero: { $lt: serie.numero } }] });
          $set.dernierNumero = { $literal: serie.numero };
        } else if (serie.id) {
          filtre.idsSeries = { $ne: serie.id };
          $set.idsSeries = { $slice: [{ $concatArrays: [{ $ifNull: ['$idsSeries', []] }, [serie.id]] }, -IDS_SERIES_GARDES] };
        }
        etapes.push({ $set });
      }
      try {
        const document = await collection.findOneAndUpdate(filtre, etapes, options);
        return document.niveau;
      } catch (err) {
        if (!((serie?.numero || serie?.id) && err?.code === DOUBLON)) throw err;
        // série déjà enregistrée : l'upsert a tenté une insertion en double ; niveau seul, toujours atomique
        const document = await collection.findOneAndUpdate({ profilId, operation }, [niveau, { $set: commun }], options);
        return document.niveau;
      }
    },
  };
}

// Dépôt en mémoire (tests, démarrage sans base).
export function creerDepotMemoire() {
  const donnees = new Map(); // `${profilId}/${operation}` → { operation, niveau, derniereSerie?, totaux?, idsSeries? }
  const reglages = new Map(); // profilId → { operationsActives, sons, misAJourLe, version }
  const albums = new Map(); // profilId → { autocollants, idsAttributions }
  const limites = new Map(); // clé de compteur → { n, fin }
  const migrations = new Map(); // identifiant → marqueur
  const empreintes = new Map(); // profilId → empreinte de l'ancienne clé d'appareil (`empreinteCleParent`, tests)
  // collections de données de profil : clé du document → document ; progressions : `${profilId}/${operation}`
  const collections = { [COLLECTION]: donnees, [COLLECTION_ALBUMS]: albums, [COLLECTION_REGLAGES]: reglages };
  const profilDe = (collection, cle) => (collection === COLLECTION ? cle.slice(0, cle.indexOf('/')) : cle);
  const effacerDonnees = (profilId) => {
    for (const cle of donnees.keys()) if (cle.startsWith(`${profilId}/`)) donnees.delete(cle);
    reglages.delete(profilId);
    albums.delete(profilId);
  };
  return {
    ...depotComptesMemoire(),
    ...depotProfilsMemoire({ effacerDonnees }),
    ...depotRattachementMemoire({ progressions: donnees, albums, reglages, empreintes }),
    async initialiser() {},
    async migrerDonneesSansProfil() {
      return migrerDonneesSansProfil(this);
    },
    async rattacherAncienProfil(demande) {
      return rattacherAncienProfil(this, demande);
    },
    /** Tests : réglages d'un ancien profil anonyme protégés par sa clé (comme l'ancien serveur, avant les comptes). */
    async poserAncienneCle(profilId, empreinte) {
      if (!reglages.has(profilId)) reglages.set(profilId, { misAJourLe: new Date() });
      empreintes.set(profilId, empreinte);
    },
    async lireMigration(id) {
      return migrations.get(id) ?? null;
    },
    async noterMigration(id, contenu) {
      if (!migrations.has(id)) migrations.set(id, { _id: id, ...contenu });
    },
    async documentsRattaches(collection) {
      return [...collections[collection].entries()].map(([cle, d]) => ({ cle, profilId: profilDe(collection, cle), misAJourLe: d.misAJourLe }));
    },
    async rattacher(collection, cle, ancien, cible) {
      const table = collections[collection];
      const nouvelle = collection === COLLECTION ? `${cible}${cle.slice(cle.indexOf('/'))}` : cible;
      if (!table.has(cle) || profilDe(collection, cle) !== ancien || table.has(nouvelle)) return false;
      table.set(nouvelle, { ...table.get(cle), profilIdOrigine: ancien });
      table.delete(cle);
      return true;
    },
    async compterDocuments() {
      return Object.fromEntries(Object.entries(collections).map(([nom, table]) => [nom, table.size]));
    },
    /** Tests : vrai si le dépôt garde encore une donnée (progression, réglages, album) du profil. */
    contientDonnees(profilId) {
      return [...donnees.keys()].some((c) => c.startsWith(`${profilId}/`)) || reglages.has(profilId) || albums.has(profilId);
    },
    async compterRequete(cle, fin) {
      if (limites.size >= COMPTEURS_MEMOIRE_MAX) for (const [c, l] of limites) if (l.fin <= Date.now()) limites.delete(c);
      const actuel = limites.get(cle) ?? { n: 0, fin };
      actuel.n += 1;
      limites.set(cle, actuel);
      return actuel.n;
    },
    async lireAlbum(profilId) {
      return albumDepuis(albums.get(profilId));
    },
    async ajouterAutocollant(profilId, autocollant, id) {
      const actuel = albums.get(profilId) ?? { autocollants: {}, idsAttributions: [] };
      if (!actuel.idsAttributions.includes(id)) {
        albums.set(profilId, {
          misAJourLe: new Date(),
          autocollants: { ...actuel.autocollants, [autocollant]: (actuel.autocollants[autocollant] ?? 0) + 1 },
          idsAttributions: [...actuel.idsAttributions, id].slice(-IDS_ATTRIBUTIONS_GARDES),
        });
      }
      return albumDepuis(albums.get(profilId));
    },
    async lireReglages(profilId) {
      return reglagesDepuis(reglages.get(profilId));
    },
    async enregistrerReglages(profilId, operationsActives, sons) {
      const actuel = reglages.get(profilId);
      reglages.set(profilId, {
        ...actuel,
        operationsActives: [...operationsActives],
        sons: typeof sons === 'boolean' ? sons : actuel?.sons,
        misAJourLe: new Date(),
        version: (actuel?.version ?? 0) + 1,
      });
      return reglagesDepuis(reglages.get(profilId));
    },
    async lire(profilId) {
      return progressionParOperation([...donnees.entries()].filter(([cle]) => cle.startsWith(`${profilId}/`)).map(([, d]) => d));
    },
    async enregistrer(profilId, operation, niveauDemande, serie) {
      const cle = `${profilId}/${operation}`;
      const actuel = donnees.get(cle) ?? { operation, niveau: NIVEAU_MIN };
      const garde = { ...actuel, niveau: niveauRetenu(actuel.niveau, niveauDemande, serie), misAJourLe: new Date() };
      const dejaRecue = serie?.numero
        ? serie.numero <= (actuel.dernierNumero ?? 0)
        : Boolean(serie?.id && actuel.idsSeries?.includes(serie.id));
      if (dejaRecue) {
        donnees.set(cle, garde);
        return garde.niveau;
      }
      if (serie) {
        if (serie.numero) garde.dernierNumero = serie.numero;
        else if (serie.id) garde.idsSeries = [...(actuel.idsSeries ?? []), serie.id].slice(-IDS_SERIES_GARDES);
        garde.derniereSerie = { niveau: serie.niveau, bonnes: serie.bonnes, le: dateSerie(serie.le) };
        const t = actuel.totaux ?? { bonnes: 0, exercices: 0 };
        const ajout = ajoutsTotaux(serie);
        garde.totaux = { bonnes: t.bonnes + ajout.bonnes, exercices: t.exercices + ajout.exercices };
      }
      donnees.set(cle, garde);
      return garde.niveau;
    },
  };
}
