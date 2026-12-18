// Envoi des e-mails de l'API (story #282 : lien de réinitialisation du mot de passe du compte parent).
// - `SMTP_URL` (ex. smtp://serveur:587 (identifiants ajoutés avant « @ » du serveur), smtps://… pour TLS) : serveur d'envoi choisi par
//   l'exploitant, utilisé par nodemailer (aucun service tiers imposé par l'application).
// - Sans `SMTP_URL` (développement, tests, DevPilot) : aucun e-mail ne part ; le message est écrit dans le journal
//   de l'API (seuls les exploitants y ont accès) pour pouvoir suivre le lien. Avertissement au démarrage.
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

/**
 * Service d'envoi : `{ mode: 'smtp' | 'journal', envoyer({ a, sujet, texte }) }`.
 * `creerTransport` (injectable pour les tests) = nodemailer.createTransport ; `journal` = console.info.
 */
export function creerCourrier(env = process.env, { creerTransport = (url) => nodemailer.createTransport(url), journal = console.info } = {}) {
  const expediteur = (env.EMAIL_EXPEDITEUR ?? '').trim() || EXPEDITEUR_DEFAUT;
  const url = (env.SMTP_URL ?? '').trim();
  if (!url) {
    return {
      mode: 'journal',
      async envoyer({ a, sujet, texte }) {
        journal(`E-mail non envoyé (SMTP_URL absente) — à : ${a} — sujet : ${sujet}\n${texte}`);
      },
    };
  }
  const transport = creerTransport(url);
  return {
    mode: 'smtp',
    async envoyer({ a, sujet, texte }) {
      await transport.sendMail({ from: expediteur, to: a, subject: sujet, text: texte });
    },
  };
}
