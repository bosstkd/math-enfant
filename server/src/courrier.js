// Envoi des e-mails de l'API (story #282 : lien de réinitialisation du mot de passe du compte parent).
// - `SMTP_URL` (ex. smtp://serveur:587 (identifiants ajoutés avant « @ » du serveur), smtps://… pour TLS) : serveur d'envoi choisi par
//   l'exploitant, utilisé par nodemailer (aucun service tiers imposé par l'application).
// - Sans `SMTP_URL` (développement, tests, DevPilot) : aucun e-mail ne part ; le message est écrit dans le journal
//   de l'API (seuls les exploitants y ont accès) pour pouvoir suivre le lien. Avertissement au démarrage.
//   En production (`MISE_EN_PRODUCTION=1`, story #298) : l'API refuse de démarrer sans `SMTP_URL`
//   (`controleCourrier`), et un lien n'est jamais écrit dans le journal (mode `journal` sans texte).
// - `SMTP_URL` illisible (autre protocole que smtp/smtps) : refus au démarrage, partout.
// - `verifier()` (mode smtp) : connexion + authentification auprès du serveur d'envoi (nodemailer `verify`), appelée
//   au démarrage (résultat journalisé, jamais bloquant) et par `node src/essaiCourrier.js <adresse>`.
// - `EMAIL_EXPEDITEUR` : adresse « De » (défaut EXPEDITEUR_DEFAUT).
// - `URL_APPLICATION` : adresse publique de l'interface, terminée par « / » (préfixe compris) ; le lien envoyé est
//   `<URL_APPLICATION>parent?reinitialisation=<jeton>`. Jamais déduite de l'en-tête Host (falsifiable).
import nodemailer from 'nodemailer';

export const EXPEDITEUR_DEFAUT = 'Les Maths en Jouant <ne-pas-repondre@localhost>';
export const URL_APPLICATION_DEFAUT = 'http://localhost:8080/';
export const SUJET_REINITIALISATION = 'Les Maths en Jouant : changer le mot de passe';

/** Adresse publique de l'interface (terminée par « / ») ; valeur invalide → défaut. */
export function urlApplication(env = process.env) {
  const brute = (env.URL_APPLICATION ?? '').trim();
  try {
    const url = new URL(brute || URL_APPLICATION_DEFAUT);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return URL_APPLICATION_DEFAUT;
    if (!url.pathname.endsWith('/')) url.pathname += '/';
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    return URL_APPLICATION_DEFAUT;
  }
}

/** Lien de réinitialisation (route /parent de l'interface, après la question de contrôle). */
export const lienReinitialisation = (base, jeton) => `${base}parent?reinitialisation=${encodeURIComponent(jeton)}`;

/** Texte de l'e-mail (aucun HTML, aucun autre lien). */
export const texteReinitialisation = (lien) =>
  [
    'Bonjour,',
    '',
    'Une demande de changement du mot de passe du compte parent « Les Maths en Jouant » a été faite pour cette adresse.',
    'Pour choisir un nouveau mot de passe, ouvrez ce lien (valable 30 minutes, une seule fois) :',
    '',
    lien,
    '',
    'Si vous n’avez rien demandé, ignorez cet e-mail : votre mot de passe reste inchangé.',
  ].join('\n');

const production = (env) => env.MISE_EN_PRODUCTION === '1';

/** Protocole de SMTP_URL : 'smtp' | 'smtps' | null (vide) | 'illisible'. */
export function protocoleSmtp(valeur) {
  const brute = (valeur ?? '').trim();
  if (!brute) return null;
  try {
    const { protocol, hostname } = new URL(brute);
    if (!hostname) return 'illisible';
    if (protocol === 'smtp:') return 'smtp';
    if (protocol === 'smtps:') return 'smtps';
  } catch {
    // illisible
  }
  return 'illisible';
}

/**
 * Décision au démarrage pour l'envoi des e-mails (logique pure, comme controleVersionServeur) :
 *   { niveau: 'ok' } : SMTP_URL lisible ;
 *   { niveau: 'avertissement', message } : SMTP_URL absente hors production (lien écrit dans le journal) ;
 *   { niveau: 'refus', message } : SMTP_URL absente avec MISE_EN_PRODUCTION=1, ou illisible → l'API s'arrête (code 1).
 * Le message ne cite jamais la valeur de SMTP_URL (elle peut contenir un mot de passe).
 */
export function controleCourrier(env = {}) {
  const protocole = protocoleSmtp(env.SMTP_URL);
  if (protocole === 'illisible') {
    return { niveau: 'refus', message: 'SMTP_URL illisible : attendu smtp://serveur:587 ou smtps://serveur:465 (identifiants avant « @serveur »).' };
  }
  if (protocole) return { niveau: 'ok' };
  if (production(env)) {
    return {
      niveau: 'refus',
      message:
        'MISE_EN_PRODUCTION=1 : SMTP_URL absente. Sans serveur d’envoi, les liens « mot de passe oublié » seraient ' +
        'écrits dans le journal de l’API : renseigner SMTP_URL (serveur d’envoi de l’exploitant) avant la mise en production.',
    };
  }
  return {
    niveau: 'avertissement',
    message: 'SMTP_URL non défini : les e-mails « mot de passe oublié » ne partent pas, ils sont écrits dans ce journal (développement seulement ; refusé avec MISE_EN_PRODUCTION=1).',
  };
}

/**
 * Service d'envoi : `{ mode: 'smtp' | 'journal', envoyer({ a, sujet, texte }) }`.
 * `creerTransport` (injectable pour les tests) = nodemailer.createTransport ; `journal` = console.info.
 */
export function creerCourrier(env = process.env, { creerTransport = (url) => nodemailer.createTransport(url), journal = console.info } = {}) {
  const expediteur = (env.EMAIL_EXPEDITEUR ?? '').trim() || EXPEDITEUR_DEFAUT;
  const url = (env.SMTP_URL ?? '').trim();
  if (!url) {
    // Production : jamais le texte (le lien donnerait accès au compte à qui lit le journal).
    const avecTexte = !production(env);
    return {
      mode: 'journal',
      async envoyer({ a, sujet, texte }) {
        journal(
          avecTexte
            ? `E-mail non envoyé (SMTP_URL absente) — à : ${a} — sujet : ${sujet}\n${texte}`
            : `E-mail non envoyé (SMTP_URL absente) — sujet : ${sujet} — texte non journalisé (MISE_EN_PRODUCTION=1)`,
        );
      },
      async verifier() {
        return false;
      },
    };
  }
  const transport = creerTransport(url);
  return {
    mode: 'smtp',
    /** Renvoie `{ acceptes, reponse }` (adresses acceptées par le serveur, dernière réponse SMTP). */
    async envoyer({ a, sujet, texte }) {
      const info = await transport.sendMail({ from: expediteur, to: a, subject: sujet, text: texte });
      return { acceptes: info?.accepted ?? [], reponse: info?.response };
    },
    /** Connexion + authentification auprès du serveur d'envoi : true, ou l'erreur levée (TLS, identifiants…). */
    async verifier() {
      return transport.verify();
    },
  };
}
