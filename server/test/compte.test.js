// Compte parent (story #255) : inscription, connexion, déconnexion, expiration, blocage après 5 échecs, messages
// identiques, secret de session obligatoire.
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MOT_DE_PASSE_MIN, emailValide, normaliserEmail, verdictMotDePasse } from '../../partage/compte.js';
import { creerApp } from '../src/app.js';
import {
  COUT_BCRYPT, DUREE_SESSION_MS, ECHECS_MAX, FENETRE_TENTATIVES_MS, MESSAGE_COMPTE, MESSAGE_IDENTIFIANTS, MESSAGE_SESSION,
  MESSAGE_TROP_DE_TENTATIVES, NOM_COOKIE, SECRET_SESSION_MIN, idSession, lireCookie, nouvelleSession, secretSession,
} from '../src/compte.js';
import { creerDepotMemoire } from '../src/progression.js';
import { COUT_TESTS, creerProfils, motDePasseTest } from './session.js';

let serveur;
afterEach(() => {
  serveur?.close();
  vi.restoreAllMocks();
});

async function demarrer(options = {}) {
  const depot = options.depot ?? creerDepotMemoire();
  serveur = creerApp({ obtenirDepot: () => depot, coutHachage: COUT_TESTS, ...options }).listen(0);
  await new Promise((r) => serveur.once('listening', r));
  return { depot, url: `http://127.0.0.1:${serveur.address().port}` };
}

const poster = (url, chemin, corps, entetes = {}) =>
  fetch(`${url}${chemin}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...entetes }, body: JSON.stringify(corps) });
const creer = (url, email, motDePasse) => poster(url, '/api/compte', { email, motDePasse });
const connecter = (url, email, motDePasse, entetes) => poster(url, '/api/session', { email, motDePasse }, entetes);
const cookieDe = (rep) => rep.headers.get('set-cookie')?.split(';')[0];
const reponse = async (rep) => ({ statut: rep.status, corps: await rep.text() });
const email = () => `parent-${randomUUID()}@exemple.fr`;

describe('Règles communes du compte (partage/compte.js)', () => {
  it('e-mail : enregistré en minuscules, sans espaces ; forme vérifiée', () => {
    expect(normaliserEmail('  Parent.Durand@Exemple.FR ')).toBe('parent.durand@exemple.fr');
    for (const valide of ['a@b.fr', 'Parent+maths@exemple.co.uk']) expect(emailValide(valide), valide).toBe(true);
    for (const invalide of ['', 'parent', 'parent@', '@exemple.fr', 'parent@exemple', 'pa rent@exemple.fr', null, `${'a'.repeat(250)}@b.fr`]) {
      expect(emailValide(invalide), String(invalide)).toBe(false);
    }
  });

  it('mot de passe : 8 caractères au moins (7 refusés), 72 octets au plus', () => {
    expect(MOT_DE_PASSE_MIN).toBe(8);
    expect(verdictMotDePasse('a'.repeat(7))).toBe('court');
    expect(verdictMotDePasse('a'.repeat(8))).toBe('valide');
    expect(verdictMotDePasse('é'.repeat(8))).toBe('valide'); // caractères, pas octets
    expect(verdictMotDePasse('a'.repeat(73))).toBe('long');
    expect(verdictMotDePasse(undefined)).toBe('court');
  });
});

describe('Inscription : POST /api/compte', () => {
  it('crée le compte : e-mail en minuscules, mot de passe haché par bcrypt seulement', async () => {
    const { url, depot } = await demarrer();
    const motDePasse = motDePasseTest();
    const rep = await creer(url, '  Parent.Durand@Exemple.FR ', motDePasse);
    expect(rep.status).toBe(200);
    expect(await rep.json()).toEqual({ message: MESSAGE_COMPTE });
    const { comptes } = depot.contenuComptes();
    expect(comptes).toHaveLength(1);
    expect(comptes[0].email).toBe('parent.durand@exemple.fr');
    expect(comptes[0].hash).toMatch(/^\$2[aby]\$04\$/);
    expect(JSON.stringify(depot.contenuComptes())).not.toContain(motDePasse);
  });

  it('coût bcrypt 12 en production (valeur par défaut de l’application)', async () => {
    expect(COUT_BCRYPT).toBe(12);
    const { url, depot } = await demarrer({ coutHachage: undefined });
    expect((await creer(url, email(), motDePasseTest())).status).toBe(200);
    expect(depot.contenuComptes().comptes[0].hash).toMatch(/^\$2[aby]\$12\$/);
  }, 20_000);

  it('mot de passe de 7 caractères refusé (400), 8 accepté ; e-mail invalide refusé', async () => {
    const { url, depot } = await demarrer();
    const sept = await creer(url, email(), 'abcdefg');
    expect(sept.status).toBe(400);
    expect((await sept.json()).erreur).toMatch(/au moins 8 caractères/);
    expect((await creer(url, 'pas-un-email', motDePasseTest())).status).toBe(400);
    expect((await creer(url, email(), 'a'.repeat(73))).status).toBe(400);
    expect(depot.contenuComptes().comptes).toHaveLength(0);
    expect((await creer(url, email(), 'abcdefgh')).status).toBe(200);
  });

  it('e-mail déjà utilisé : réponse identique à une création (existence jamais confirmée), compte inchangé', async () => {
    const { url, depot } = await demarrer();
    const adresse = email();
    const premier = await reponse(await creer(url, adresse, motDePasseTest()));
    const hashAvant = depot.contenuComptes().comptes[0].hash;
    const second = await reponse(await creer(url, adresse.toUpperCase(), motDePasseTest()));
    expect(second).toEqual(premier);
    expect(depot.contenuComptes().comptes).toHaveLength(1);
    expect(depot.contenuComptes().comptes[0].hash).toBe(hashAvant);
  });

  it('aucun mot de passe dans les journaux (création, connexion, échecs, erreur interne)', async () => {
    const lignes = [];
    for (const niveau of ['log', 'info', 'warn', 'error', 'debug']) {
      vi.spyOn(console, niveau).mockImplementation((...args) => lignes.push(args.map(String).join(' ')));
    }
    const depot = creerDepotMemoire();
    depot.creerSession = async () => {
      throw new Error('panne simulée');
    };
    const { url } = await demarrer({ depot });
    const motDePasse = motDePasseTest();
    const adresse = email();
    await creer(url, adresse, motDePasse);
    await connecter(url, adresse, 'mauvais-mdp');
    expect((await connecter(url, adresse, motDePasse)).status).toBe(500);
    expect(lignes.length).toBeGreaterThan(0); // l'erreur interne est bien journalisée…
    expect(lignes.join('\n')).not.toContain(motDePasse); // … sans le mot de passe
    expect(lignes.join('\n')).not.toContain('mauvais-mdp');
  });

  it('sans base : 503', async () => {
    serveur = creerApp({ coutHachage: COUT_TESTS }).listen(0);
    await new Promise((r) => serveur.once('listening', r));
    const url = `http://127.0.0.1:${serveur.address().port}`;
    expect((await creer(url, email(), motDePasseTest())).status).toBe(503);
    expect((await connecter(url, email(), motDePasseTest())).status).toBe(503);
  });
});

describe('Connexion et déconnexion : /api/session', () => {
  it('connexion : cookie httpOnly, SameSite=Strict, 30 jours, sans Secure en HTTP ; session enregistrée côté serveur', async () => {
    const { url, depot } = await demarrer();
    const adresse = email();
    const motDePasse = motDePasseTest();
    await creer(url, adresse, motDePasse);
    const rep = await connecter(url, adresse.toUpperCase(), motDePasse);
    expect(rep.status).toBe(200);
    const { compteId, ...connexion } = await rep.json();
    expect(connexion).toEqual({ email: adresse });
    expect(compteId).toEqual(expect.any(String));
    const entete = rep.headers.get('set-cookie');
    expect(entete).toMatch(new RegExp(`^${NOM_COOKIE}=[^;]+; Path=/; Max-Age=2592000; HttpOnly; SameSite=Strict$`));
    expect(DUREE_SESSION_MS / 1000).toBe(2592000);
    const { sessions } = depot.contenuComptes();
    expect(sessions).toHaveLength(1);
    // la base ne garde que l'empreinte de l'identifiant (le cookie seul ne s'y retrouve pas)
    expect(JSON.stringify(sessions)).not.toContain(cookieDe(rep).split('=')[1].split('.')[0]);
    expect(await (await fetch(`${url}/api/session`, { headers: { cookie: cookieDe(rep) } })).json()).toEqual({ email: adresse, compteId });
  });

  it('cookie Secure dès que l’application est servie en HTTPS (relais de confiance : X-Forwarded-Proto)', async () => {
    const { url } = await demarrer();
    const adresse = email();
    const motDePasse = motDePasseTest();
    await creer(url, adresse, motDePasse);
    const rep = await connecter(url, adresse, motDePasse, { 'X-Forwarded-Proto': 'https' });
    expect(rep.headers.get('set-cookie')).toMatch(/; HttpOnly; SameSite=Strict; Secure$/);
  });

  it('déconnexion : session supprimée côté serveur, l’ancien cookie reçoit 401 partout', async () => {
    const { url, depot } = await demarrer();
    const adresse = email();
    const motDePasse = motDePasseTest();
    await creer(url, adresse, motDePasse);
    const cookie = cookieDe(await connecter(url, adresse, motDePasse));
    const [profil] = await creerProfils(url, cookie, 1);
    const album = `${url}/api/profils/${profil}/album`;
    expect((await fetch(album, { headers: { cookie } })).status).toBe(200);
    const sortie = await fetch(`${url}/api/session`, { method: 'DELETE', headers: { cookie } });
    expect(sortie.status).toBe(204);
    expect(sortie.headers.get('set-cookie')).toMatch(new RegExp(`^${NOM_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict$`));
    expect(depot.contenuComptes().sessions).toHaveLength(0);
    for (const adresseRoute of [album, `${url}/api/session`]) {
      const rep = await fetch(adresseRoute, { headers: { cookie } });
      expect(rep.status).toBe(401);
      expect(await rep.json()).toEqual({ erreur: MESSAGE_SESSION });
    }
    expect((await fetch(`${url}/api/session`, { method: 'DELETE', headers: { cookie } })).status).toBe(401);
  });

  it('expiration : session refusée (401) et supprimée après 30 jours', async () => {
    let t = Date.now();
    const { url, depot } = await demarrer({ horloge: () => t });
    const adresse = email();
    const motDePasse = motDePasseTest();
    await creer(url, adresse, motDePasse);
    const cookie = cookieDe(await connecter(url, adresse, motDePasse));
    t += DUREE_SESSION_MS - 1000;
    expect((await fetch(`${url}/api/session`, { headers: { cookie } })).status).toBe(200);
    t += 2000;
    expect((await fetch(`${url}/api/session`, { headers: { cookie } })).status).toBe(401);
    expect(depot.contenuComptes().sessions).toHaveLength(0);
  });

  it('cookie falsifié, d’un autre secret ou mal formé : 401', async () => {
    const { url } = await demarrer();
    const autre = nouvelleSession('x'.repeat(64)).valeur;
    for (const valeur of [autre, 'abc', 'abc.def', 'a.b.c', '']) {
      expect((await fetch(`${url}/api/session`, { headers: { cookie: `${NOM_COOKIE}=${valeur}` } })).status, valeur).toBe(401);
    }
    expect(idSession('s'.repeat(64), undefined)).toBeNull();
    expect(lireCookie('a=1; lmej_session=v.s; b=2', NOM_COOKIE)).toBe('v.s');
    const session = nouvelleSession('s'.repeat(64));
    expect(idSession('s'.repeat(64), session.valeur)).toBe(session.id);
  });

  it('e-mail inconnu et mauvais mot de passe : exactement le même message (et le même statut)', async () => {
    const { url } = await demarrer();
    const adresse = email();
    await creer(url, adresse, motDePasseTest());
    const inconnu = await reponse(await connecter(url, email(), motDePasseTest()));
    const mauvais = await reponse(await connecter(url, adresse, motDePasseTest()));
    const malForme = await reponse(await connecter(url, 'pas-un-email', motDePasseTest()));
    expect(inconnu).toEqual({ statut: 401, corps: JSON.stringify({ erreur: MESSAGE_IDENTIFIANTS }) });
    expect(mauvais).toEqual(inconnu);
    expect(malForme).toEqual(inconnu);
    expect(MESSAGE_IDENTIFIANTS).toBe('E-mail ou mot de passe incorrect');
  });

  it('après 5 échecs en 15 minutes (même e-mail + même IP) : 429 générique, même avec le bon mot de passe', async () => {
    let t = Date.now();
    const { url } = await demarrer({ horloge: () => t });
    const adresse = email();
    const motDePasse = motDePasseTest();
    await creer(url, adresse, motDePasse);
    const ip = { 'X-Forwarded-For': '203.0.113.7' };
    for (let i = 0; i < ECHECS_MAX; i++) {
      t += 60_000; // échecs étalés sur la fenêtre de 15 minutes
      expect((await connecter(url, adresse, 'mauvais-mdp', ip)).status).toBe(401);
    }
    const bloque = await connecter(url, adresse, motDePasse, ip);
    expect(bloque.status).toBe(429);
    expect(await bloque.json()).toEqual({ erreur: MESSAGE_TROP_DE_TENTATIVES });
    expect(Number(bloque.headers.get('retry-after'))).toBeGreaterThan(0);
    // e-mail inconnu bloqué de la même façon (message identique : rien n'indique si le compte existe)
    const inconnu = email();
    for (let i = 0; i < ECHECS_MAX; i++) await connecter(url, inconnu, 'mauvais-mdp', ip);
    expect(await reponse(await connecter(url, inconnu, 'mauvais-mdp', ip))).toEqual({
      statut: 429,
      corps: JSON.stringify({ erreur: MESSAGE_TROP_DE_TENTATIVES }),
    });
    // autre adresse IP : couple différent, non bloqué
    expect((await connecter(url, adresse, motDePasse, { 'X-Forwarded-For': '198.51.100.9' })).status).toBe(200);
    // fenêtre de 15 minutes échue (depuis le 1er échec) : de nouveau accepté
    t += FENETRE_TENTATIVES_MS;
    expect((await connecter(url, adresse, motDePasse, ip)).status).toBe(200);
  });

  it('4 échecs puis une réussite : compteur remis à zéro', async () => {
    const { url } = await demarrer();
    const adresse = email();
    const motDePasse = motDePasseTest();
    await creer(url, adresse, motDePasse);
    for (let i = 0; i < ECHECS_MAX - 1; i++) await connecter(url, adresse, 'mauvais-mdp');
    expect((await connecter(url, adresse, motDePasse)).status).toBe(200);
    for (let i = 0; i < ECHECS_MAX - 1; i++) await connecter(url, adresse, 'mauvais-mdp');
    expect((await connecter(url, adresse, motDePasse)).status).toBe(200);
  });

  it('corps illisible : 400', async () => {
    const { url } = await demarrer();
    expect((await poster(url, '/api/session', { email: 'a@b.fr' })).status).toBe(400);
  });
});

describe('Secret de session (SESSION_SECRET)', () => {
  const long = 'valeur-fictive-'.padEnd(SECRET_SESSION_MIN + 8, 'x');

  it('lu dans SESSION_SECRET, sinon SESSION_SECRET_FILE ; absent ou trop court → erreur', () => {
    expect(secretSession({ SESSION_SECRET: long })).toEqual({ secret: long });
    const fichiers = { '/secrets/session-secret': `${long}\n` };
    const lire = (c) => {
      if (!(c in fichiers)) throw new Error('ENOENT');
      return fichiers[c];
    };
    expect(secretSession({ SESSION_SECRET_FILE: '/secrets/session-secret' }, lire)).toEqual({ secret: long });
    expect(secretSession({ SESSION_SECRET: 'x'.repeat(40), SESSION_SECRET_FILE: '/secrets/session-secret' }, lire).secret).toBe('x'.repeat(40));
    expect(secretSession({}).erreur).toMatch(/SESSION_SECRET absente/);
    expect(secretSession({ SESSION_SECRET: '' }).erreur).toMatch(/SESSION_SECRET absente/);
    expect(secretSession({ SESSION_SECRET_FILE: '/secrets/absent' }, lire).erreur).toMatch(/SESSION_SECRET absente/);
    expect(secretSession({ SESSION_SECRET: 'court' }).erreur).toMatch(/trop courte/);
  });

  it('valeur fictive de .env.example : acceptée mais signalée', () => {
    const exemple = /^SESSION_SECRET=(.*)$/m.exec(readFileSync(new URL('../../.env.example', import.meta.url), 'utf8'))[1];
    expect(secretSession({ SESSION_SECRET: exemple })).toEqual({ secret: exemple, avertissement: expect.stringMatching(/valeur fictive/) });
    // Compose avec un .env copié de .env.example : le secret généré dans le volume remplace la valeur fictive
    const genere = 'f'.repeat(64);
    expect(secretSession({ SESSION_SECRET: exemple, SESSION_SECRET_FILE: '/secrets/session-secret' }, () => genere)).toEqual({ secret: genere });
  });

  it('l’API refuse réellement de démarrer sans SESSION_SECRET (code 1, message explicite)', () => {
    const r = spawnSync(process.execPath, ['src/index.js'], {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      env: { PATH: process.env.PATH, PORT: '0' },
      encoding: 'utf8',
      timeout: 10000,
    });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('SESSION_SECRET absente');
  });
});
