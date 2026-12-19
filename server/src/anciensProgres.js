// Anciens progrès rattachés par l'exploitant (story #322, dette « Anciens appareils sans clé non rattachables »).
// Un appareil sans clé d'ancien profil (très anciennes versions) ou dont le stockage a été vidé ne peut pas prouver
// ses anciens progrès à l'API : ils restaient sur le serveur sans moyen de les rattacher. L'exploitant, qui a accès à
// la base, le fait à la demande d'un parent qu'il a reconnu hors de l'application :
//   docker compose exec api node src/anciensProgres.js lister
//   docker compose exec api node src/anciensProgres.js profils parent@exemple.fr
//   docker compose exec api node src/anciensProgres.js rattacher <ancien profil> <profil d'enfant>
// `lister` : anciens profils encore sur le serveur (code affiché dans l'espace parent de l'appareil, niveaux, calculs,
// autocollants, date du dernier jeu) ; `profils` : profils d'enfants d'un compte ; `rattacher` : même fusion que le
// rattachement depuis l'appareil (rien d'écrasé), sans clé. Mêmes variables que l'API (MONGODB_URI, identifiants).
// Codes : 0 fait, 1 erreur / base injoignable, 2 usage, identifiant illisible ou refus (profil actuel, inconnu, rien).
import { pathToFileURL } from 'node:url';
import { normaliserEmail } from '../../partage/compte.js';
import { configurationMongo } from './configuration.js';
import { connecter, fermer } from './db.js';
// progression.js avant rattachement.js : ordre d'évaluation des modules qui s'importent mutuellement (enfants.js,
// reglages.js, progression.js), comme pour l'API.
import { creerDepotMongo } from './progression.js';
import { listerAnciensProfils, rattacherParExploitant } from './rattachement.js';

export const USAGE = [
  'Usage :',
  '  node src/anciensProgres.js lister',
  '  node src/anciensProgres.js profils <adresse e-mail du compte parent>',
  '  node src/anciensProgres.js rattacher <ancien profil> <profil d’enfant>',
].join('\n');

export const MESSAGES_RATTACHEMENT = Object.freeze({
  'aucune-donnee': 'Aucune donnée sous cet ancien profil : rien à rattacher.',
  'profil-actuel': 'Cet identifiant est celui d’un profil d’enfant actuel : jamais touché.',
  'profil-inconnu': 'Profil d’enfant inconnu : vérifiez son identifiant avec la commande « profils ».',
  invalide: 'Identifiant illisible (format UUID attendu).',
});

const ligneAncien = (a) => {
  const niveaux = Object.entries(a.niveaux).map(([n, v]) => `${n} ${v}`).join(', ') || 'aucun niveau';
  return `${a.ancienProfil}  dernier jeu : ${a.dernierJeu ?? 'inconnu'}  niveaux : ${niveaux}  calculs : ${a.calculs}  autocollants : ${a.autocollants}${a.reglages ? '  réglages' : ''}`;
};

/** Exécute une commande sur le dépôt ; `ecrire` reçoit chaque ligne. Renvoie le code de sortie. */
export async function executer(args, { depot, ecrire = console.log }) {
  const [commande, ...reste] = args;
  if (commande === 'lister' && reste.length === 0) {
    const anciens = await listerAnciensProfils(depot);
    if (!anciens.length) ecrire('Aucun ancien profil sur le serveur.');
    for (const a of anciens) ecrire(ligneAncien(a));
    return 0;
  }
  if (commande === 'profils' && reste.length === 1) {
    const compte = await depot.lireCompte(normaliserEmail(reste[0]));
    if (!compte) {
      ecrire('Aucun compte parent pour cette adresse.');
      return 2;
    }
    const profils = await depot.listerProfils(compte.id);
    if (!profils.length) ecrire('Ce compte n’a aucun profil d’enfant.');
    for (const p of profils) ecrire(`${p.id}  ${p.surnom}`);
    return 0;
  }
  if (commande === 'rattacher' && reste.length === 2) {
    const [ancien, cible] = reste;
    const r = await rattacherParExploitant(depot, { ancien, cible });
    if (r.etat !== 'fait') {
      ecrire(`REFUS : ${MESSAGES_RATTACHEMENT[r.etat]}`);
      return 2;
    }
    const detail = Object.entries(r.bilan).map(([c, n]) => `${c} ${n}`).join(', ');
    ecrire(`Anciens progrès rattachés au profil ${cible} (${detail}).`);
    return 0;
  }
  ecrire(USAGE);
  return 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const { uri, refus } = configurationMongo(process.env);
  if (!['lister', 'profils', 'rattacher'].includes(args[0])) {
    console.log(USAGE);
    process.exit(2);
  }
  if (!uri || refus) {
    console.error('MONGODB_URI (et identifiants MongoDB) requis.');
    process.exit(1);
  }
  try {
    const depot = creerDepotMongo(await connecter(uri));
    await depot.initialiser();
    process.exitCode = await executer(args, { depot });
  } catch (err) {
    console.error('Commande impossible :', err?.message ?? err);
    process.exitCode = 1;
  }
  await fermer().catch(() => {});
}
