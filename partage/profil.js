// Identifiant du profil anonyme dérivé de la clé du profil (secret aléatoire du navigateur, en-tête X-Cle-Parent).
// Commun au client (services/progression.js : création du profil) et au serveur (app.js : réservation d'un
// profil encore libre). L'identifiant est une empreinte à sens unique de la clé : le connaître ne permet pas de
// retrouver la clé, et seul le détenteur de la clé peut réserver ce profil. Un tiers qui apprendrait l'UUID avant
// la toute première requête du navigateur ne peut donc plus se l'approprier.
// JavaScript pur et synchrone (SHA-256 ci-dessous, vérifié contre node:crypto) : aucune dépendance.

export const PREFIXE_PROFIL = 'maths-en-jouant/profil:';

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01,
  0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
  0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08,
  0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const rotd = (x, n) => (x >>> n) | (x << (32 - n));

/** SHA-256 d'une chaîne (encodée en UTF-8), en hexadécimal. */
export function sha256Hex(texte) {
  const octets = new TextEncoder().encode(texte);
  const longueur = Math.ceil((octets.length + 9) / 64) * 64;
  const bloc = new Uint8Array(longueur);
  bloc.set(octets);
  bloc[octets.length] = 0x80;
  const vue = new DataView(bloc.buffer);
  const bits = octets.length * 8;
  vue.setUint32(longueur - 8, Math.floor(bits / 0x100000000));
  vue.setUint32(longueur - 4, bits >>> 0);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  for (let debut = 0; debut < longueur; debut += 64) {
    for (let i = 0; i < 16; i++) w[i] = vue.getUint32(debut + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotd(w[i - 15], 7) ^ rotd(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotd(w[i - 2], 17) ^ rotd(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = w[i - 16] + s0 + w[i - 7] + s1;
    }
    let [a, b, c, d, e, f, g, k] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (k + (rotd(e, 6) ^ rotd(e, 11) ^ rotd(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((rotd(a, 2) ^ rotd(a, 13) ^ rotd(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      k = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    h[0] += a;
    h[1] += b;
    h[2] += c;
    h[3] += d;
    h[4] += e;
    h[5] += f;
    h[6] += g;
    h[7] += k;
  }
  return [...h].map((x) => x.toString(16).padStart(8, '0')).join('');
}

/** UUID (format v4) du profil dont `cle` est la clé : SHA-256(PREFIXE_PROFIL + cle), bits de version/variante fixés. */
export function profilDepuisCle(cle) {
  const x = sha256Hex(PREFIXE_PROFIL + cle);
  const variante = ((parseInt(x[16], 16) & 0x3) | 0x8).toString(16);
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-4${x.slice(13, 16)}-${variante}${x.slice(17, 20)}-${x.slice(20, 32)}`;
}
