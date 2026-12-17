// Entrée dans l'espace enfant (story #257) : règles pures.
import { describe, expect, it } from 'vitest';
import { etatEntree, joueurDansListe, joueursValides, joueurValide } from '../src/logique/joueurs.js';

const LOU = { id: 'p1', surnom: 'Lou', avatarId: 'tortue' };
const MO = { id: 'p2', surnom: 'Mo', avatarId: 'chat' };

describe('Entrée dans l’espace enfant', () => {
  it('parent déconnecté (401 de la session ou des profils) → connexion parent', () => {
    expect(etatEntree({ session: 'deconnecte', memorises: [LOU] }).etat).toBe('connexion');
    expect(etatEntree({ session: 'connecte', refus: true }).etat).toBe('connexion');
  });

  it('parent connecté → écran des avatars, même sans profil', () => {
    expect(etatEntree({ session: 'connecte', liste: [LOU, MO] })).toEqual({ etat: 'choixJoueur', profils: [LOU, MO] });
    expect(etatEntree({ session: 'connecte', liste: [] })).toEqual({ etat: 'choixJoueur', profils: [] });
  });

  it('serveur injoignable : profils connus sur l’appareil, sinon espace ouvert tel quel', () => {
    expect(etatEntree({ session: 'indisponible', memorises: [LOU] })).toEqual({ etat: 'choixJoueur', profils: [LOU] });
    expect(etatEntree({ session: 'connecte', liste: null, memorises: [MO] }).profils).toEqual([MO]);
    expect(etatEntree({ session: 'indisponible' }).etat).toBe('entreeLibre');
  });

  it('profils lisibles seulement (avatar connu), champs superflus retirés', () => {
    expect(joueurValide(LOU)).toBe(true);
    expect(joueurValide({ ...LOU, avatarId: 'dragon' })).toBe(false);
    expect(joueurValide(null)).toBe(false);
    expect(joueursValides([{ ...LOU, creeLe: 'x' }])).toEqual([LOU]);
    expect(joueursValides([LOU, { id: 3 }])).toBeNull();
    expect(joueursValides('x')).toBeNull();
  });

  it('profil actif supprimé par le parent → oublié', () => {
    expect(joueurDansListe(LOU, [LOU, MO])).toEqual(LOU);
    expect(joueurDansListe(LOU, [MO])).toBeNull();
    expect(joueurDansListe(null, [MO])).toBeNull();
  });
});
