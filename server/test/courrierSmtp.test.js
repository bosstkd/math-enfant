// Envoi réel des e-mails (story #298, dette « Envoi réel des e-mails non constaté ») : le chemin SMTP (nodemailer, sans
// transport simulé) est joué contre un vrai serveur SMTP (paquet `smtp-server`, écoute locale) : EHLO, AUTH,
// MAIL FROM, RCPT TO, DATA. Couvre le lien « mot de passe oublié » de bout en bout (API → e-mail reçu → nouveau mot de
// passe), l'authentification, le certificat TLS vérifié, le destinataire refusé et l'outil `essaiCourrier.js`.
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { SMTPServer } from 'smtp-server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { creerApp } from '../src/app.js';
import { SUJET_REINITIALISATION, creerCourrier } from '../src/courrier.js';
import { SUJET_ESSAI, essayerCourrier } from '../src/essaiCourrier.js';
import { creerDepotMemoire } from '../src/progression.js';
import { COUT_TESTS, motDePasseTest } from './session.js';

const ICI = dirname(fileURLToPath(import.meta.url));
const UTILISATEUR = 'expediteur';
const MOT_DE_PASSE_SMTP = 'valeur-fictive-smtp';

const aFermer = [];
afterEach(async () => {
  while (aFermer.length) await aFermer.pop()();
  vi.restoreAllMocks();
});

/** Décodage quoted-printable (corps texte de nodemailer). */
const decoderQp = (texte) =>
  Buffer.from(
    texte.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))),
    'latin1',
  ).toString('utf8');

/** Vrai serveur SMTP local : garde chaque message reçu `{ de, a, brut, entetes, corps, utilisateur }`. */
async function serveurSmtp({ secure = false, refuser = [] } = {}) {
  const recus = [];
  const attentes = [];
  const serveur = new SMTPServer({
    secure,
    logger: false,
    disabledCommands: secure ? [] : ['STARTTLS'],
    allowInsecureAuth: true,
    onAuth(auth, _session, rappel) {
      if (auth.username === UTILISATEUR && auth.password === MOT_DE_PASSE_SMTP) return rappel(null, { user: auth.username });
      return rappel(new Error('Identifiants refusés'));
    },
    onRcptTo(adresse, _session, rappel) {
      if (refuser.includes(adresse.address)) {
        const err = new Error('Destinataire inconnu');
        err.responseCode = 550;
        return rappel(err);
      }
      return rappel();
    },
    onData(flux, session, rappel) {
      const morceaux = [];
      flux.on('data', (m) => morceaux.push(m));
      flux.on('end', () => {
        const brut = Buffer.concat(morceaux).toString('utf8');
        const [entetes, ...reste] = brut.split(/\r?\n\r?\n/);
        const message = {
          de: session.envelope.mailFrom.address,
          a: session.envelope.rcptTo.map((r) => r.address),
          utilisateur: session.user,
          brut,
          entetes,
          corps: decoderQp(reste.join('\n\n')),
        };
        recus.push(message);
        attentes.splice(0).forEach((r) => r(message));
        rappel(null, 'Message accepte');
      });
    },
  });
  serveur.on('error', () => {}); // erreurs côté serveur attendues (TLS refusé par le client, identifiants)
  await new Promise((r) => serveur.listen(0, '127.0.0.1', r));
  aFermer.push(() => new Promise((r) => serveur.close(r)));
  const port = serveur.server.address().port;
  const schema = secure ? 'smtps' : 'smtp';
  return {
    recus,
    port,
    url: (motDePasse = MOT_DE_PASSE_SMTP) => `${schema}://${UTILISATEUR}:${encodeURIComponent(motDePasse)}@127.0.0.1:${port}`,
    prochain: () => (recus.length ? Promise.resolve(recus.at(-1)) : new Promise((r) => attentes.push(r))),
  };
}

const poster = (url, chemin, corps) =>
  fetch(`${url}${chemin}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });

describe('Envoi réel par SMTP (vrai serveur local, nodemailer non simulé)', () => {
  it('verifier() : connexion + identifiants acceptés ; envoyer() : message reçu avec expéditeur, destinataire, sujet et texte', async () => {
    const smtp = await serveurSmtp();
    const courrier = creerCourrier({ SMTP_URL: smtp.url(), EMAIL_EXPEDITEUR: 'Maths <envoi@exemple.fr>' });
    expect(courrier.mode).toBe('smtp');
    await expect(courrier.verifier()).resolves.toBe(true);
    const resultat = await courrier.envoyer({ a: 'parent@exemple.fr', sujet: SUJET_REINITIALISATION, texte: 'Bonjour,\nlien é' });
    expect(resultat.acceptes).toEqual(['parent@exemple.fr']);
    expect(resultat.reponse).toMatch(/^250/);
    const recu = smtp.recus[0];
    expect(recu.utilisateur).toBe(UTILISATEUR);
    expect(recu.de).toBe('envoi@exemple.fr');
    expect(recu.a).toEqual(['parent@exemple.fr']);
    expect(recu.entetes).toMatch(/^From: Maths <envoi@exemple\.fr>$/m);
    expect(recu.entetes).toMatch(/^To: parent@exemple\.fr$/m);
    expect(recu.entetes).toMatch(/^Subject: Les Maths en Jouant : changer le mot de passe$/m);
    expect(recu.entetes).toMatch(/^Content-Type: text\/plain; charset=utf-8$/m);
    expect(recu.corps).toContain('lien é');
  });

  it('mot de passe oublié de bout en bout : e-mail reçu par le serveur SMTP, lien suivi, nouveau mot de passe accepté', async () => {
    const smtp = await serveurSmtp();
    const depot = creerDepotMemoire();
    const api = creerApp({
      obtenirDepot: () => depot,
      coutHachage: COUT_TESTS,
      courrier: creerCourrier({ SMTP_URL: smtp.url() }),
      urlApplication: 'https://maths.exemple.fr/test/les-maths-en-jouant/',
    }).listen(0);
    await new Promise((r) => api.once('listening', r));
    aFermer.push(() => new Promise((r) => api.close(r)));
    const url = `http://127.0.0.1:${api.address().port}`;
    const adresse = `parent-${randomUUID()}@exemple.fr`;
    const ancien = motDePasseTest();
    expect((await poster(url, '/api/compte', { email: adresse, motDePasse: ancien })).status).toBe(200);
    expect((await poster(url, '/api/compte/reinitialisation', { email: adresse })).status).toBe(200);
    const recu = await smtp.prochain();
    expect(recu.a).toEqual([adresse]);
    const lien = recu.corps.split(/\r?\n/).find((l) => l.startsWith('https://'));
    expect(lien).toMatch(/^https:\/\/maths\.exemple\.fr\/test\/les-maths-en-jouant\/parent\?reinitialisation=[A-Za-z0-9_-]{43}$/);
    const jeton = new URL(lien).searchParams.get('reinitialisation');
    const nouveau = motDePasseTest();
    expect((await poster(url, '/api/compte/mot-de-passe', { jeton, motDePasse: nouveau })).status).toBe(200);
    expect((await poster(url, '/api/session', { email: adresse, motDePasse: nouveau })).status).toBe(200);
    expect((await poster(url, '/api/session', { email: adresse, motDePasse: ancien })).status).toBe(401);
  });

  it('identifiants refusés : verifier() et envoyer() échouent ; l’API répond quand même 200 (réponse neutre) et journalise', async () => {
    const smtp = await serveurSmtp();
    const courrier = creerCourrier({ SMTP_URL: smtp.url('valeur-fictive-autre') });
    await expect(courrier.verifier()).rejects.toThrow();
    await expect(courrier.envoyer({ a: 'p@exemple.fr', sujet: 'S', texte: 'T' })).rejects.toThrow();
    expect(smtp.recus).toEqual([]);

    const erreurs = vi.spyOn(console, 'error').mockImplementation(() => {});
    const depot = creerDepotMemoire();
    const api = creerApp({ obtenirDepot: () => depot, coutHachage: COUT_TESTS, courrier }).listen(0);
    await new Promise((r) => api.once('listening', r));
    aFermer.push(() => new Promise((r) => api.close(r)));
    const url = `http://127.0.0.1:${api.address().port}`;
    const adresse = `parent-${randomUUID()}@exemple.fr`;
    await poster(url, '/api/compte', { email: adresse, motDePasse: motDePasseTest() });
    expect((await poster(url, '/api/compte/reinitialisation', { email: adresse })).status).toBe(200);
    await vi.waitFor(() => expect(erreurs).toHaveBeenCalledWith('Envoi de l’e-mail de réinitialisation impossible :', expect.any(String)));
    expect(JSON.stringify(erreurs.mock.calls)).not.toContain('valeur-fictive-autre');
  });

  it('destinataire refusé par le serveur (550) : envoi en échec, rien reçu', async () => {
    const smtp = await serveurSmtp({ refuser: ['inconnu@exemple.fr'] });
    const courrier = creerCourrier({ SMTP_URL: smtp.url() });
    await expect(courrier.envoyer({ a: 'inconnu@exemple.fr', sujet: 'S', texte: 'T' })).rejects.toThrow(/550|Destinataire/);
    expect(smtp.recus).toEqual([]);
  });

  it('smtps:// : le certificat du serveur est vérifié (certificat auto-signé refusé, rien envoyé)', async () => {
    const smtp = await serveurSmtp({ secure: true });
    const courrier = creerCourrier({ SMTP_URL: smtp.url() });
    await expect(courrier.verifier()).rejects.toThrow(/certificate|self.signed|certificat/i);
    await expect(courrier.envoyer({ a: 'p@exemple.fr', sujet: 'S', texte: 'T' })).rejects.toThrow();
    expect(smtp.recus).toEqual([]);
  });
});

describe('Outil d’essai du serveur d’envoi (node src/essaiCourrier.js)', () => {
  it('serveur joignable : e-mail d’essai reçu (sans lien), code 0', async () => {
    const smtp = await serveurSmtp();
    const lignes = [];
    const code = await essayerCourrier({ env: { SMTP_URL: smtp.url() }, adresse: 'Parent@Exemple.fr', ecrire: (l) => lignes.push(l) });
    expect(code).toBe(0);
    expect(lignes.join('\n')).toMatch(/identifiants acceptés[\s\S]*Envoi accepté par le serveur : 250/);
    expect(smtp.recus[0].a).toEqual(['parent@exemple.fr']);
    expect(smtp.recus[0].brut).toContain('Subject: =?UTF-8?');
    expect(smtp.recus[0].corps).not.toMatch(/https?:\/\//);
    expect(SUJET_ESSAI).toMatch(/essai/);
  });

  it('codes 2 (adresse ou SMTP_URL) et 1 (refus) ; la valeur de SMTP_URL n’est jamais affichée', async () => {
    const smtp = await serveurSmtp();
    const lignes = [];
    const ecrire = (l) => lignes.push(l);
    expect(await essayerCourrier({ env: { SMTP_URL: smtp.url() }, adresse: 'pas-une-adresse', ecrire })).toBe(2);
    expect(await essayerCourrier({ env: {}, adresse: 'p@exemple.fr', ecrire })).toBe(2);
    expect(await essayerCourrier({ env: { SMTP_URL: 'http://serveur' }, adresse: 'p@exemple.fr', ecrire })).toBe(2);
    expect(await essayerCourrier({ env: { SMTP_URL: smtp.url('valeur-fictive-autre') }, adresse: 'p@exemple.fr', ecrire })).toBe(1);
    expect(lignes.join('\n')).not.toContain('valeur-fictive');
    expect(smtp.recus).toEqual([]);
  });

  it('lancé par node (point d’entrée réel) : code 0 et e-mail reçu', async () => {
    const smtp = await serveurSmtp();
    const { stdout } = await promisify(execFile)(process.execPath, [join(ICI, '..', 'src', 'essaiCourrier.js'), 'p@exemple.fr'], {
      env: { ...process.env, SMTP_URL: smtp.url(), EMAIL_EXPEDITEUR: '' },
    });
    expect(stdout).toContain('Envoi accepté par le serveur');
    expect(smtp.recus).toHaveLength(1);
  });

  // Story #322 : constat de l'exploitant produit par l'outil (sortie standard), jamais d'identifiant ni d'adresse.
  it('--constat : Markdown CONFORME sur la sortie standard, lignes sur la sortie d’erreur ; refus → NON CONFORME', async () => {
    const smtp = await serveurSmtp();
    const lancer = (url) =>
      promisify(execFile)(process.execPath, [join(ICI, '..', 'src', 'essaiCourrier.js'), '--constat', 'Parent@Exemple.fr'], {
        env: { ...process.env, SMTP_URL: url, EMAIL_EXPEDITEUR: '' },
      });
    const { stdout, stderr } = await lancer(smtp.url());
    expect(stdout).toMatch(/^# Constat de l’envoi par le serveur SMTP de l’exploitant\n\nStatut : CONFORME\n/);
    expect(stdout).toMatch(/\| Serveur d’envoi \| smtp:\/\/127\.0\.0\.1:\d+ \|/);
    expect(stdout).toContain('| Destinataire | …@exemple.fr |');
    expect(stdout).toContain('Envoi accepté par le serveur');
    expect(stderr).toContain('Envoi accepté par le serveur');
    for (const texte of [stdout, stderr]) {
      expect(texte).not.toContain('valeur-fictive');
      expect(texte).not.toContain(UTILISATEUR);
      expect(texte).not.toMatch(/parent@/i);
    }
    expect(smtp.recus).toHaveLength(1);
    const refus = await lancer(smtp.url('valeur-fictive-autre')).catch((err) => err);
    expect(refus.code).toBe(1);
    expect(refus.stdout).toContain('Statut : NON CONFORME');
    expect(refus.stdout).toContain('| Code de sortie | 1 |');
    expect(refus.stdout).not.toContain('valeur-fictive');
  });
});
