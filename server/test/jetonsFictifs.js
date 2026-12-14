// Jetons fictifs au format précis (règles gitleaks autres que generic-api-key).
// L'exception de .gitleaks.toml (marqueur « valeur-fictive-… ») ne vaut QUE pour la règle generic-api-key :
// une valeur reconnue par une règle à format précis (jeton GitHub, clé AWS…) serait signalée même marquée.
// Un test qui en a besoin l'obtient ici, ASSEMBLÉE À L'EXÉCUTION (jamais écrite d'un bloc dans un fichier),
// avec jetonFictif(regle). server/test/secrets.test.js vérifie qu'aucun fichier du dépôt n'en contient en
// littéral et, si gitleaks est présent, que chaque exemple est bien signalé par sa propre règle.

const assembler = (...morceaux) => morceaux.join('');
// 36 caractères alphanumériques variés (entropie suffisante pour gitleaks).
const SUITE = assembler('aB3dE5fG7h', 'J9kL1mN3pQ', '5rS7tU9vW1', 'xY3z5A');

/** Règle gitleaks → motif (repère du format, pour le contrôle sans binaire) + exemple assemblé à l'exécution. */
export const FORMATS_JETONS = [
  { regle: 'github-pat', motif: /\bgh[pousr]_[A-Za-z0-9]{36}\b/, exemple: () => assembler('gh', 'p_', SUITE) },
  { regle: 'gitlab-pat', motif: /\bglpat-[\w-]{20}\b/, exemple: () => assembler('glp', 'at-', SUITE.slice(0, 20)) },
  { regle: 'aws-access-token', motif: /\b(?:A3T[A-Z0-9]|AKIA|ASIA|ABIA|ACCA)[A-Z2-7]{16}\b/, exemple: () => assembler('AK', 'IA', 'Z7Q2X5W3R6T4YJU2') },
  { regle: 'slack-bot-token', motif: /\bxoxb-[0-9]{10,13}-[0-9]{10,13}-[A-Za-z0-9-]*/, exemple: () => assembler('xo', 'xb-', '1234567890123-1234567890123-', SUITE.slice(0, 24)) },
  { regle: 'stripe-access-token', motif: /\b(?:sk|rk)_(?:test|live|prod)_[A-Za-z0-9]{10,99}/, exemple: () => assembler('sk', '_live_', SUITE.slice(0, 24)) },
  { regle: 'npm-access-token', motif: /\bnpm_[a-z0-9]{36}\b/i, exemple: () => assembler('np', 'm_', SUITE.toLowerCase()) },
  {
    regle: 'jwt',
    motif: /\bey[A-Za-z0-9]{17,}\.ey[A-Za-z0-9/_-]{17,}\.[A-Za-z0-9/_-]{10,}/,
    exemple: () => assembler('ey', 'JhbGciOiJIUzI1NiJ9.', 'ey', 'JzdWIiOiJxNzM4MjkzIn0.', SUITE.slice(0, 32)),
  },
  {
    regle: 'private-key',
    motif: /-----BEGIN[ A-Z0-9_-]{0,100}PRIVATE KEY-----/,
    exemple: () => assembler('-----', 'BEGIN RSA PRIVATE KEY', '-----\n', SUITE.repeat(4), '\n-----', 'END RSA PRIVATE KEY', '-----'),
  },
];

/** Jeton fictif reconnu par la règle gitleaks donnée, assemblé à l'exécution. */
export function jetonFictif(regle) {
  const format = FORMATS_JETONS.find((f) => f.regle === regle);
  if (!format) throw new Error(`Règle gitleaks sans exemple : ${regle}`);
  return format.exemple();
}

/** Règles dont un jeton apparaît en littéral dans le texte (vide = rien à assembler). */
export function jetonsLitteraux(texte) {
  return FORMATS_JETONS.filter((f) => f.motif.test(texte)).map((f) => f.regle);
}
