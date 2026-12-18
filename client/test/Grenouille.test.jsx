// « La grenouille qui saute » : carte dans les espaces Addition et Soustraction (filtre du parent), énoncé court et
// illustré, ligne numérique touchable, sauts de la grenouille dans la correction, dès l'indice (arrivée « ? »,
// graduation touchée marquée ; animation puis saut suivant ; mouvement réduit : saut par saut), son « saut » par saut, progression de la notion de l'opération et autocollant.
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGE_AUTOCOLLANT } from '../src/components/Exercice.jsx';
import { MESSAGES_BRAVO, MESSAGES_ENCOURAGEMENT } from '../src/logique/feedback.js';
import { etapesSauts } from '../src/logique/grenouille.js';
import { MESSAGES_FIN } from '../src/logique/progression.js';
import { LIBELLE_LIGNE, MESSAGE_GRENOUILLE } from '../src/pages/Grenouille.jsx';
import { CLE_ALBUM } from '../src/services/album.js';
import { cleParties } from '../src/services/parties.js';
import { CLE_NIVEAUX, CLE_SERIES, CLE_TOTAUX } from '../src/services/progression.js';
import { CLE_REGLAGES } from '../src/services/reglages.js';
import { MOTS_NEGATIFS } from './motsNegatifs.js';
import { rendreApp } from './rendu.jsx';
import { PROFIL_TEST, cle, jouerAvecProfil } from './joueurTest.js';

// Story #258 : données de jeu du profil d'enfant actif (envoyées pour ce profil).
beforeEach(() => {
  jouerAvecProfil();
});

const appels = vi.hoisted(() => []);
vi.mock('../src/logique/progression.js', async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    etatNotion: (serie) => {
      const etat = original.etatNotion(serie);
      appels.push({ serie, etat });
      return etat;
    },
  };
});
vi.mock('../src/services/sons.js', async (original) => {
  const vrai = await original();
  return { ...vrai, jouerSon: vi.fn(), demarrerSons: vi.fn(() => () => {}) };
});
const { jouerSon } = await import('../src/services/sons.js');
const sonsJoues = () => jouerSon.mock.calls.map(([nom]) => nom);

const activer = (operations) => localStorage.setItem(cle(CLE_REGLAGES), JSON.stringify({ operationsActives: operations, version: 1 }));
const ligne = () => screen.getByRole('group', { name: LIBELLE_LIGNE });
const graduation = (n) => within(ligne()).getByRole('button', { name: String(n), exact: true });
// Calcul affiché : relu dans la partie mémorisée (clé `grenouille-<op>`).
function exerciceCourant(op = 'addition') {
  const partie = JSON.parse(localStorage.getItem(cleParties()))[`grenouille-${op}`];
  return partie.serie[partie.index];
}
const autreQue = (e) => [e.fenetre[0], e.fenetre[1]].find((v) => v !== e.resultat);

// Fin de l'animation d'un saut. jsdom n'a pas AnimationEvent : React y écoute la forme préfixée de « animationend ».
const finSaut = (el) => fireEvent(el, new Event('webkitAnimationEnd', { bubbles: true }));

function mouvementReduit(reduit) {
  window.matchMedia = vi.fn((requete) => ({
    matches: reduit && requete.includes('prefers-reduced-motion: reduce'),
    media: requete,
    addEventListener() {},
    removeEventListener() {},
  }));
}

beforeEach(() => jouerSon.mockClear());
afterEach(() => {
  delete window.matchMedia;
});

async function repondreJuste(u, op = 'addition') {
  await u.click(graduation(exerciceCourant(op).resultat));
  await u.click(screen.getByRole('button', { name: 'Suivant' }));
}

describe('Carte « La grenouille »', () => {
  it.each(['addition', 'soustraction'])('apparaît dans l’espace %s et ouvre le jeu', async (op) => {
    const u = userEvent.setup();
    rendreApp(`/operation/${op}`);
    await u.click(screen.getByRole('button', { name: /La grenouille/ }));
    expect(screen.getByRole('heading', { level: 1, name: /La grenouille/ })).toBeInTheDocument();
    expect(screen.getByText(MESSAGE_GRENOUILLE)).toBeInTheDocument();
    expect(screen.getByTestId('enonce-grenouille')).toBeInTheDocument();
  });

  it.each(['multiplication', 'division'])('absente de l’espace %s ; route redirigée vers l’accueil', (op) => {
    rendreApp(`/operation/${op}`);
    expect(screen.queryByRole('button', { name: /La grenouille/ })).toBeNull();
  });

  it('route d’une autre opération : retour à l’accueil', () => {
    rendreApp('/operation/division/grenouille');
    expect(screen.queryByTestId('enonce-grenouille')).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Choisir une opération' })).toBeInTheDocument();
  });

  it.each([
    ['addition', ['soustraction']],
    ['soustraction', ['addition']],
  ])('%s désactivée par le parent : jeu masqué, retour à l’accueil ; l’autre reste proposé', (op, actives) => {
    activer(actives);
    const rendu = rendreApp(`/operation/${op}/grenouille`);
    expect(screen.queryByTestId('enonce-grenouille')).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Choisir une opération' })).toBeInTheDocument();
    rendu.unmount();
    rendreApp(`/operation/${actives[0]}/grenouille`);
    expect(screen.getByTestId('enonce-grenouille')).toBeInTheDocument();
  });
});

describe('Énoncé et ligne numérique', () => {
  it('niveau 1 : énoncé court illustré, 11 graduations touchables de 0 à 10, grenouille sur le départ ; sans lien, champ ni chrono', () => {
    const { container } = rendreApp('/operation/addition/grenouille');
    const e = exerciceCourant();
    const consigne = screen.getByTestId('consigne-grenouille');
    expect(consigne).toHaveTextContent(`La grenouille est sur ${e.depart}. Elle fait ${e.sauts} saut`);
    expect(consigne).toHaveTextContent('en avant.');
    expect(consigne.querySelector('svg[data-dessin="grenouille"]')).not.toBeNull();
    const boutons = within(ligne()).getAllByRole('button');
    expect(boutons.map((b) => Number(b.textContent))).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(screen.getByTestId('grenouille')).toHaveAttribute('data-position', String(e.depart));
    expect(container.querySelector('a, input, iframe')).toBeNull();
    expect(container.textContent).not.toMatch(/chrono|score|points|pub|classement/i);
  });

  it('soustraction : sauts en arrière', () => {
    rendreApp('/operation/soustraction/grenouille');
    expect(screen.getByTestId('consigne-grenouille')).toHaveTextContent('en arrière.');
  });

  it.each([
    [2, 21, 0],
    [3, 21, null],
  ])('niveau %i : au plus 21 graduations', (niveau, nombre, premiere) => {
    localStorage.setItem(cle(CLE_NIVEAUX), JSON.stringify({ addition: niveau }));
    rendreApp('/operation/addition/grenouille');
    const boutons = within(ligne()).getAllByRole('button');
    expect(boutons).toHaveLength(nombre);
    if (premiere !== null) expect(Number(boutons[0].textContent)).toBe(premiere);
    const e = exerciceCourant();
    if (niveau === 3) expect(screen.getByTestId('consigne-grenouille')).toHaveTextContent(/bonds? de 10/);
    expect(boutons.map((b) => Number(b.textContent))).toContain(e.resultat);
  });
});

describe('Réponse et correction', () => {
  it('graduation juste : bravo, Pilou contente, son « bravo », puis chaque saut jusqu’à l’arrivée', async () => {
    const u = userEvent.setup();
    rendreApp('/operation/addition/grenouille');
    const e = exerciceCourant();
    await u.click(graduation(e.resultat));
    expect(MESSAGES_BRAVO.some((m) => screen.queryByText(m))).toBe(true);
    expect(screen.getByRole('region', { name: 'Correction' }).querySelector('.mascotte').dataset.expression).toBe('contente');
    expect(sonsJoues()).toContain('bravo');
    const correction = screen.getByTestId('correction-grenouille');
    const etapes = etapesSauts(e);
    // Premier saut en cours : la grenouille anime son saut vers la droite (addition).
    expect(correction).toHaveAttribute('data-fait', '1');
    const grenouille = () => within(correction).getByTestId('grenouille');
    expect(grenouille().className).toMatch(/grenouille-avant-1/);
    expect(grenouille()).toHaveAttribute('data-position', String(etapes[0]));
    // Fin de chaque animation → saut suivant.
    for (let i = 1; i < etapes.length; i += 1) {
      finSaut(grenouille());
      expect(grenouille()).toHaveAttribute('data-position', String(etapes[i]));
      expect(within(correction).getAllByTestId('arc')).toHaveLength(i + 1);
    }
    finSaut(grenouille());
    expect(correction).toHaveAttribute('data-fini', 'true');
    expect(grenouille()).toHaveAttribute('data-position', String(e.resultat));
    expect(screen.getByTestId('solution').textContent).toBe(`${e.a} + ${e.b} = ${e.resultat}`);
    // « Revoir » : les sauts recommencent depuis le départ.
    await u.click(screen.getByRole('button', { name: /Revoir/ }));
    expect(correction).toHaveAttribute('data-fait', '1');
  });

  it('graduation à revoir : encouragement, son doux ; pendant l’indice la grenouille saute déjà (arrivée « ? »), puis Solution → bonne arrivée à côté de la réponse', async () => {
    const u = userEvent.setup();
    rendreApp('/operation/soustraction/grenouille');
    const e = exerciceCourant('soustraction');
    const choix = autreQue(e);
    await u.click(graduation(choix));
    const zone = screen.getByRole('region', { name: 'Correction' });
    expect(MESSAGES_ENCOURAGEMENT.some((m) => within(zone).queryByText(m))).toBe(true);
    expect(zone.textContent).not.toMatch(MOTS_NEGATIFS);
    expect(zone.querySelector('.mascotte').dataset.expression).toBe('encourageante');
    expect(sonsJoues()).toContain('encourage');
    // Indice : la grenouille fait ses sauts (vers la gauche), un son « saut » chacun.
    const correction = screen.getByTestId('correction-grenouille');
    expect(correction).toHaveAttribute('data-solution', 'false');
    expect(correction).toHaveAttribute('data-choisie', String(choix));
    const etapes = etapesSauts(e);
    const grenouille = () => within(correction).getByTestId('grenouille');
    expect(correction).toHaveAttribute('data-fait', '1');
    expect(grenouille().className).toMatch(/grenouille-arriere-/);
    for (let i = 1; i <= etapes.length; i += 1) finSaut(grenouille());
    expect(correction).toHaveAttribute('data-fini', 'true');
    expect(grenouille()).toHaveAttribute('data-position', String(e.resultat));
    expect(within(correction).getAllByTestId('arc')).toHaveLength(etapes.length);
    expect(sonsJoues().filter((s) => s === 'saut')).toHaveLength(etapes.length);
    // … mais l’arrivée n’est jamais écrite : « ? » sur elle, nombres seulement sur le départ et la réponse touchée.
    const reperes = within(correction).getAllByTestId('graduation');
    const texte = (v) => reperes.find((r) => Number(r.dataset.valeur) === v).textContent;
    expect(texte(e.resultat)).toBe('?');
    expect(texte(e.depart)).toBe(String(e.depart));
    expect(texte(choix)).toBe(String(choix));
    expect(reperes.filter((r) => r.textContent !== '').map((r) => Number(r.dataset.valeur)).sort((a, b) => a - b)).toEqual(
      [...new Set([e.depart, choix, e.resultat])].sort((a, b) => a - b),
    );
    expect(within(correction).queryByText(String(e.resultat))).toBeNull();
    // Réponse de l’enfant marquée ; la bonne arrivée pas encore.
    expect(correction.querySelector('[data-marque="choisie"]').dataset.valeur).toBe(String(choix));
    expect(correction.querySelector('[data-marque="juste"]')).toBeNull();
    expect(zone).toHaveTextContent('vers la gauche');
    expect(screen.getByTestId('solution').textContent).toBe(`${e.a} − ${e.b} = ?`);
    expect(screen.queryByTestId('illustration')).toBeNull();
    expect(screen.queryByTestId('retenue')).toBeNull();

    await u.click(screen.getByRole('button', { name: 'Solution' }));
    const solution = screen.getByTestId('correction-grenouille');
    expect(solution).toHaveAttribute('data-solution', 'true');
    expect(within(solution).getByTestId('grenouille').className).toMatch(/grenouille-arriere-/);
    expect(Number(within(solution).getByTestId('grenouille').dataset.position)).toBeLessThan(e.depart);
    // Toutes les graduations écrites ; la réponse touchée à côté de la bonne arrivée.
    for (const r of within(solution).getAllByTestId('graduation')) expect(r.textContent).toBe(r.dataset.valeur);
    expect(solution.querySelector('[data-marque="choisie"]').dataset.valeur).toBe(String(choix));
    expect(solution.querySelector('[data-marque="juste"]').dataset.valeur).toBe(String(e.resultat));
    expect(screen.getByTestId('solution').textContent).toBe(`${e.a} − ${e.b} = ${e.resultat}`);
    expect(zone).toHaveTextContent(`arrive sur ${e.resultat}`);
  });

  it('bonne réponse : la graduation touchée est marquée « juste » ; un son « saut » par saut, jamais deux fois le même', async () => {
    const u = userEvent.setup();
    rendreApp('/operation/addition/grenouille');
    const e = exerciceCourant();
    await u.click(graduation(e.resultat));
    const correction = screen.getByTestId('correction-grenouille');
    expect(correction.querySelector('[data-marque="juste"]').dataset.valeur).toBe(String(e.resultat));
    expect(correction.querySelector('[data-marque="choisie"]')).toBeNull();
    const etapes = etapesSauts(e);
    expect(sonsJoues().filter((s) => s === 'saut')).toHaveLength(1);
    for (let i = 1; i <= etapes.length; i += 1) finSaut(within(correction).getByTestId('grenouille'));
    expect(sonsJoues().filter((s) => s === 'saut')).toHaveLength(etapes.length);
    await u.click(screen.getByRole('button', { name: /Revoir/ }));
    expect(sonsJoues().filter((s) => s === 'saut')).toHaveLength(etapes.length + 1);
  });

  it('« Réessayer » rend la ligne ; aucune limite d’essais', async () => {
    const u = userEvent.setup();
    rendreApp('/operation/addition/grenouille');
    const e = exerciceCourant();
    for (let i = 0; i < 4; i += 1) {
      await u.click(graduation(autreQue(e)));
      await u.click(screen.getByRole('button', { name: 'Réessayer' }));
    }
    await u.click(graduation(e.resultat));
    expect(MESSAGES_BRAVO.some((m) => screen.queryByText(m))).toBe(true);
  });

  it('mouvement réduit : aucune animation, la grenouille avance d’un saut à chaque « Un saut »', async () => {
    mouvementReduit(true);
    const u = userEvent.setup();
    rendreApp('/operation/addition/grenouille');
    const e = exerciceCourant();
    await u.click(graduation(e.resultat));
    const correction = screen.getByTestId('correction-grenouille');
    const grenouille = () => within(correction).getByTestId('grenouille');
    expect(grenouille()).toHaveAttribute('data-position', String(e.depart));
    expect(grenouille().className).toBe('grenouille');
    for (const [i, position] of etapesSauts(e).entries()) {
      await u.click(screen.getByRole('button', { name: /Un saut/ }));
      expect(sonsJoues().filter((s) => s === 'saut')).toHaveLength(i + 1);
      expect(grenouille()).toHaveAttribute('data-position', String(position));
      expect(grenouille().className).toBe('grenouille');
    }
    expect(screen.queryByRole('button', { name: /Un saut/ })).toBeNull();
    expect(correction).toHaveAttribute('data-fini', 'true');
  });

  it('mouvement réduit, réponse à revoir : « Un saut » dès l’indice, arrivée toujours « ? »', async () => {
    mouvementReduit(true);
    const u = userEvent.setup();
    rendreApp('/operation/addition/grenouille');
    const e = exerciceCourant();
    await u.click(graduation(autreQue(e)));
    const correction = screen.getByTestId('correction-grenouille');
    for (const position of etapesSauts(e)) {
      await u.click(screen.getByRole('button', { name: /Un saut/ }));
      expect(within(correction).getByTestId('grenouille')).toHaveAttribute('data-position', String(position));
    }
    expect(correction).toHaveAttribute('data-fini', 'true');
    expect(within(correction).queryByText(String(e.resultat))).toBeNull();
    expect(correction.querySelector(`[data-valeur="${e.resultat}"]`).textContent).toBe('?');
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
  });
});

describe('Progression et autocollant', () => {
  it('série terminée : notion « addition » (niveau, série, cumul, envoi) et autocollant ; partie effacée', async () => {
    const u = userEvent.setup();
    rendreApp('/operation/addition/grenouille');
    for (let i = 1; i <= 5; i += 1) {
      expect(screen.getByRole('list', { name: `Calcul ${i} sur 5` })).toBeInTheDocument();
      await repondreJuste(u);
    }
    expect(screen.getByText(MESSAGES_FIN.monte)).toBeInTheDocument();
    expect(screen.getByTestId('autocollant-gagne')).toHaveTextContent(MESSAGE_AUTOCOLLANT);
    expect(sonsJoues()).toContain('fanfare');
    expect(Object.values(JSON.parse(localStorage.getItem(cle(CLE_ALBUM))))).toEqual([1]);
    expect(JSON.parse(localStorage.getItem(cle(CLE_NIVEAUX))).addition).toBe(2);
    const series = JSON.parse(localStorage.getItem(cle(CLE_SERIES)));
    expect(series.addition).toMatchObject({ niveau: 1, bonnes: 5 });
    expect(series).not.toHaveProperty('grenouille');
    expect(JSON.parse(localStorage.getItem(cle(CLE_TOTAUX))).addition).toEqual({ bonnes: 5, exercices: 5 });
    const put = fetch.mock.calls.find(([, o]) => o?.method === 'PUT');
    expect(put[0]).toBe(`/api/profils/${PROFIL_TEST}/progression/addition`);
    expect(JSON.parse(localStorage.getItem(cleParties()) ?? '{}')).not.toHaveProperty('grenouille-addition');
  });

  it('3 sur 5 en soustraction : notion « à revoir » par la règle partagée, autocollant quand même', async () => {
    const u = userEvent.setup();
    const jeu = rendreApp('/operation/soustraction/grenouille');
    for (let i = 1; i <= 5; i += 1) {
      if (i <= 2) {
        await u.click(graduation(autreQue(exerciceCourant('soustraction'))));
        await u.click(screen.getByRole('button', { name: 'Solution' }));
        await u.click(screen.getByRole('button', { name: 'Suivant' }));
      } else {
        await repondreJuste(u, 'soustraction');
      }
    }
    expect(screen.getByTestId('autocollant-gagne')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(cle(CLE_NIVEAUX)) ?? '{}').soustraction ?? 1).toBe(1);
    jeu.unmount();
    appels.length = 0;
    rendreApp('/progression');
    const ligneProgres = await screen.findByTestId('progres-soustraction');
    expect(ligneProgres.querySelector('.notion').dataset.etat).toBe('a-revoir');
    expect(appels.some(({ serie, etat }) => serie?.bonnes === 3 && etat === 'a-revoir')).toBe(true);
    expect(screen.queryByTestId('progres-grenouille')).toBeNull();
  });

  it('série quittée : reprise au même calcul (partie « grenouille-addition »), rien d’enregistré avant la fin', async () => {
    const u = userEvent.setup();
    const premiere = rendreApp('/operation/addition/grenouille');
    await repondreJuste(u);
    const consigne = screen.getByTestId('consigne-grenouille').textContent;
    premiere.unmount();
    expect(localStorage.getItem(cle(CLE_SERIES))).toBeNull();
    rendreApp('/operation/addition/grenouille');
    expect(screen.getByRole('list', { name: 'Calcul 2 sur 5' })).toBeInTheDocument();
    expect(screen.getByTestId('consigne-grenouille').textContent).toBe(consigne);
  });
});
