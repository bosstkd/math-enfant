import express from 'express';
import { profilDepuisCle } from '../../partage/profil.js';
import { attributionValide, autocollantValide } from './album.js';
import { LIMITES, creerLimiteurPartage } from './limiteur.js';
import { niveauValide, notionValide, profilValide, serieValide } from './progression.js';
import { ENTETE_CLE_PARENT, cleParentValide, empreinteCle, operationsActivesValides, sonsValide } from './reglages.js';

// Crée l'application Express.
// - `etatBase` renvoie true si MongoDB est joignable.
// - `obtenirDepot` renvoie le dépôt de progression (ou null si la base n'est pas encore connectée).
// - `limites` / `horloge` : limites de requêtes (défaut LIMITES de limiteur.js), injectables pour les tests.
// - `instances` : nombre d'instances de l'API (INSTANCES_API) ; divise la limite du comptage de secours (sans base).
export function creerApp({ etatBase = async () => false, obtenirDepot = () => null, limites = LIMITES, horloge = Date.now, instances = 1 } = {}) {
  const app = express();
  app.disable('x-powered-by');
  // Adresse du client : derrière nginx (réseau Compose) et d'éventuels relais du réseau privé, l'IP retenue est
  // la première adresse publique de X-Forwarded-For (jamais une adresse fournie par un client public).
  app.set('trust proxy', 'loopback, linklocal, uniquelocal');

  // Limites de requêtes sur toutes les routes de profil (ouvertes ou protégées par la clé) : par IP, par profil,
  // et pour les écritures (séries, autocollants) par profil. Dépassement → 429 + Retry-After (le client garde
  // l'envoi en file et réessaie plus tard). Compteurs tenus par le dépôt (MongoDB) : communs à toutes les instances
  // de l'API et conservés à leur redémarrage ; en mémoire tant que la base n'est pas connectée.
  const limiteurs = Object.fromEntries(
    Object.entries(limites).map(([nom, l]) => [nom, creerLimiteurPartage({ nom, ...l, horloge, obtenirCompteur: obtenirDepot, instances })]),
  );
  app.use('/api/profils', async (req, res, next) => {
    const [, profilId, ressource] = req.path.split('/');
    const cles = [['ip', req.ip ?? '']];
    if (profilValide(profilId)) {
      cles.push(['profil', profilId]);
      if (req.method === 'PUT' && (ressource === 'progression' || ressource === 'album')) cles.push([ressource, profilId]);
    }
    for (const [nom, cle] of cles) {
      const verdict = (await limiteurs[nom]?.accepter(cle)) ?? { accepte: true };
      if (!verdict.accepte) {
        res.set('Retry-After', String(verdict.attente));
        return res.status(429).json({ erreur: 'Trop de requêtes : réessayez plus tard' });
      }
    }
    next();
  });

  app.use(express.json({ limit: '10kb' }));

  app.get('/api/sante', async (_req, res) => {
    let base = false;
    try {
      base = await etatBase();
    } catch {
      base = false;
    }
    res.json({ statut: 'ok', base: base ? 'connectee' : 'indisponible' });
  });

  // Vérifie l'identifiant de profil et la disponibilité du dépôt.
  function depotOu(res, profilId) {
    if (!profilValide(profilId)) {
      res.status(400).json({ erreur: 'Identifiant de profil invalide' });
      return null;
    }
    const depot = obtenirDepot();
    if (!depot) {
      res.status(503).json({ erreur: 'Base de données indisponible' });
      return null;
    }
    return depot;
  }

  // Clé du profil (en-tête X-Cle-Parent, secret aléatoire du navigateur) : exigée pour la progression et les
  // réglages. Un profil encore libre n'est réservé que par la clé dont il est dérivé (identifiant =
  // profilDepuisCle(clé), partage/profil.js) : connaître l'UUID ne suffit pas pour se l'approprier. Une fois
  // réservé, toute autre clé est refusée (403). Renvoie true si la requête peut continuer.
  async function cleAcceptee(req, res, depot, profilId) {
    const cle = req.get(ENTETE_CLE_PARENT);
    if (!cleParentValide(cle)) {
      res.status(401).json({ erreur: 'Clé du profil manquante ou invalide' });
      return false;
    }
    if (!(await depot.verifierCle(profilId, empreinteCle(cle), profilDepuisCle(cle) === profilId))) {
      res.status(403).json({ erreur: 'Clé refusée pour ce profil' });
      return false;
    }
    return true;
  }

  app.get('/api/profils/:profilId/progression', async (req, res, next) => {
    const { profilId } = req.params;
    const depot = depotOu(res, profilId);
    if (!depot) return;
    try {
      if (!(await cleAcceptee(req, res, depot, profilId))) return;
      res.json({ profilId, ...(await depot.lire(profilId)) });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/profils/:profilId/progression/:operation', async (req, res, next) => {
    const { profilId, operation } = req.params;
    if (!notionValide(operation)) return res.status(400).json({ erreur: 'Opération inconnue' });
    const niveau = req.body?.niveau;
    if (!niveauValide(niveau)) return res.status(400).json({ erreur: 'Niveau invalide (entier de 1 à 3)' });
    const serie = req.body?.serie;
    if (serie !== undefined && !serieValide(serie)) {
      return res
        .status(400)
        .json({ erreur: 'Série invalide ({ niveau: 1 à 3, bonnes: 0 à 5, id?: UUID, numero?: entier ≥ 1, le?: date ISO, cumul? })' });
    }
    const depot = depotOu(res, profilId);
    if (!depot) return;
    try {
      if (!(await cleAcceptee(req, res, depot, profilId))) return;
      res.json({ profilId, operation, niveau: await depot.enregistrer(profilId, operation, niveau, serie) });
    } catch (err) {
      next(err);
    }
  });

  // Réglages du mode parent : opérations proposées à l'enfant et sons autorisés.
  app.get('/api/profils/:profilId/reglages', async (req, res, next) => {
    const { profilId } = req.params;
    const depot = depotOu(res, profilId);
    if (!depot) return;
    try {
      if (!(await cleAcceptee(req, res, depot, profilId))) return;
      res.json({ profilId, ...(await depot.lireReglages(profilId)) });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/profils/:profilId/reglages', async (req, res, next) => {
    const { profilId } = req.params;
    const actives = req.body?.operationsActives;
    if (!operationsActivesValides(actives)) {
      return res.status(400).json({ erreur: 'Opérations actives invalides (au moins une opération connue, sans doublon)' });
    }
    const sons = req.body?.sons;
    if (!sonsValide(sons)) return res.status(400).json({ erreur: 'Réglage des sons invalide (vrai ou faux)' });
    const depot = depotOu(res, profilId);
    if (!depot) return;
    try {
      if (!(await cleAcceptee(req, res, depot, profilId))) return;
      const reglages = await depot.enregistrerReglages(profilId, actives, empreinteCle(req.get(ENTETE_CLE_PARENT)), sons);
      if (!reglages) return res.status(403).json({ erreur: 'Clé parent refusée pour ce profil' });
      res.json({ profilId, ...reglages });
    } catch (err) {
      next(err);
    }
  });

  // Album d'autocollants (espace enfant) : lecture, et ajout d'un autocollant gagné en fin de série.
  app.get('/api/profils/:profilId/album', async (req, res, next) => {
    const { profilId } = req.params;
    const depot = depotOu(res, profilId);
    if (!depot) return;
    try {
      res.json({ profilId, ...(await depot.lireAlbum(profilId)) });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/profils/:profilId/album/:autocollant', async (req, res, next) => {
    const { profilId, autocollant } = req.params;
    if (!autocollantValide(autocollant)) return res.status(400).json({ erreur: 'Autocollant inconnu' });
    const id = req.body?.id;
    if (!attributionValide(id)) return res.status(400).json({ erreur: "Identifiant d'attribution invalide (UUID)" });
    const depot = depotOu(res, profilId);
    if (!depot) return;
    try {
      res.json({ profilId, ...(await depot.ajouterAutocollant(profilId, autocollant, id)) });
    } catch (err) {
      next(err);
    }
  });

  app.use('/api', (_req, res) => res.status(404).json({ erreur: 'Ressource introuvable' }));

  // Erreurs : JSON invalide (400) ou erreur interne (500), sans détail technique.
  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ erreur: 'Corps JSON invalide' });
    console.error(err);
    res.status(500).json({ erreur: 'Erreur interne' });
  });

  return app;
}
