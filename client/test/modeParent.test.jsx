import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { MESSAGE_AUTRE_QUESTION } from '../src/components/ControleParental.jsx';
import { NOTE_DIZAINES } from '../src/components/TableauParent.jsx';
import { nombreEnLettres } from '../src/logique/controleParental.js';
import { CLE_NIVEAUX, CLE_TOTAUX } from '../src/services/progression.js';
import { CLE_REGLAGES, operationsActivesLocales } from '../src/services/reglages.js';
import { rendreApp } from './rendu.jsx';
import { PROFIL_TEST, cle, jouerAvecProfil } from './joueurTest.js';

// Story #258 : données de jeu du profil d'enfant actif (envoyées pour ce profil).
beforeEach(() => {
  jouerAvecProfil();
});

// Résout la question affichée (nombres en lettres) en s'appuyant sur la fonction testée ailleurs.
async function resoudre(utilisateur) {
  const enonce = screen.getByTestId('question-controle').textContent;
  const m = enonce.match(/^Combien font (.+) plus (.+) \?$/);
  const valeur = (texte) => Array.from({ length: 100 }, (_, n) => n).find((n) => nombreEnLettres(n) === texte);
  await utilisateur.type(screen.getByLabelText('Réponse'), String(valeur(m[1]) + valeur(m[2])));
  await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
}

async function ouvrirModeParent() {
  const utilisateur = userEvent.setup();
  rendreApp('/');
  await utilisateur.click(screen.getByRole('button', { name: /parents/i }));
  return utilisateur;
}

describe('Accès au mode parent', () => {
  it("le bouton « Parents » de l'accueil ouvre le contrôle parental, sans montrer les progrès", async () => {
    await ouvrirModeParent();
    expect(screen.getByRole('heading', { level: 1, name: 'Espace parent' })).toBeInTheDocument();
    expect(screen.getByTestId('question-controle').textContent).toMatch(/^Combien font [a-zéè -]+ plus [a-zéè -]+ \?$/);
    expect(screen.getByTestId('question-controle').textContent).not.toMatch(/\d/);
    expect(screen.queryByRole('list', { name: 'Progrès par opération' })).toBeNull();
  });

  it('une réponse inexacte reste bloquée et propose une autre question', async () => {
    const utilisateur = await ouvrirModeParent();
    await utilisateur.type(screen.getByLabelText('Réponse'), '7');
    await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
    expect(screen.getByRole('status')).toHaveTextContent(MESSAGE_AUTRE_QUESTION);
    expect(screen.getByLabelText('Réponse')).toHaveValue('');
    expect(screen.queryByRole('list', { name: 'Progrès par opération' })).toBeNull();
  });

  it('la bonne réponse ouvre la consultation ; la question est reposée à chaque visite', async () => {
    const utilisateur = await ouvrirModeParent();
    await resoudre(utilisateur);
    expect(screen.getByRole('list', { name: 'Progrès par opération' })).toBeInTheDocument();
    await utilisateur.click(screen.getByRole('button', { name: /accueil/i }));
    await utilisateur.click(screen.getByRole('button', { name: /parents/i }));
    expect(screen.getByTestId('question-controle')).toBeInTheDocument();
  });

  it('aucune minuterie dans le contrôle parental', async () => {
    const minuteries = [vi.spyOn(globalThis, 'setTimeout'), vi.spyOn(globalThis, 'setInterval')];
    rendreApp('/parent');
    expect(screen.getByTestId('question-controle')).toBeInTheDocument();
    // (user-event utilise des minuteries : on vérifie seulement le rendu de l'écran)
    for (const m of minuteries) {
      expect(m).not.toHaveBeenCalled();
      m.mockRestore();
    }
  });
});

describe('Consultation des progrès', () => {
  it('affiche pour chaque opération le niveau atteint et le taux de bonnes réponses', async () => {
    localStorage.setItem(cle(CLE_NIVEAUX), JSON.stringify({ addition: 3, division: 2 }));
    localStorage.setItem(cle(CLE_TOTAUX), JSON.stringify({ addition: { bonnes: 18, exercices: 25 }, division: { bonnes: 2, exercices: 5 } }));
    const utilisateur = await ouvrirModeParent();
    await resoudre(utilisateur);
    const ligne = (op) => screen.getByTestId(`parent-${op}`);
    expect(within(ligne('addition')).getByTestId('niveau')).toHaveTextContent('Niveau 3 sur 3');
    expect(within(ligne('addition')).getByTestId('taux')).toHaveTextContent('Bonnes réponses : 72 % (18 sur 25)');
    expect(within(ligne('division')).getByTestId('niveau')).toHaveTextContent('Niveau 2 sur 3');
    expect(within(ligne('division')).getByTestId('taux')).toHaveTextContent('40 %');
    expect(within(ligne('soustraction')).getByTestId('niveau')).toHaveTextContent('Niveau 1 sur 3');
    expect(within(ligne('soustraction')).getByTestId('taux')).toHaveTextContent('Pas encore pratiquée');
  });

  it('jeu « Dizaines et unités » : ligne en lecture seule avec niveau et taux, sans case à cocher', async () => {
    localStorage.setItem(cle(CLE_NIVEAUX), JSON.stringify({ dizaines: 2 }));
    localStorage.setItem(cle(CLE_TOTAUX), JSON.stringify({ dizaines: { bonnes: 9, exercices: 10 } }));
    const utilisateur = await ouvrirModeParent();
    await resoudre(utilisateur);
    const lignes = within(screen.getByRole('list', { name: 'Progrès par opération' })).getAllByRole('listitem');
    expect(lignes.map((l) => l.dataset.testid)).toEqual([
      'parent-addition',
      'parent-soustraction',
      'parent-multiplication',
      'parent-division',
      'parent-dizaines',
    ]);
    const dizaines = screen.getByTestId('parent-dizaines');
    expect(dizaines).toHaveTextContent('Dizaines et unités');
    expect(within(dizaines).getByTestId('niveau')).toHaveTextContent('Niveau 2 sur 3');
    expect(within(dizaines).getByTestId('taux')).toHaveTextContent('Bonnes réponses : 90 % (9 sur 10)');
    expect(within(dizaines).getByTestId('note')).toHaveTextContent(NOTE_DIZAINES);
    expect(within(dizaines).queryByRole('checkbox')).toBeNull();
    expect(dizaines.dataset.reglable).toBe('false');
    // Les 4 opérations gardent leur case ; les dizaines ne sont jamais envoyées dans les réglages.
    expect(within(screen.getByRole('list', { name: 'Progrès par opération' })).getAllByRole('checkbox')).toHaveLength(4);
  });
});

describe('Choix des opérations', () => {
  it("désactiver une opération la retire de l'accueil de l'enfant ; la réactiver la remet", async () => {
    const utilisateur = await ouvrirModeParent();
    await resoudre(utilisateur);
    const caseDivision = within(screen.getByTestId('parent-division')).getByRole('checkbox');
    expect(caseDivision).toBeChecked();
    await utilisateur.click(caseDivision);
    expect(caseDivision).not.toBeChecked();
    expect(operationsActivesLocales()).toEqual(['addition', 'soustraction', 'multiplication']);

    await utilisateur.click(screen.getByRole('button', { name: /accueil/i }));
    const grille = screen.getByRole('navigation', { name: 'Choisir une opération' });
    expect(within(grille).getAllByRole('button').map((b) => b.querySelector('.bouton-operation__libelle').textContent)).toEqual([
      'Addition',
      'Soustraction',
      'Multiplication',
    ]);
    expect(within(grille).queryByRole('button', { name: 'Division' })).toBeNull();

    await utilisateur.click(screen.getByRole('button', { name: /parents/i }));
    await resoudre(utilisateur);
    await utilisateur.click(within(screen.getByTestId('parent-division')).getByRole('checkbox'));
    await utilisateur.click(screen.getByRole('button', { name: /accueil/i }));
    expect(within(screen.getByRole('navigation', { name: 'Choisir une opération' })).getAllByRole('button')).toHaveLength(4);
  });

  it('la dernière opération active ne peut pas être désactivée', async () => {
    localStorage.setItem(cle(CLE_REGLAGES), JSON.stringify({ operationsActives: ['addition', 'multiplication'], le: '2026-12-01T10:00:00.000Z' }));
    const utilisateur = await ouvrirModeParent();
    await resoudre(utilisateur);
    const caseDe = (op) => within(screen.getByTestId(`parent-${op}`)).getByRole('checkbox');
    expect(caseDe('soustraction')).not.toBeChecked();
    await utilisateur.click(caseDe('addition'));
    expect(caseDe('multiplication')).toBeChecked();
    expect(caseDe('multiplication')).toBeDisabled();
    await utilisateur.click(caseDe('multiplication'));
    expect(caseDe('multiplication')).toBeChecked();
    expect(operationsActivesLocales()).toEqual(['multiplication']);
  });

  it('le choix est envoyé au serveur', async () => {
    fetch.mockImplementation(() => Promise.resolve(new Response('{}', { status: 200 })));
    const utilisateur = await ouvrirModeParent();
    await resoudre(utilisateur);
    await utilisateur.click(within(screen.getByTestId('parent-addition')).getByRole('checkbox'));
    const appel = fetch.mock.calls.find(([url, o]) => /\/reglages$/.test(url) && o?.method === 'PUT');
    expect(JSON.parse(appel[1].body)).toEqual({ operationsActives: ['soustraction', 'multiplication', 'division'], sons: true });
  });
});

describe("Accueil de l'enfant", () => {
  it("n'affiche que les opérations actives ; une opération désactivée n'est plus accessible par son adresse", () => {
    localStorage.setItem(cle(CLE_REGLAGES), JSON.stringify({ operationsActives: ['soustraction'], le: '2026-12-01T10:00:00.000Z' }));
    rendreApp('/operation/addition');
    const grille = screen.getByRole('navigation', { name: 'Choisir une opération' });
    expect(within(grille).getAllByRole('button')).toHaveLength(1);
    expect(within(grille).getByRole('button', { name: 'Soustraction' })).toBeInTheDocument();
  });

  it('suit les réglages enregistrés sur le serveur', async () => {
    fetch.mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify({ operationsActives: ['addition', 'division'], version: 1, le: '2026-12-10T10:00:00.000Z' }))),
    );
    rendreApp('/');
    const grille = screen.getByRole('navigation', { name: 'Choisir une opération' });
    expect(await within(grille).findByRole('button', { name: 'Division' })).toBeInTheDocument();
    await vi.waitFor(() => expect(within(grille).getAllByRole('button')).toHaveLength(2));
  });
});
