// Entrée dans l'espace enfant (story #257) : règles pures.
import { describe, expect, it } from 'vitest';
import { avatarsDEmblee, etatEntree, joueurDansListe, joueursValides, joueurValide } from '../src/logique/joueurs.js';

const LOU = { id: 'p1', surnom: 'Lou', avatarId: 'tortue' };
const MO = { id: 'p2', surnom: 'Mo', avatarId: 'chat' };

describe('Entrée dans l’espace enfant', () => {
  it('session expirée du compte de l’appareil (401 de la session ou des profils) → connexion parent', () => {
    expect(etatEntree({ session: 'deconnecte', reconnexion: true, memorises: [LOU] }).etat).toBe('connexion');
    expect(etatEntree({ session: 'connecte', refus: true }).etat).toBe('connexion');
  });

  it('story #268 : aucun compte sur l’appareil, serveur joignable → les jeux s’ouvrent (comme hors connexion)', () => {
    expect(etatEntree({ session: 'deconnecte' })).toEqual({ etat: 'entreeLibre', profils: [] });
    expect(etatEntree({ session: 'deconnecte', memorises: [LOU] }).etat).toBe('entreeLibre');
    expect(etatEntree({ session: 'indisponible' }).etat).toBe('entreeLibre');
  });

  it('story #268 : écran des avatars d’emblée si l’appareil connaît des profils ou un compte connecté', () => {
    expect(avatarsDEmblee({ memorises: [LOU] })).toBe(true);
    expect(avatarsDEmblee({ memorises: [] })).toBe(true);
    expect(avatarsDEmblee({ compte: 'c1' })).toBe(true);
    expect(avatarsDEmblee({ compte: 'c1', reconnexion: true })).toBe(false);
    expect(avatarsDEmblee({})).toBe(false);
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
