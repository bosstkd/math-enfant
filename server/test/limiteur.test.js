// Limites de requêtes (protection contre les abus) : unité (limiteur.js) et API (429 + Retry-After).
import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { creerApp } from '../src/app.js';
import { COUT_TESTS, creerProfils, demarrerApi, fetchAvecCookie, ouvrirSession } from './session.js';
import {
  CLES_MAX, INSTANCES_MAX, LIMITES, cleCompteur, creerLimiteur, creerLimiteurPartage, debutFenetre, instancesApi, maxSecours,
} from '../src/limiteur.js';
import { creerDepotMemoire } from '../src/progression.js';

describe('creerLimiteur (fenêtre fixe par clé)', () => {
  it('accepte `max` requêtes par fenêtre, refuse au-delà avec le délai restant, puis rouvre', () => {
    let t = 0;
    const l = creerLimiteur({ max: 3, fenetreMs: 10_000, horloge: () => t });
    for (let i = 0; i < 3; i++) expect(l.accepter('a').accepte).toBe(true);
    expect(l.accepter('a')).toEqual({ accepte: false, attente: 10 });
    t = 4_500;
    expect(l.accepter('a')).toEqual({ accepte: false, attente: 6 });
    expect(l.accepter('b').accepte).toBe(true); // autre clé : compteur indépendant
    t = 10_000;
    expect(l.accepter('a').accepte).toBe(true);
  });

  it('mémoire bornée : au plus `clesMax` clés, les fenêtres expirées puis les plus anciennes oubliées', () => {
    let t = 0;
    const l = creerLimiteur({ max: 1, fenetreMs: 1_000, horloge: () => t, clesMax: 3 });
    for (const c of ['a', 'b', 'c']) l.accepter(c);
    expect(l.taille).toBe(3);
    l.accepter('d');
    expect(l.taille).toBe(3);
    expect(l.accepter('c').accepte).toBe(false); // « c » toujours suivi
    t = 5_000;
    l.accepter('e');
    expect(l.taille).toBeLessThanOrEqual(3);
    expect(CLES_MAX).toBeGreaterThanOrEqual(1_000);
  });

  it('limites par défaut largement au-dessus d’un usage normal (une série ≥ 20 s)', () => {
    expect(LIMITES.album.max / (LIMITES.album.fenetreMs / 60_000)).toBeGreaterThanOrEqual(3); // ≥ 3 autocollants / min
    expect(LIMITES.progression.max / (LIMITES.progression.fenetreMs / 60_000)).toBeGreaterThanOrEqual(3);
    expect(LIMITES.profil.max).toBeGreaterThanOrEqual(60);
    expect(LIMITES.ip.max).toBeGreaterThan(LIMITES.profil.max);
  });
});

describe('creerLimiteurPartage (compteurs du dépôt : communs aux instances, gardés au redémarrage)', () => {
  it('fenêtres alignées sur l’horloge, compteur commun à deux limiteurs (deux instances de l’API)', async () => {
    let t = 125_000;
    const depot = creerDepotMemoire();
    const options = { nom: 'profil', max: 3, fenetreMs: 60_000, horloge: () => t, obtenirCompteur: () => depot };
    const [a, b] = [creerLimiteurPartage(options), creerLimiteurPartage(options)];
    expect(debutFenetre(t, 60_000)).toBe(120_000);
    expect((await a.accepter('p')).accepte).toBe(true);
    expect((await b.accepter('p')).accepte).toBe(true);
    expect((await a.accepter('p')).accepte).toBe(true);
    // 4e requête, quelle que soit l'instance : refusée jusqu'à la fin de la fenêtre commune (180 000)
    expect(await b.accepter('p')).toEqual({ accepte: false, attente: 55 });
    // redémarrage de l'API = nouveau limiteur, même base : toujours refusé
    expect((await creerLimiteurPartage(options).accepter('p')).accepte).toBe(false);
    t = 180_000;
    expect((await a.accepter('p')).accepte).toBe(true);
  });

  it('une clé de compteur par limite, clé et fenêtre', async () => {
    const vus = [];
    const compteur = { compterRequete: async (cle, fin) => vus.push([cle, fin]) };
    const l = creerLimiteurPartage({ nom: 'ip', max: 5, fenetreMs: 1_000, horloge: () => 2_500, obtenirCompteur: () => compteur });
    await l.accepter('203.0.113.7');
    expect(vus).toEqual([[cleCompteur('ip', '203.0.113.7', 2_000), 3_000]]);
    expect(cleCompteur('ip', 'x', 0)).not.toBe(cleCompteur('profil', 'x', 0));
  });

  it('sans base (pas encore connectée) ou base en échec : compteurs en mémoire de secours, une alerte', async () => {
    const alertes = [];
    let compteur = null;
    const l = creerLimiteurPartage({ nom: 'ip', max: 1, fenetreMs: 60_000, horloge: () => 0, obtenirCompteur: () => compteur, journal: { warn: (m) => alertes.push(m) } });
    expect((await l.accepter('a')).accepte).toBe(true);
    expect((await l.accepter('a')).accepte).toBe(false);
    compteur = { compterRequete: async () => { throw new Error('coupure'); } };
    expect((await l.accepter('b')).accepte).toBe(true);
    expect((await l.accepter('b')).accepte).toBe(false);
    expect(alertes).toHaveLength(1);
    expect(alertes[0]).toMatch(/coupure/);
  });

  it('secours : limite divisée par le nombre d’instances (total des instances ≤ limite commune)', async () => {
    const l = creerLimiteurPartage({ nom: 'ip', max: 10, fenetreMs: 60_000, horloge: () => 0, instances: 3 });
    const verdicts = [];
    for (let i = 0; i < 4; i++) verdicts.push((await l.accepter('a')).accepte);
    expect(verdicts).toEqual([true, true, true, false]);
  });

  it('instancesApi (INSTANCES_API) et maxSecours', () => {
    expect(instancesApi(undefined)).toBe(1);
    expect(instancesApi('')).toBe(1);
    expect(instancesApi('4')).toBe(4);
    for (const invalide of ['0', '-2', '1.5', 'deux', String(INSTANCES_MAX + 1)]) expect(instancesApi(invalide), invalide).toBe(1);
    expect(maxSecours(600, 1)).toBe(600);
    expect(maxSecours(30, 4)).toBe(7);
    expect(maxSecours(30, '4')).toBe(7);
    expect(maxSecours(2, 5)).toBe(1); // jamais 0 : une instance accepte toujours au moins une requête
    for (const { max } of Object.values(LIMITES)) for (const n of [1, 2, 3, 7]) expect(maxSecours(max, n) * n).toBeLessThanOrEqual(max);
  });
});

// fetch du module : envoie le cookie de la session ouverte au démarrage (toutes les routes l'exigent, story #255).
let fetch = globalThis.fetch;
// Secret de session commun aux instances (comme SESSION_SECRET partagé par toutes les instances de l'API).
const SECRET = 's'.repeat(64);

describe('API : limites de requêtes sur les routes de profil', () => {
  const serveurs = [];
  afterEach(() => {
    for (const s of serveurs.splice(0)) s.close();
  });
  // Profils d'enfants du compte de la session (story #258 : données de jeu d'un profil du compte seulement).
  let profils = [];
  async function lancer(options) {
    const { serveur: instance, base, fetch: f, profils: p } = await demarrerApi(creerApp, options);
    serveurs.push(instance);
    fetch = f;
    profils = p;
    return `${base}/api`;
  }
  async function demarrer(options) {
    const depot = creerDepotMemoire();
    return lancer({ obtenirDepot: () => depot, horloge: () => 0, ...options });
  }
  const ajouter = (url, profil, entetes = {}) =>
    fetch(`${url}/profils/${profil}/album/soleil`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...entetes },
      body: JSON.stringify({ id: randomUUID() }),
    });

  it('album (route ouverte) : ajouts limités par profil → 429 + Retry-After, rien d’ajouté au-delà', async () => {
    let t = 0;
    const url = await demarrer({ horloge: () => t, limites: { ...LIMITES, album: { max: 3, fenetreMs: 60_000 } } });
    const [profil, autre] = profils;
    for (let i = 0; i < 3; i++) expect((await ajouter(url, profil)).status).toBe(200);
    const refus = await ajouter(url, profil);
    expect(refus.status).toBe(429);
    expect(refus.headers.get('retry-after')).toBe('60');
    expect(await refus.json()).toEqual({ erreur: 'Trop de requêtes : réessayez plus tard' });
    expect((await (await fetch(`${url}/profils/${profil}/album`)).json()).autocollants).toEqual({ soleil: 3 });
    // un autre profil n'est pas touché ; la lecture reste possible
    expect((await ajouter(url, autre)).status).toBe(200);
    // fenêtre suivante : de nouveau accepté
    t = 60_000;
    expect((await ajouter(url, profil)).status).toBe(200);
  });

  it('progression : séries limitées par profil, même pour le profil du compte', async () => {
    const url = await demarrer({ limites: { ...LIMITES, progression: { max: 2, fenetreMs: 60_000 } } });
    const [profil] = profils;
    const envoyer = (numero) =>
      fetch(`${url}/profils/${profil}/progression/addition`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ niveau: 1, serie: { niveau: 1, bonnes: 3, numero } }),
      });
    expect((await envoyer(1)).status).toBe(200);
    expect((await envoyer(2)).status).toBe(200);
    expect((await envoyer(3)).status).toBe(429);
    // lecture toujours possible (limite d'écriture seulement)
    expect((await fetch(`${url}/profils/${profil}/progression`)).status).toBe(200);
  });

  it('toutes les routes d’un profil (lectures comprises) sont limitées', async () => {
    const url = await demarrer({ limites: { ...LIMITES, profil: { max: 2, fenetreMs: 60_000 } } });
    const [profil] = profils;
    expect((await fetch(`${url}/profils/${profil}/album`)).status).toBe(200);
    expect((await fetch(`${url}/profils/${profil}/reglages`)).status).toBe(200);
    expect((await fetch(`${url}/profils/${profil}/album`)).status).toBe(429);
  });

  it('par adresse IP (derrière nginx : X-Forwarded-For), quel que soit le profil ; /api/sante jamais limitée', async () => {
    // 5 par IP : l'ouverture de la session et les 2 profils de test (depuis 127.0.0.1) restent sous la limite
    const url = await demarrer({ limites: { ip: { max: 5, fenetreMs: 60_000 } } });
    const depuis = (ip) => ({ 'X-Forwarded-For': ip });
    for (let i = 0; i < 5; i++) expect((await ajouter(url, profils[i % 2], depuis('203.0.113.7'))).status).toBe(200);
    expect((await ajouter(url, profils[0], depuis('203.0.113.7'))).status).toBe(429);
    // autre client (adresse publique différente relayée par le proxy de confiance) : compteur distinct
    expect((await ajouter(url, profils[1], depuis('198.51.100.9'))).status).toBe(200);
    // une adresse insérée par un client public avant la sienne ne change rien : seule la dernière publique compte
    expect((await ajouter(url, profils[0], depuis('10.0.0.1, 203.0.113.7'))).status).toBe(429);
    expect((await ajouter(url, profils[1], depuis('198.51.100.1, 203.0.113.7'))).status).toBe(429);
    expect((await fetch(`${url}/sante`)).status).toBe(200);
  });
});

describe('API : plusieurs instances derrière le même relais, une seule base', () => {
  const serveurs = [];
  afterEach(() => {
    for (const s of serveurs.splice(0)) s.close();
  });
  async function instance(depot, instances = 1) {
    const options = { obtenirDepot: () => depot, horloge: () => 0, limites: { album: { max: 4, fenetreMs: 60_000 } }, instances };
    const s = creerApp({ ...options, secretSession: SECRET, coutHachage: COUT_TESTS }).listen(0);
    serveurs.push(s);
    await new Promise((r) => s.once('listening', r));
    const base = `http://127.0.0.1:${s.address().port}`;
    // une session pour toutes les instances (même base, même secret)
    if (depot && !sessions.has(depot)) {
      const cookie = await ouvrirSession(base);
      sessions.set(depot, { cookie, profil: (await creerProfils(base, cookie, 1))[0] });
    }
    fetch = fetchAvecCookie(sessions.get(depot)?.cookie);
    return `${base}/api`;
  }
  const sessions = new Map();
  const ajouter = (url, profil) =>
    fetch(`${url}/profils/${profil}/album/soleil`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: randomUUID() }),
    });

  it('la limite vaut pour l’ensemble des instances (pas multipliée par leur nombre), même après redémarrage', async () => {
    const depot = creerDepotMemoire();
    const [a, b] = [await instance(depot), await instance(depot)];
    const { profil } = sessions.get(depot);
    expect((await ajouter(a, profil)).status).toBe(200);
    expect((await ajouter(b, profil)).status).toBe(200);
    expect((await ajouter(a, profil)).status).toBe(200);
    expect((await ajouter(b, profil)).status).toBe(200);
    expect((await ajouter(a, profil)).status).toBe(429);
    expect((await ajouter(b, profil)).status).toBe(429);
    // instance redémarrée (nouvelle application, même base) : compteurs conservés
    serveurs.shift().close();
    expect((await ajouter(await instance(depot), profil)).status).toBe(429);
  });

  it('base absente (secours en mémoire) : INSTANCES_API=2 → la limite reste commune au total des deux instances', async () => {
    const [a, b] = [await instance(null, 2), await instance(null, 2)];
    const profil = randomUUID();
    const statuts = [];
    for (const url of [a, b, a, b, a, b]) statuts.push((await ajouter(url, profil)).status);
    // 2 requêtes acceptées par instance (401 : aucune session possible sans base), puis 429 : 4 au total, comme avec la base
    expect(statuts).toEqual([401, 401, 401, 401, 429, 429]);
  });
});
