import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, beforeEach } from 'vitest';
import TableauProgression from '../src/components/TableauProgression.jsx';
import { NOTIONS } from '../src/data/operations.js';
import { MESSAGE_HORS_CONNEXION } from '../src/logique/mascotte.js';
import { LIBELLES_NOTION } from '../src/logique/progression.js';
import { MESSAGE_PROGRES } from '../src/pages/Progression.jsx';
import { CLE_NIVEAUX, CLE_SERIES } from '../src/services/progression.js';
import { MOTS_NEGATIFS } from './motsNegatifs.js';
import { rendreApp } from './rendu.jsx';
import { PROFIL_TEST, cle, jouerAvecProfil } from './joueurTest.js';

// Story #258 : données de jeu du profil d'enfant actif (envoyées pour ce profil).
beforeEach(() => {
  jouerAvecProfil();
});

const ligne = (id) => screen.getByTestId(`progres-${id}`);
const etoiles = (id) => within(ligne(id)).getByRole('img', { name: /^Niveau \d sur 3$/ }).getAttribute('aria-label');
const etat = (id) => ligne(id).querySelector('.notion').dataset.etat;

describe('Composant TableauProgression', () => {
  it('affiche une ligne par notion (4 opérations + Dizaines et unités) avec son niveau en étoiles', () => {
    render(<TableauProgression niveaux={{ addition: 3, division: 2 }} series={{}} />);
    expect(within(screen.getByRole('list', { name: 'Mes progrès' })).getAllByRole('listitem')).toHaveLength(5);
    expect(within(ligne('dizaines')).getByText('Dizaines et unités')).toBeInTheDocument();
    for (const op of NOTIONS) expect(within(ligne(op.id)).getByText(op.libelle)).toBeInTheDocument();
    expect(etoiles('addition')).toBe('Niveau 3 sur 3');
    expect(etoiles('division')).toBe('Niveau 2 sur 3');
    expect(etoiles('soustraction')).toBe('Niveau 1 sur 3');
    expect(ligne('addition').querySelectorAll('.niveau__etoile--pleine')).toHaveLength(3);
  });

  it('notion acquise si la dernière série est réussie à 4 sur 5 ou plus, sinon à revoir', () => {
    render(
      <TableauProgression
        niveaux={{}}
        series={{
          addition: { niveau: 1, bonnes: 4 },
          soustraction: { niveau: 2, bonnes: 5 },
          multiplication: { niveau: 1, bonnes: 3 },
          division: { niveau: 1, bonnes: 0 },
        }}
      />,
    );
    expect(etat('addition')).toBe('acquise');
    expect(etat('soustraction')).toBe('acquise');
    expect(etat('multiplication')).toBe('a-revoir');
    expect(etat('division')).toBe('a-revoir');
    expect(within(ligne('addition')).getByText(LIBELLES_NOTION.acquise)).toBeInTheDocument();
    expect(within(ligne('division')).getByText(LIBELLES_NOTION['a-revoir'])).toBeInTheDocument();
  });

  it('opération jamais jouée : « À découvrir »', () => {
    render(<TableauProgression />);
    for (const op of NOTIONS) expect(etat(op.id)).toBe('a-decouvrir');
  });

  it('notion « Dizaines et unités » : même règle acquise / à revoir que les opérations', () => {
    const { rerender } = render(<TableauProgression series={{ dizaines: { niveau: 1, bonnes: 4 } }} />);
    expect(etat('dizaines')).toBe('acquise');
    rerender(<TableauProgression series={{ dizaines: { niveau: 2, bonnes: 3 } }} />);
    expect(etat('dizaines')).toBe('a-revoir');
    expect(within(ligne('dizaines')).getByText(LIBELLES_NOTION['a-revoir'])).toBeInTheDocument();
  });

  it('aucun classement, aucun score, aucune comparaison, aucun mot négatif', () => {
    const { container } = render(
      <TableauProgression niveaux={{ addition: 2 }} series={{ addition: { niveau: 1, bonnes: 2 } }} />,
    );
    const texte = container.textContent;
    expect(texte).not.toMatch(MOTS_NEGATIFS);
    expect(texte).not.toMatch(/class|rang|top|meilleur|premier|autres|score|points|\d\s*\/\s*5|sur 5/i);
    for (const l of [...Object.values(LIBELLES_NOTION), MESSAGE_PROGRES]) expect(l).not.toMatch(MOTS_NEGATIFS);
  });
});

describe('Page « Mes progrès »', () => {
  it("s'ouvre depuis l'accueil et revient à l'accueil", async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/');
    await utilisateur.click(screen.getByRole('button', { name: 'Mes progrès' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Mes progrès' })).toBeInTheDocument();
    // fetch hors ligne par défaut (setup.js) : Pilou rassure (story #246)
    expect(await screen.findByText(MESSAGE_HORS_CONNEXION)).toBeInTheDocument();
    await utilisateur.click(screen.getByRole('button', { name: /accueil/i }));
    expect(screen.getByRole('navigation', { name: 'Choisir une opération' })).toBeInTheDocument();
  });

  it('affiche la progression enregistrée dans le navigateur', () => {
    localStorage.setItem(cle(CLE_NIVEAUX), JSON.stringify({ multiplication: 3 }));
    localStorage.setItem(cle(CLE_SERIES), JSON.stringify({ multiplication: { niveau: 3, bonnes: 5, le: '2026-12-01T10:00:00.000Z' } }));
    rendreApp('/progression');
    expect(etoiles('multiplication')).toBe('Niveau 3 sur 3');
    expect(etat('multiplication')).toBe('acquise');
    expect(etat('addition')).toBe('a-decouvrir');
  });

  it('complète avec la progression lue sur le serveur (chemin relatif)', async () => {
    fetch.mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            niveaux: { soustraction: 2 },
            series: { soustraction: { niveau: 2, bonnes: 3, le: '2026-12-02T10:00:00.000Z' } },
          }),
          { status: 200 },
        ),
      ),
    );
    rendreApp('/progression');
    expect(await within(ligne('soustraction')).findByRole('img', { name: 'Niveau 2 sur 3' })).toBeInTheDocument();
    expect(etat('soustraction')).toBe('a-revoir');
    // 1er appel de progression (l'entrée dans l'espace enfant lit d'abord la session, story #257).
    expect(fetch.mock.calls.map(([url]) => url).find((u) => u.endsWith('/progression'))).toBe(`/api/profils/${PROFIL_TEST}/progression`);
  });

  it('ne contient ni lien externe ni champ de saisie', () => {
    const { container } = rendreApp('/progression');
    expect(container.querySelectorAll('a[href^="http"], a[href^="//"], a[target]')).toHaveLength(0);
    expect(container.querySelectorAll('input, textarea, select, form, [contenteditable]')).toHaveLength(0);
  });
});
