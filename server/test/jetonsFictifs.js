// Jetons fictifs au format précis : TOUTES les règles de la configuration par défaut de gitleaks (story #220),
// sauf generic-api-key (couverte par le marqueur « valeur-fictive-… » de .gitleaks.toml).
// L'exception du marqueur ne vaut QUE pour generic-api-key : une valeur reconnue par une règle à format précis
// (jeton GitHub, clé AWS…) serait signalée même marquée. Un test qui en a besoin l'obtient ici, CONSTRUITE À
// L'EXÉCUTION depuis l'expression de la règle (jamais écrite dans un fichier), avec jetonFictif/exempleFictif(regle).
// Règles = server/test/defaut.gitleaks.toml (recopie de la configuration embarquée dans gitleaks VERSION_GITLEAKS,
// scripts/regles-gitleaks.mjs) ; server/test/secrets.test.js vérifie qu'aucun fichier du dépôt ne contient de jeton
// reconnu par l'une d'elles et, si gitleaks est présent, que le fichier versionné est identique à celui du binaire et
// que chaque exemple est signalé par sa propre règle.
import { chargerRegles, creerDetecteur, exempleRegle } from '../../scripts/regles-gitleaks.mjs';

/** Seule règle laissée au marqueur du projet (valeurs fictives des tests). */
export const REGLE_MARQUEUR = 'generic-api-key';

export const REGLES_GITLEAKS = chargerRegles();
// Jetons encodés (base64, hex, percent) décodés comme gitleaks ; un commentaire gitleaks:allow ne masque rien ici.
const detecteur = creerDetecteur(REGLES_GITLEAKS, { exclues: [REGLE_MARQUEUR], commentaires: false });

/** Règles à format précis (expression régulière, hors generic-api-key) : une par format de jeton. */
export const FORMATS_JETONS = REGLES_GITLEAKS.regles
  .filter((r) => r.regex !== undefined && r.id !== REGLE_MARQUEUR)
  .map((r) => ({ regle: r.id, exemple: () => exempleFictif(r.id) }));

/** { texte, chemin, jeton } : texte (mot-clé + jeton) que la règle signale dans un fichier de ce nom. */
export function exempleFictif(regle) {
  const r = REGLES_GITLEAKS.regles.find((x) => x.id === regle);
  if (!r || r.id === REGLE_MARQUEUR || r.regex === undefined) throw new Error(`Règle gitleaks sans exemple : ${regle}`);
  const exemple = exempleRegle(r, detecteur);
  if (!exemple) throw new Error(`Aucun exemple construit pour la règle gitleaks ${regle}`);
  return exemple;
}

/** Jeton fictif reconnu par la règle gitleaks donnée, construit à l'exécution. */
export const jetonFictif = (regle) => exempleFictif(regle).jeton;

/** Règles (sans doublon) dont un jeton apparaît en littéral dans le texte (chemin relatif : règles de fichier). */
export function jetonsLitteraux(texte, chemin) {
  return [...new Set(detecteur.detecter(texte, chemin).map((t) => t.regle))];
}
