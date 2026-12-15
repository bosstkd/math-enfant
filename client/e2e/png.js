// Lecture des captures PNG des tests navigateur (story #242) : décodage minimal (8 bits, gris/RGB/RGBA, sans
// entrelacement : ce que produisent les captures de Playwright) puis mesure de ce qui est dessiné.
// Testé par test/appareilsE2e.test.js (images fabriquées par `ecrirePng`).
import { deflateSync, inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CANAUX = { 0: 1, 2: 3, 4: 2, 6: 4 };

function paeth(a, b, c) {
  const p = a + b - c;
  const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

/** PNG → `{ largeur, hauteur, pixels }` (pixels RGBA, 4 octets par point). */
export function lirePng(fichier) {
  if (!fichier.subarray(0, 8).equals(SIGNATURE)) throw new Error('Pas une image PNG');
  let largeur = 0;
  let hauteur = 0;
  let canaux = 0;
  const morceaux = [];
  for (let i = 8; i < fichier.length; ) {
    const longueur = fichier.readUInt32BE(i);
    const type = fichier.toString('ascii', i + 4, i + 8);
    const donnees = fichier.subarray(i + 8, i + 8 + longueur);
    if (type === 'IHDR') {
      largeur = donnees.readUInt32BE(0);
      hauteur = donnees.readUInt32BE(4);
      const [profondeur, couleur, , , entrelace] = donnees.subarray(8, 13);
      canaux = CANAUX[couleur];
      if (profondeur !== 8 || !canaux || entrelace !== 0) throw new Error(`PNG non pris en charge (profondeur ${profondeur}, couleur ${couleur}, entrelacement ${entrelace})`);
    }
    if (type === 'IDAT') morceaux.push(donnees);
    if (type === 'IEND') break;
    i += 12 + longueur;
  }
  const brut = inflateSync(Buffer.concat(morceaux));
  const ligne = largeur * canaux;
  const lignes = Buffer.alloc(ligne * hauteur);
  for (let y = 0; y < hauteur; y += 1) {
    const filtre = brut[y * (ligne + 1)];
    const s = y * (ligne + 1) + 1;
    const d = y * ligne;
    const h = d - ligne; // ligne du dessus
    if (filtre > 4) throw new Error(`Filtre PNG inconnu : ${filtre}`);
    for (let x = 0; x < ligne; x += 1) {
      const a = x >= canaux ? lignes[d + x - canaux] : 0;
      const b = y > 0 ? lignes[h + x] : 0;
      let predit = 0;
      if (filtre === 1) predit = a;
      else if (filtre === 2) predit = b;
      else if (filtre === 3) predit = (a + b) >> 1;
      else if (filtre === 4) predit = paeth(a, b, x >= canaux && y > 0 ? lignes[h + x - canaux] : 0);
      lignes[d + x] = (brut[s + x] + predit) & 0xff;
    }
  }
  if (canaux === 4) return { largeur, hauteur, pixels: lignes };
  const pixels = Buffer.alloc(largeur * hauteur * 4);
  for (let p = 0, q = 0; p < largeur * hauteur; p += 1, q += canaux) {
    const gris = canaux < 3;
    pixels[p * 4] = lignes[q];
    pixels[p * 4 + 1] = gris ? lignes[q] : lignes[q + 1];
    pixels[p * 4 + 2] = gris ? lignes[q] : lignes[q + 2];
    pixels[p * 4 + 3] = canaux === 2 ? lignes[q + 1] : 255;
  }
  return { largeur, hauteur, pixels };
}

/** RGBA → PNG (filtre 0) : sert aux tests du décodeur. */
export function ecrirePng({ largeur, hauteur, pixels }) {
  const brut = Buffer.alloc((largeur * 4 + 1) * hauteur);
  for (let y = 0; y < hauteur; y += 1) pixels.copy(brut, y * (largeur * 4 + 1) + 1, y * largeur * 4, (y + 1) * largeur * 4);
  const morceau = (type, donnees) => {
    const entete = Buffer.alloc(8);
    entete.writeUInt32BE(donnees.length, 0);
    entete.write(type, 4, 'ascii');
    return Buffer.concat([entete, donnees, Buffer.alloc(4)]); // CRC non relu par lirePng
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(largeur, 0);
  ihdr.writeUInt32BE(hauteur, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([SIGNATURE, morceau('IHDR', ihdr), morceau('IDAT', deflateSync(brut)), morceau('IEND', Buffer.alloc(0))]);
}

// Écart (somme des canaux RGB) au-delà duquel un point est compté comme dessiné (lissage des bords ignoré).
export const ECART_DESSIN = 48;

/** Part des points qui s'écartent nettement de la couleur dominante (le fond) : 0 = image unie. */
export function partDessinee({ largeur, hauteur, pixels }) {
  const total = largeur * hauteur;
  if (total === 0) return 0;
  const comptes = new Map();
  for (let p = 0; p < total; p += 1) {
    const cle = pixels.readUInt32BE(p * 4);
    comptes.set(cle, (comptes.get(cle) ?? 0) + 1);
  }
  const fond = [...comptes].sort((x, y) => y[1] - x[1])[0][0];
  const [fr, fv, fb] = [(fond >>> 24) & 0xff, (fond >>> 16) & 0xff, (fond >>> 8) & 0xff];
  let dessines = 0;
  for (let p = 0; p < total; p += 1) {
    const i = p * 4;
    if (Math.abs(pixels[i] - fr) + Math.abs(pixels[i + 1] - fv) + Math.abs(pixels[i + 2] - fb) > ECART_DESSIN) dessines += 1;
  }
  return dessines / total;
}

/** Rectangle (en points de l'image) découpé dans l'image, borné à ses limites. */
export function decouper({ largeur, hauteur, pixels }, { x, y, l, h }) {
  const x0 = Math.max(0, Math.round(x));
  const y0 = Math.max(0, Math.round(y));
  const x1 = Math.min(largeur, Math.round(x + l));
  const y1 = Math.min(hauteur, Math.round(y + h));
  const lg = Math.max(0, x1 - x0);
  const ht = Math.max(0, y1 - y0);
  const sortie = Buffer.alloc(lg * ht * 4);
  for (let ligne = 0; ligne < ht; ligne += 1) pixels.copy(sortie, ligne * lg * 4, ((y0 + ligne) * largeur + x0) * 4, ((y0 + ligne) * largeur + x1) * 4);
  return { largeur: lg, hauteur: ht, pixels: sortie };
}
