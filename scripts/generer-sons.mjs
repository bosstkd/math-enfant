#!/usr/bin/env node
// Fabrique les 8 sons de l'espace enfant (story #231) par synthèse, sans aucune ressource externe :
// sons originaux, donc libres de droits, et reproductibles à l'octet près (hasard à graine fixe).
// Format « compressé » au plus simple lisible partout (Safari iOS, Chrome Android, Firefox) : WAV PCM mono
// 16 bits à 16 kHz, durées courtes (< 1,5 s), fondu d'entrée et de sortie, crête à 60 % pour rester doux.
// Usage : node scripts/generer-sons.mjs [dossier]   (défaut : client/src/assets/sons)
// Testé par client/test/sons.test.js (fichiers versionnés identiques à ceux de ce script, durées, format).
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const FREQUENCE = 16000;
export const DUREE_MAX = 1.5;
const CRETE = 0.6;

// Hasard à graine fixe (Mulberry32) : bruit identique à chaque génération.
function hasard(graine) {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const note = (demiTons) => 440 * 2 ** (demiTons / 12); // 0 = la 440 Hz
const DO5 = note(3);
const MI5 = note(7);
const SOL5 = note(10);
const DO6 = note(15);
const SOL4 = note(-2);
const MI4 = note(-5);

// Ajoute une note : partiels [{rapport, gain}], attaque, décroissance exponentielle (s), vibrato éventuel.
function ajouterNote(t, { debut, duree, frequence, partiels = [{ rapport: 1, gain: 1 }], attaque = 0.005, decroissance = 0.3, gain = 1, glisse = 0, vibrato = null }) {
  const d = Math.floor(debut * FREQUENCE);
  const n = Math.floor(duree * FREQUENCE);
  let phase = 0;
  for (let i = 0; i < n && d + i < t.length; i++) {
    const s = i / FREQUENCE;
    const f = frequence * (1 + glisse * (s / duree)) * (vibrato ? 1 + vibrato.ampleur * Math.sin(2 * Math.PI * vibrato.frequence * s) : 1);
    phase += (2 * Math.PI * f) / FREQUENCE;
    const enveloppe = Math.min(1, s / attaque) * Math.exp(-s / decroissance) * Math.min(1, (n - i) / (0.01 * FREQUENCE));
    let v = 0;
    for (const p of partiels) v += p.gain * Math.sin(phase * p.rapport);
    t[d + i] += gain * enveloppe * v;
  }
}

// Bruit filtré (passe-bas simple) bref : toucher, tiroir.
function ajouterBruit(t, { debut, duree, gain = 1, lissage = 0.5, decroissance = 0.02, graine = 1 }) {
  const alea = hasard(graine);
  const d = Math.floor(debut * FREQUENCE);
  const n = Math.floor(duree * FREQUENCE);
  let precedent = 0;
  for (let i = 0; i < n && d + i < t.length; i++) {
    const s = i / FREQUENCE;
    precedent = lissage * precedent + (1 - lissage) * (alea() * 2 - 1);
    t[d + i] += gain * precedent * Math.exp(-s / decroissance);
  }
}

const DOUX = [
  { rapport: 1, gain: 1 },
  { rapport: 2, gain: 0.25 },
];
const CLOCHE = [
  { rapport: 1, gain: 1 },
  { rapport: 2.76, gain: 0.35 },
  { rapport: 5.4, gain: 0.12 },
];

// Clochettes de la célébration de Pilou (story #238 : confettis d'une bonne réponse ou d'un autocollant gagné) :
// pluie de petites clochettes aiguës do-mi-sol-do-sol, 0,6 s. Story #242 : jouées seules, elles se superposaient
// au son de la réponse (deux sons au même instant) ; elles sont désormais FUSIONNÉES dans `bravo`, `caisse` et
// `fanfare` (champ `clochettes` = début en secondes), un seul son par événement. Partiels sous la fréquence de
// Nyquist (8 kHz) : aucun repli aigu parasite.
export const DUREE_CLOCHETTES = 0.6;
export const FREQUENCES_CLOCHETTES = [note(27), note(31), note(34), note(39), note(34)];
export const partielsSousNyquist = (partiels, frequence) => partiels.filter((p) => p.rapport * frequence < FREQUENCE / 2);
export function ajouterClochettes(t, debut, gain = 0.45) {
  FREQUENCES_CLOCHETTES.forEach((frequence, i) =>
    ajouterNote(t, {
      debut: debut + i * 0.07,
      duree: DUREE_CLOCHETTES - i * 0.07,
      frequence,
      partiels: partielsSousNyquist(CLOCHE, frequence),
      attaque: 0.002,
      decroissance: 0.09,
      gain,
    }),
  );
}

const CUIVRE = [
  { rapport: 1, gain: 1 },
  { rapport: 2, gain: 0.5 },
  { rapport: 3, gain: 0.3 },
  { rapport: 4, gain: 0.15 },
];

// Recettes : durée totale (s) + dessin du son. Aucune forme carrée ni dent de scie, aucune note grave
// tenue : rien qui rappelle un buzzer.
export const RECETTES = {
  // Bonne réponse : arpège montant joyeux do-mi-sol-do, puis les clochettes des confettis (fusionnées).
  bravo: {
    duree: 0.85,
    clochettes: 0.25,
    dessiner: (t) => {
      [DO5, MI5, SOL5, DO6].forEach((frequence, i) =>
        ajouterNote(t, { debut: i * 0.09, duree: 0.75 - i * 0.09, frequence, partiels: DOUX, decroissance: 0.22, gain: i === 3 ? 0.9 : 0.6 }),
      );
    },
  },
  // Réponse à revoir : deux petites bulles douces qui montent (« on essaie encore ? »), volume réduit.
  encourage: {
    duree: 0.5,
    dessiner: (t) => {
      ajouterNote(t, { debut: 0, duree: 0.22, frequence: MI4 * 1.5, attaque: 0.02, decroissance: 0.12, glisse: 0.15, gain: 0.5 });
      ajouterNote(t, { debut: 0.2, duree: 0.3, frequence: SOL4 * 1.5, attaque: 0.02, decroissance: 0.14, glisse: 0.15, gain: 0.5 });
    },
  },
  // Toucher d'un bouton : petit « toc » de bois très bref.
  clic: {
    duree: 0.06,
    dessiner: (t) => {
      ajouterNote(t, { debut: 0, duree: 0.06, frequence: 1400, attaque: 0.001, decroissance: 0.012, gain: 0.7 });
      ajouterBruit(t, { debut: 0, duree: 0.03, gain: 0.25, lissage: 0.3, decroissance: 0.005, graine: 7 });
    },
  },
  // Pièce qui tombe : tintement métallique et deux petits rebonds.
  piece: {
    duree: 0.45,
    dessiner: (t) => {
      ajouterNote(t, { debut: 0, duree: 0.3, frequence: 2100, partiels: CLOCHE, attaque: 0.001, decroissance: 0.07, gain: 0.7 });
      ajouterNote(t, { debut: 0.13, duree: 0.2, frequence: 2150, partiels: CLOCHE, attaque: 0.001, decroissance: 0.04, gain: 0.4 });
      ajouterNote(t, { debut: 0.22, duree: 0.2, frequence: 2200, partiels: CLOCHE, attaque: 0.001, decroissance: 0.03, gain: 0.25 });
    },
  },
  // Tiroir-caisse : tiroir qui glisse puis « ding » clair à deux cloches, puis les clochettes des confettis.
  caisse: {
    duree: 1.0,
    clochettes: 0.4,
    dessiner: (t) => {
      ajouterBruit(t, { debut: 0, duree: 0.12, gain: 0.5, lissage: 0.7, decroissance: 0.05, graine: 3 });
      ajouterNote(t, { debut: 0.1, duree: 0.8, frequence: note(14), partiels: CLOCHE, attaque: 0.002, decroissance: 0.25, gain: 0.6 });
      ajouterNote(t, { debut: 0.16, duree: 0.74, frequence: note(19), partiels: CLOCHE, attaque: 0.002, decroissance: 0.25, gain: 0.5 });
    },
  },
  // Autocollant gagné : petite fanfare de cuivres sol-do-mi-sol, la dernière tenue, sous les clochettes des confettis.
  fanfare: {
    duree: 1.3,
    clochettes: 0.56,
    dessiner: (t) => {
      const notes = [SOL4, DO5, MI5, SOL5];
      notes.forEach((frequence, i) => {
        const derniere = i === notes.length - 1;
        ajouterNote(t, {
          debut: i * 0.14,
          duree: derniere ? 1.3 - i * 0.14 : 0.16,
          frequence,
          partiels: CUIVRE,
          attaque: 0.02,
          decroissance: derniere ? 0.5 : 0.2,
          gain: 0.35,
          vibrato: derniere ? { frequence: 6, ampleur: 0.006 } : null,
        });
      });
    },
  },
  // Saut de la grenouille (story #243) : « boing » rond et bref qui monte puis retombe, sans note tenue.
  saut: {
    duree: 0.35,
    dessiner: (t) => {
      ajouterNote(t, { debut: 0, duree: 0.18, frequence: 330, partiels: DOUX, attaque: 0.004, decroissance: 0.12, glisse: 0.9, gain: 0.7 });
      ajouterNote(t, { debut: 0.17, duree: 0.18, frequence: 620, partiels: DOUX, attaque: 0.004, decroissance: 0.07, glisse: -0.35, gain: 0.45 });
    },
  },
  // Pilou réagit : « hou-hou » de hibou, rond et amical.
  mascotte: {
    duree: 0.7,
    dessiner: (t) => {
      ajouterNote(t, { debut: 0, duree: 0.28, frequence: 520, partiels: DOUX, attaque: 0.04, decroissance: 0.25, glisse: -0.08, gain: 0.7 });
      ajouterNote(t, { debut: 0.32, duree: 0.38, frequence: 600, partiels: DOUX, attaque: 0.04, decroissance: 0.3, glisse: -0.1, gain: 0.7, vibrato: { frequence: 7, ampleur: 0.01 } });
    },
  },
};

export const NOMS_SONS = Object.keys(RECETTES);

// Sons qui portent les clochettes de la célébration (un seul son par événement fêté).
export const SONS_AVEC_CLOCHETTES = NOMS_SONS.filter((nom) => RECETTES[nom].clochettes !== undefined);

// Échantillons du son (Float64Array), normalisés à CRETE.
export function echantillons(nom) {
  const recette = RECETTES[nom];
  if (!recette) throw new Error(`Son inconnu : ${nom}`);
  const t = new Float64Array(Math.round(recette.duree * FREQUENCE));
  recette.dessiner(t);
  if (recette.clochettes !== undefined) ajouterClochettes(t, recette.clochettes);
  const max = t.reduce((m, v) => Math.max(m, Math.abs(v)), 0) || 1;
  return t.map((v) => (v / max) * CRETE);
}

// Fichier WAV PCM 16 bits mono.
export function genererWav(nom) {
  const t = echantillons(nom);
  const donnees = t.length * 2;
  const b = Buffer.alloc(44 + donnees);
  b.write('RIFF', 0, 'ascii');
  b.writeUInt32LE(36 + donnees, 4);
  b.write('WAVE', 8, 'ascii');
  b.write('fmt ', 12, 'ascii');
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); // PCM
  b.writeUInt16LE(1, 22); // mono
  b.writeUInt32LE(FREQUENCE, 24);
  b.writeUInt32LE(FREQUENCE * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36, 'ascii');
  b.writeUInt32LE(donnees, 40);
  t.forEach((v, i) => b.writeInt16LE(Math.round(v * 32767), 44 + i * 2));
  return b;
}

// Lecture de l'en-tête d'un WAV (contrôle des fichiers versionnés).
export function lireWav(b) {
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') throw new Error('Pas un fichier WAV');
  const format = b.readUInt16LE(20);
  const canaux = b.readUInt16LE(22);
  const frequence = b.readUInt32LE(24);
  const bits = b.readUInt16LE(34);
  const octets = b.readUInt32LE(40);
  let crete = 0;
  for (let i = 44; i + 1 < 44 + octets; i += 2) crete = Math.max(crete, Math.abs(b.readInt16LE(i)) / 32767);
  return { format, canaux, frequence, bits, duree: octets / (frequence * canaux * (bits / 8)), crete };
}

export const DOSSIER_SONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'client', 'src', 'assets', 'sons');

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dossier = process.argv[2] ?? DOSSIER_SONS;
  mkdirSync(dossier, { recursive: true });
  for (const nom of NOMS_SONS) {
    const wav = genererWav(nom);
    writeFileSync(join(dossier, `${nom}.wav`), wav);
    console.log(`${nom}.wav : ${lireWav(wav).duree.toFixed(2)} s, ${wav.length} octets`);
  }
}
