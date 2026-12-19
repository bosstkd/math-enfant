// Mot de passe oublié (story #282) : lien à usage unique envoyé par e-mail, valable 30 minutes, réponse neutre,
// sessions fermées après le changement ; envoi SMTP (nodemailer) ou journal (courrier.js).
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { creerApp } from '../src/app.js';
import {
  COLLECTION_REINITIALISATIONS, DELAI_ENTRE_DEMANDES_MS, DUREE_LIEN_MS, MESSAGE_IDENTIFIANTS, MESSAGE_LIEN_INVALIDE,
  MESSAGE_MOT_DE_PASSE_CHANGE, MESSAGE_REINITIALISATION, depotComptesMongo, empreinte, jetonValide, nouveauJeton,
} from '../src/compte.js';
import {
  EXPEDITEUR_DEFAUT, SUJET_REINITIALISATION, URL_APPLICATION_DEFAUT, controleCourrier, creerCourrier, protocoleSmtp, lienReinitialisation, texteReinitialisation,
  urlApplication,
} from '../src/courrier.js';
import { creerDepotMemoire } from '../src/progression.js';
import { COUT_TESTS, motDePasseTest } from './session.js';

let serveur;
afterEach(() => {
  serveur?.close();
  vi.restoreAllMocks();
});

/** Courrier factice : garde les e-mails envoyés. */
function boiteAuxLettres() {
  const envoyes = [];
  return { envoyes, courrier: { mode: 'test', envoyer: async (m) => void envoyes.push(m) } };
}

async function demarrer(options = {}) {
  const depot = options.depot ?? creerDepotMemoire();
  const boite = boiteAuxLettres();
  serveur = creerApp({
    obtenirDepot: () => depot,
    coutHachage: COUT_TESTS,
    courrier: boite.courrier,
    urlApplication: 'https://maths.exemple.fr/test/les-maths-en-jouant/',
    ...options,
  }).listen(0);
  await new Promise((r) => serveur.once('listening', r));
  return { depot, envoyes: boite.envoyes, url: `http://127.0.0.1:${serveur.address().port}` };
}

const poster = (url, chemin, corps, entetes = {}) =>
  fetch(`${url}${chemin}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...entetes }, body: JSON.stringify(corps) });
const email = () => `parent-${randomUUID()}@exemple.fr`;
const jetonDe = (texte) => new URL(texte.split('\n').find((l) => l.startsWith('http'))).searchParams.get('reinitialisation');
const attendreEnvoi = () => new Promise((r) => setImmediate(r));

async function compteConnecte(url, adresse, motDePasse) {
  expect((await poster(url, '/api/compte', { email: adresse, motDePasse })).status).toBe(200);
  const connexion = await poster(url, '/api/session', { email: adresse, motDePasse });
  expect(connexion.status).toBe(200);
  return connexion.headers.get('set-cookie').split(';')[0];
}

describe('Mot de passe oublié : POST /api/compte/reinitialisation', () => {
  it('compte existant : un e-mail avec un lien vers /parent sous l’adresse publique ; seule l’empreinte du jeton est gardée', async () => {
    const { url, envoyes, depot } = await demarrer();
    const adresse = email();
    await compteConnecte(url, adresse, motDePasseTest());
    const rep = await poster(url, '/api/compte/reinitialisation', { email: adresse.toUpperCase() });
    expect(rep.status).toBe(200);
    expect(await rep.json()).toEqual({ message: MESSAGE_REINITIALISATION });
    await attendreEnvoi();
    expect(envoyes).toHaveLength(1);
    expect(envoyes[0]).toMatchObject({ a: adresse, sujet: SUJET_REINITIALISATION });
    expect(envoyes[0].texte).toContain('https://maths.exemple.fr/test/les-maths-en-jouant/parent?reinitialisation=');
    const jeton = jetonDe(envoyes[0].texte);
    expect(jetonValide(jeton)).toBe(true);
    const { reinitialisations } = depot.contenuComptes();
    expect(reinitialisations).toHaveLength(1);
    expect(reinitialisations[0][0]).toBe(empreinte(jeton));
    expect(JSON.stringify(reinitialisations)).not.toContain(jeton);
    expect(reinitialisations[0][1].expire - reinitialisations[0][1].creeLe).toBe(DUREE_LIEN_MS);
  });

  it('adresse inconnue : même réponse, aucun e-mail ; adresse invalide : 400', async () => {
    const { url, envoyes } = await demarrer();
    const rep = await poster(url, '/api/compte/reinitialisation', { email: email() });
    expect(rep.status).toBe(200);
    expect(await rep.json()).toEqual({ message: MESSAGE_REINITIALISATION });
    await attendreEnvoi();
    expect(envoyes).toHaveLength(0);
    expect((await poster(url, '/api/compte/reinitialisation', { email: 'parent' })).status).toBe(400);
  });

  it('au plus un e-mail par minute et par compte ; une nouvelle demande annule le lien précédent', async () => {
    let t = Date.now();
    const { url, envoyes } = await demarrer({ horloge: () => t });
    const adresse = email();
    const motDePasse = motDePasseTest();
    await compteConnecte(url, adresse, motDePasse);
    await poster(url, '/api/compte/reinitialisation', { email: adresse });
    t += DELAI_ENTRE_DEMANDES_MS - 1000;
    expect((await poster(url, '/api/compte/reinitialisation', { email: adresse })).status).toBe(200);
    await attendreEnvoi();
    expect(envoyes).toHaveLength(1);
    t += 2000;
    await poster(url, '/api/compte/reinitialisation', { email: adresse });
    await attendreEnvoi();
    expect(envoyes).toHaveLength(2);
    const [ancien, nouveau] = envoyes.map((e) => jetonDe(e.texte));
    const nouveauMdp = motDePasseTest();
    expect((await poster(url, '/api/compte/mot-de-passe', { jeton: ancien, motDePasse: nouveauMdp })).status).toBe(400);
    expect((await poster(url, '/api/compte/mot-de-passe', { jeton: nouveau, motDePasse: nouveauMdp })).status).toBe(200);
  });

  it('échec d’envoi : réponse identique, erreur seulement journalisée', async () => {
    const erreurs = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { url } = await demarrer({ courrier: { mode: 'test', envoyer: async () => Promise.reject(new Error('SMTP en panne')) } });
    const adresse = email();
    await compteConnecte(url, adresse, motDePasseTest());
    const rep = await poster(url, '/api/compte/reinitialisation', { email: adresse });
    expect(rep.status).toBe(200);
    await attendreEnvoi();
    await attendreEnvoi();
    expect(erreurs).toHaveBeenCalledWith(expect.stringContaining('réinitialisation'), 'SMTP en panne');
  });

  it('sans base : 503', async () => {
    serveur = creerApp({ obtenirDepot: () => null, coutHachage: COUT_TESTS }).listen(0);
    await new Promise((r) => serveur.once('listening', r));
    const url = `http://127.0.0.1:${serveur.address().port}`;
    expect((await poster(url, '/api/compte/reinitialisation', { email: email() })).status).toBe(503);
  });
});

describe('Nouveau mot de passe : POST /api/compte/mot-de-passe', () => {
  it('lien valable : mot de passe changé, ancien refusé, sessions du compte fermées, lien inutilisable une 2e fois', async () => {
    const { url, envoyes } = await demarrer();
    const adresse = email();
    const ancien = motDePasseTest();
    const cookie = await compteConnecte(url, adresse, ancien);
    await poster(url, '/api/compte/reinitialisation', { email: adresse });
    await attendreEnvoi();
    const jeton = jetonDe(envoyes[0].texte);
    const nouveau = motDePasseTest();
    const rep = await poster(url, '/api/compte/mot-de-passe', { jeton, motDePasse: nouveau });
    expect(rep.status).toBe(200);
    expect(await rep.json()).toEqual({ message: MESSAGE_MOT_DE_PASSE_CHANGE });
    expect((await fetch(`${url}/api/session`, { headers: { cookie } })).status).toBe(401);
    const refus = await poster(url, '/api/session', { email: adresse, motDePasse: ancien });
    expect(refus.status).toBe(401);
    expect((await refus.json()).erreur).toBe(MESSAGE_IDENTIFIANTS);
    expect((await poster(url, '/api/session', { email: adresse, motDePasse: nouveau })).status).toBe(200);
    const deuxieme = await poster(url, '/api/compte/mot-de-passe', { jeton, motDePasse: motDePasseTest() });
    expect(deuxieme.status).toBe(400);
    expect((await deuxieme.json()).erreur).toBe(MESSAGE_LIEN_INVALIDE);
  });

  it('lien expiré (30 minutes) : 400, mot de passe inchangé', async () => {
    let t = Date.now();
    const { url, envoyes } = await demarrer({ horloge: () => t });
    const adresse = email();
    const motDePasse = motDePasseTest();
    await compteConnecte(url, adresse, motDePasse);
    await poster(url, '/api/compte/reinitialisation', { email: adresse });
    await attendreEnvoi();
    t += DUREE_LIEN_MS + 1;
    const rep = await poster(url, '/api/compte/mot-de-passe', { jeton: jetonDe(envoyes[0].texte), motDePasse: motDePasseTest() });
    expect(rep.status).toBe(400);
    expect((await poster(url, '/api/session', { email: adresse, motDePasse })).status).toBe(200);
  });

  it('jeton inconnu ou illisible : 400 ; nouveau mot de passe trop court ou trop long : 400', async () => {
    const { url } = await demarrer();
    for (const jeton of [nouveauJeton(), 'court', '', null, 42]) {
      const rep = await poster(url, '/api/compte/mot-de-passe', { jeton, motDePasse: motDePasseTest() });
      expect(rep.status, String(jeton)).toBe(400);
      expect((await rep.json()).erreur).toBe(MESSAGE_LIEN_INVALIDE);
    }
    expect((await poster(url, '/api/compte/mot-de-passe', { jeton: nouveauJeton(), motDePasse: 'a'.repeat(7) })).status).toBe(400);
    expect((await poster(url, '/api/compte/mot-de-passe', { jeton: nouveauJeton(), motDePasse: 'a'.repeat(73) })).status).toBe(400);
  });
});

describe('Envoi des e-mails (courrier.js)', () => {
  it('SMTP_URL : nodemailer avec ce serveur, expéditeur EMAIL_EXPEDITEUR (sinon défaut)', async () => {
    const sendMail = vi.fn(async () => ({}));
    const creerTransport = vi.fn(() => ({ sendMail }));
    const courrier = creerCourrier({ SMTP_URL: 'smtp://serveur.exemple:587', EMAIL_EXPEDITEUR: 'Maths <a@exemple.fr>' }, { creerTransport });
    expect(courrier.mode).toBe('smtp');
    expect(creerTransport).toHaveBeenCalledWith('smtp://serveur.exemple:587');
    await courrier.envoyer({ a: 'p@exemple.fr', sujet: 'S', texte: 'T' });
    expect(sendMail).toHaveBeenCalledWith({ from: 'Maths <a@exemple.fr>', to: 'p@exemple.fr', subject: 'S', text: 'T' });
    await creerCourrier({ SMTP_URL: 'smtp://s' }, { creerTransport }).envoyer({ a: 'p@exemple.fr', sujet: 'S', texte: 'T' });
    expect(sendMail).toHaveBeenLastCalledWith(expect.objectContaining({ from: EXPEDITEUR_DEFAUT }));
  });

  it('vrai nodemailer (transport JSON) : message construit sans erreur', async () => {
    const nodemailer = (await import('nodemailer')).default;
    const courrier = creerCourrier({ SMTP_URL: 'smtp://inutilise' }, { creerTransport: () => nodemailer.createTransport({ jsonTransport: true }) });
    await expect(courrier.envoyer({ a: 'p@exemple.fr', sujet: SUJET_REINITIALISATION, texte: 'T' })).resolves.toEqual({
      acceptes: [],
      reponse: undefined,
    });
  });

  it('story #298 : MISE_EN_PRODUCTION=1 sans SMTP_URL → refus au démarrage ; ailleurs avertissement ; SMTP_URL illisible → refus', () => {
    expect(controleCourrier({ MISE_EN_PRODUCTION: '1' })).toEqual({ niveau: 'refus', message: expect.stringMatching(/^MISE_EN_PRODUCTION=1 : SMTP_URL absente/) });
    expect(controleCourrier({ MISE_EN_PRODUCTION: '1', SMTP_URL: '  ' }).niveau).toBe('refus');
    for (const env of [{}, { MISE_EN_PRODUCTION: '0' }, { MISE_EN_PRODUCTION: '' }]) {
      expect(controleCourrier(env)).toEqual({ niveau: 'avertissement', message: expect.stringContaining('journal') });
    }
    expect(controleCourrier({ MISE_EN_PRODUCTION: '1', SMTP_URL: 'smtp://serveur:587' })).toEqual({ niveau: 'ok' });
    expect(controleCourrier({ SMTP_URL: 'smtps://serveur:465' })).toEqual({ niveau: 'ok' });
    for (const SMTP_URL of ['http://serveur', 'serveur:587', 'smtp://', 'pas une adresse', `ftp://u:${'valeur-fictive-x'}@h`]) {
      const controle = controleCourrier({ SMTP_URL });
      expect(controle.niveau, SMTP_URL).toBe('refus');
      expect(controle.message).not.toContain('valeur-fictive');
    }
    expect(protocoleSmtp('')).toBeNull();
    expect(protocoleSmtp('smtps://s')).toBe('smtps');
  });

  it('story #298 : index.js refuse de démarrer (code 1) avec MISE_EN_PRODUCTION=1 sans SMTP_URL, avant toute écoute', () => {
    const r = spawnSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'index.js')], {
      encoding: 'utf8',
      timeout: 15_000,
      env: { PATH: process.env.PATH, SESSION_SECRET: 'valeur-fictive-session-de-test-assez-longue', MISE_EN_PRODUCTION: '1', SMTP_URL: '', PORT: '0' },
    });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('MISE_EN_PRODUCTION=1 : SMTP_URL absente');
    expect(r.stdout).not.toContain('à l\'écoute');
  });

  it('story #298 : en production, le mode journal n’écrit jamais le texte (ni le lien)', async () => {
    const journal = vi.fn();
    await creerCourrier({ MISE_EN_PRODUCTION: '1' }, { journal }).envoyer({ a: 'p@exemple.fr', sujet: 'S', texte: 'https://lien?reinitialisation=abc' });
    expect(journal.mock.calls[0][0]).not.toMatch(/reinitialisation=|p@exemple\.fr/);
    await expect(creerCourrier({}, { journal }).verifier()).resolves.toBe(false);
  });

  it('sans SMTP_URL : rien ne part, le message est écrit dans le journal', async () => {
    const journal = vi.fn();
    const courrier = creerCourrier({}, { journal });
    expect(courrier.mode).toBe('journal');
    await courrier.envoyer({ a: 'p@exemple.fr', sujet: 'S', texte: 'lien' });
    expect(journal).toHaveBeenCalledWith(expect.stringContaining('p@exemple.fr'));
    expect(journal.mock.calls[0][0]).toContain('lien');
  });

  it('adresse publique : terminée par « / », défaut si absente ou invalide ; lien et texte', () => {
    expect(urlApplication({})).toBe(URL_APPLICATION_DEFAUT);
    expect(urlApplication({ URL_APPLICATION: 'https://exemple.fr/test/les-maths-en-jouant' })).toBe('https://exemple.fr/test/les-maths-en-jouant/');
    expect(urlApplication({ URL_APPLICATION: 'javascript:alert(1)' })).toBe(URL_APPLICATION_DEFAUT);
    expect(urlApplication({ URL_APPLICATION: 'pas une adresse' })).toBe(URL_APPLICATION_DEFAUT);
    const lien = lienReinitialisation('https://exemple.fr/', 'abc');
    expect(lien).toBe('https://exemple.fr/parent?reinitialisation=abc');
    expect(texteReinitialisation(lien)).toContain(lien);
    expect(texteReinitialisation(lien)).toContain('30 minutes');
  });
});

describe('Dépôt MongoDB des liens (sans base : requêtes relevées)', () => {
  it('un lien par compte, consommé par findOneAndDelete, index TTL sur expire', async () => {
    const appels = [];
    const collection = (nom) => ({
      createIndex: async (...a) => appels.push([nom, 'createIndex', ...a]),
      deleteMany: async (...a) => appels.push([nom, 'deleteMany', ...a]),
      insertOne: async (...a) => appels.push([nom, 'insertOne', ...a]),
      findOneAndDelete: async (...a) => (appels.push([nom, 'findOneAndDelete', ...a]), { compteId: 'c', email: 'e', expire: 1 }),
    });
    const depot = depotComptesMongo({ collection });
    await depot.initialiserComptes();
    expect(appels).toContainEqual([COLLECTION_REINITIALISATIONS, 'createIndex', { expire: 1 }, { expireAfterSeconds: 0 }]);
    await depot.creerReinitialisation('h', 'c', 'e', new Date(0), new Date(1));
    expect(appels.slice(-2).map((a) => a[1])).toEqual(['deleteMany', 'insertOne']);
    expect(await depot.consommerReinitialisation('h')).toEqual({ compteId: 'c', email: 'e', expire: 1 });
    expect(appels.at(-1)).toEqual([COLLECTION_REINITIALISATIONS, 'findOneAndDelete', { _id: 'h' }]);
  });
});
