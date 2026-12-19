// Essai réel du serveur d'envoi de l'exploitant (story #298, dette « Envoi réel des e-mails non constaté ») :
//   docker compose exec api node src/essaiCourrier.js parent@exemple.fr
// Mêmes variables que l'API (SMTP_URL, EMAIL_EXPEDITEUR). Vérifie la connexion et les identifiants (`verify`), puis
// envoie un e-mail d'essai (aucun lien, aucun jeton) à l'adresse donnée et affiche la réponse du serveur.
// Codes : 0 envoi accepté, 1 serveur injoignable / refus, 2 adresse invalide ou SMTP_URL absente / illisible.
// La valeur de SMTP_URL n'est jamais affichée (elle peut contenir un mot de passe).
// Story #322 (dette « Envoi par le serveur SMTP de l'exploitant non constaté ») : avec `--constat`, les lignes
// ci-dessus partent sur la sortie d'erreur et la sortie standard reçoit le constat en Markdown (statut, date,
// protocole + hôte + port du serveur, domaine du destinataire, code, lignes affichées ; jamais d'identifiant) :
//   docker compose exec -T api node src/essaiCourrier.js --constat parent@exemple.fr > docs/preuves/courrier-exploitant.md
import { pathToFileURL } from 'node:url';
import { emailValide, normaliserEmail } from '../../partage/compte.js';
import { controleCourrier, creerCourrier } from './courrier.js';

export const SUJET_ESSAI = 'Les Maths en Jouant : e-mail d’essai';
export const TEXTE_ESSAI = [
  'Bonjour,',
  '',
  'Cet e-mail d’essai confirme que le serveur d’envoi de « Les Maths en Jouant » fonctionne.',
  'Les liens « mot de passe oublié » partiront par ce même serveur.',
].join('\n');

export const FICHE_CONSTAT = 'docs/preuves/courrier-exploitant.md';
export const TITRE_CONSTAT = '# Constat de l’envoi par le serveur SMTP de l’exploitant';

/** `smtp://hôte:port` sans identifiant ni chemin ; null si illisible. */
export function serveurSansIdentifiants(url) {
  try {
    const u = new URL(url);
    const port = u.port || (u.protocol === 'smtps:' ? '465' : '587');
    return `${u.protocol}//${u.hostname}:${port}`;
  } catch {
    return null;
  }
}

/** Domaine seul du destinataire : `…@domaine`. */
export const destinataireMasque = (adresse) => `…@${normaliserEmail(adresse ?? '').split('@').pop()}`;

/** Constat Markdown pur d'un essai (`code` 0 = CONFORME). */
export function constatCourrier({ code, lignes, date, serveur, destinataire }) {
  const statut = code === 0 ? 'CONFORME' : 'NON CONFORME';
  return [
    TITRE_CONSTAT,
    '',
    `Statut : ${statut}`,
    '',
    '| Information | Valeur |',
    '| --- | --- |',
    `| Date | ${date} |`,
    `| Serveur d’envoi | ${serveur ?? 'non renseigné'} |`,
    `| Destinataire | ${destinataire} |`,
    `| Code de sortie | ${code} |`,
    '',
    '## Sortie de l’essai',
    '',
    '```text',
    ...lignes,
    '```',
    '',
    'Constat écrit par `node src/essaiCourrier.js --constat <adresse>` (jamais rempli à la main). La réception dans la boîte de destination reste à vérifier par l’exploitant.',
    '',
  ].join('\n');
}

/** Essai complet ; `ecrire` reçoit chaque ligne affichée. Renvoie le code de sortie. */
export async function essayerCourrier({ env = process.env, adresse, ecrire = console.log, options } = {}) {
  if (!emailValide(adresse ?? '')) {
    ecrire('Usage : node src/essaiCourrier.js <adresse e-mail de destination>');
    return 2;
  }
  const controle = controleCourrier({ SMTP_URL: env.SMTP_URL });
  if (controle.niveau === 'refus') {
    ecrire(`ÉCHEC : ${controle.message}`);
    return 2;
  }
  const courrier = creerCourrier({ SMTP_URL: env.SMTP_URL, EMAIL_EXPEDITEUR: env.EMAIL_EXPEDITEUR }, options);
  if (courrier.mode !== 'smtp') {
    ecrire('ÉCHEC : SMTP_URL absente : aucun serveur d’envoi à essayer.');
    return 2;
  }
  try {
    await courrier.verifier();
    ecrire('Serveur d’envoi joignable, identifiants acceptés.');
    const resultat = await courrier.envoyer({ a: normaliserEmail(adresse), sujet: SUJET_ESSAI, texte: TEXTE_ESSAI });
    if (!resultat.acceptes.length) {
      ecrire(`ÉCHEC : destinataire refusé par le serveur (${resultat.reponse ?? 'sans réponse'}).`);
      return 1;
    }
    ecrire(`Envoi accepté par le serveur : ${resultat.reponse ?? ''}`.trim());
    ecrire('Vérifier la réception (et le dossier des indésirables) dans la boîte de destination.');
    return 0;
  } catch (err) {
    ecrire(`ÉCHEC : ${err?.message ?? err}`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const avecConstat = process.argv[2] === '--constat';
  const adresse = process.argv[avecConstat ? 3 : 2];
  if (!avecConstat) {
    process.exitCode = await essayerCourrier({ adresse });
  } else {
    const lignes = [];
    const code = await essayerCourrier({ adresse, ecrire: (l) => (lignes.push(l), console.error(l)) });
    if (emailValide(adresse ?? '')) {
      const serveur = process.env.SMTP_URL ? serveurSansIdentifiants(process.env.SMTP_URL) : null;
      const date = new Date().toISOString();
      process.stdout.write(constatCourrier({ code, lignes, date, serveur, destinataire: destinataireMasque(adresse) }));
    }
    process.exitCode = code;
  }
}
