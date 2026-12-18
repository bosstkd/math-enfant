import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import Partage from '../src/components/Partage.jsx';
import PorteMonnaie from '../src/components/PorteMonnaie.jsx';
import { MESSAGES_BRAVO, MESSAGES_ENCOURAGEMENT } from '../src/logique/feedback.js';
import { MESSAGES_FIN } from '../src/logique/progression.js';
import { MESSAGES_BOUTIQUE } from '../src/pages/Boutique.jsx';
import { CLE_NIVEAUX, CLE_SERIES, CLE_TOTAUX } from '../src/services/progression.js';
import { cleParties } from '../src/services/parties.js';
import { CLE_REGLAGES } from '../src/services/reglages.js';
import { MOTS_NEGATIFS } from './motsNegatifs.js';
import { rendreApp } from './rendu.jsx';
import { PROFIL_TEST, cle, jouerAvecProfil } from './joueurTest.js';

// Story #258 : données de jeu du profil d'enfant actif (envoyées pour ce profil).
beforeEach(() => {
  jouerAvecProfil();
});

const echapper = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const plateau = () => within(screen.getByTestId('plateau')).queryAllByRole('button');
const nombre = (el) => Number(el.textContent.match(/\d+/)[0]);

// Montant attendu d'après l'écran : total du panier (addition) ou monnaie à rendre (soustraction).
function attendu() {
  const prix = screen.getAllByTestId('prix').map(nombre);
  const total = prix.reduce((s, p) => s + p, 0);
  const paye = screen.queryByTestId('paye');
  return paye ? nombre(paye) - total : total;
}

// Compose un montant avec le moins de pièces et billets possible.
async function composer(utilisateur, montant) {
  let reste = montant;
  for (const v of [50, 20, 10, 5, 2, 1]) {
    while (reste >= v) {
      await utilisateur.click(screen.getByRole('button', { name: `Poser ${v} €` }));
      reste -= v;
    }
  }
}

const activer = (operations) => localStorage.setItem(cle(CLE_REGLAGES), JSON.stringify({ operationsActives: operations, version: 1 }));

// Division : somme à partager (d'après les parts du tas) et nombre d'enfants.
function partage() {
  const parts = within(screen.getByTestId('tas')).getAllByRole('button');
  const total = parts.reduce((s, b) => s + Number(b.dataset.valeur), 0);
  const enfants = screen.getAllByTestId('enfant').length;
  return { parts, total, enfants, chacun: total / enfants };
}

// Bouton de réponse « n » ou « n € ».
const reponse = (n) => screen.getByRole('button', { name: new RegExp(`^${n}( €)?$`) });

describe('Carte « Petite boutique »', () => {
  it.each(['addition', 'soustraction', 'multiplication', 'division'])('%s : la carte ouvre le jeu', async (op) => {
    const utilisateur = userEvent.setup();
    rendreApp(`/operation/${op}`);
    await utilisateur.click(screen.getByRole('button', { name: /Petite boutique/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'Petite boutique' })).toBeInTheDocument();
    expect(screen.getByText(MESSAGES_BOUTIQUE[op])).toBeInTheDocument();
  });

  it.each(['multiplication', 'division'])('%s désactivée par le parent : ni carte ni jeu', (op) => {
    activer(['addition']);
    rendreApp(`/operation/${op}/boutique`);
    expect(screen.queryByRole('heading', { name: 'Petite boutique' })).toBeNull();
    expect(screen.getByRole('button', { name: /Addition/ })).toBeInTheDocument();
  });

  it.each(['multiplication', 'division'])('%s activée : la carte est proposée', (op) => {
    activer([op]);
    rendreApp(`/operation/${op}`);
    expect(screen.getByRole('button', { name: /Petite boutique/ })).toBeInTheDocument();
  });

  it('opération désactivée par le parent : ni espace ni boutique', () => {
    activer(['soustraction']);
    rendreApp('/operation/addition/boutique');
    expect(screen.queryByRole('heading', { name: 'Petite boutique' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Addition/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Soustraction/ })).toBeInTheDocument();
  });

  it('opération activée : la boutique de la soustraction reste disponible', () => {
    activer(['soustraction']);
    rendreApp('/operation/soustraction');
    expect(screen.getByRole('button', { name: /Petite boutique/ })).toBeInTheDocument();
  });
});

describe('Porte-monnaie', () => {
  function Banc({ onChange }) {
    const [valeurs, setValeurs] = useState([]);
    return (
      <PorteMonnaie
        valeurs={valeurs}
        onChange={(v) => {
          setValeurs(v);
          onChange(v);
        }}
      />
    );
  }

  it('toucher pose l’argent, toucher une pièce posée la retire ; total jamais affiché', async () => {
    const utilisateur = userEvent.setup();
    const onChange = vi.fn();
    const { container } = render(<Banc onChange={onChange} />);
    const reserve = within(screen.getByRole('group', { name: 'Porte-monnaie' })).getAllByRole('button');
    expect(reserve.map((b) => b.getAttribute('aria-label'))).toEqual(['Poser 1 €', 'Poser 2 €', 'Poser 5 €', 'Poser 10 €', 'Poser 20 €', 'Poser 50 €']);
    expect(container.querySelectorAll('.argent--piece')).toHaveLength(2);
    expect(container.querySelectorAll('.argent--billet')).toHaveLength(4);

    await utilisateur.click(screen.getByRole('button', { name: 'Poser 2 €' }));
    await utilisateur.click(screen.getByRole('button', { name: 'Poser 20 €' }));
    await utilisateur.click(screen.getByRole('button', { name: 'Poser 2 €' }));
    expect(onChange).toHaveBeenLastCalledWith([2, 20, 2]);
    expect(plateau()).toHaveLength(3);
    expect(screen.getByTestId('plateau').textContent).not.toMatch(/24/);

    await utilisateur.click(screen.getAllByRole('button', { name: 'Retirer 2 €' })[0]);
    expect(onChange).toHaveBeenLastCalledWith([20, 2]);
    expect(plateau()).toHaveLength(2);
  });
});

describe('Petite boutique — validation', () => {
  it('décor, bandeau « Argent pour jouer » avec illustration, articles illustrés ; aucun lien ni champ', () => {
    const { container } = rendreApp('/operation/addition/boutique');
    expect(screen.getByTestId('argent-pour-jouer')).toHaveTextContent('Argent pour jouer');
    expect(within(screen.getByTestId('argent-pour-jouer')).getByRole('img', { name: 'Pièce pour jouer' })).toBeInTheDocument();
    const articles = within(screen.getByRole('list', { name: 'Panier' })).getAllByRole('listitem');
    expect(articles.length === 2 || articles.length === 3).toBe(true);
    for (const a of articles) {
      expect(within(a).getByRole('img')).toBeInTheDocument();
      expect(within(a).getByTestId('prix').textContent).toMatch(/^\d+ €$/);
    }
    expect(container.querySelector('a, input, iframe')).toBeNull();
    expect(container.textContent).not.toMatch(/achet|acheter|pub|chrono|score|points/i);
    expect(screen.getByRole('button', { name: 'Valider' })).toHaveClass('bouton-valider');
  });

  it('addition : bon total composé → message de bravo', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/operation/addition/boutique');
    await composer(utilisateur, attendu());
    await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
    const correction = screen.getByRole('region', { name: 'Correction' });
    expect(MESSAGES_BRAVO.some((m) => within(correction).queryByText(m))).toBe(true);
    expect(screen.getByRole('button', { name: 'Suivant' })).toBeInTheDocument();
  });

  it('soustraction : monnaie à revoir → encouragement et indice, puis solution expliquée', async () => {
    const utilisateur = userEvent.setup();
    const { container } = rendreApp('/operation/soustraction/boutique');
    const monnaie = attendu();
    expect(monnaie).toBeGreaterThanOrEqual(0);
    await composer(utilisateur, monnaie + 1);
    await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
    const correction = screen.getByRole('region', { name: 'Correction' });
    expect(MESSAGES_ENCOURAGEMENT.some((m) => within(correction).queryByText(m))).toBe(true);
    expect(screen.getByTestId('solution').textContent).toMatch(/^\d+ − \d+ = \?$/);
    expect(container.textContent).not.toMatch(MOTS_NEGATIFS);

    await utilisateur.click(screen.getByRole('button', { name: 'Solution' }));
    expect(screen.getByTestId('solution').textContent).toMatch(new RegExp(`= ${echapper(String(monnaie))}$`));
    expect(screen.getByText(new RegExp(`il (en )?reste ${monnaie}\\.`))).toBeInTheDocument();
  });

  it('« Réessayer » revient au même achat avec l’argent posé conservé pour corriger ; « Suivant » vide le plateau', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/operation/addition/boutique');
    const panier = screen.getByRole('list', { name: 'Panier' }).textContent;
    await utilisateur.click(screen.getByRole('button', { name: 'Poser 1 €' }));
    await composer(utilisateur, attendu());
    const poses = plateau().map((b) => b.getAttribute('aria-label'));
    await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
    await utilisateur.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(screen.getByRole('list', { name: 'Panier' }).textContent).toBe(panier);
    expect(plateau().map((b) => b.getAttribute('aria-label'))).toEqual(poses);
    // Correction : retirer l'euro en trop suffit.
    await utilisateur.click(within(screen.getByTestId('plateau')).getAllByRole('button', { name: 'Retirer 1 €' })[0]);
    await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
    const correction = screen.getByRole('region', { name: 'Correction' });
    expect(MESSAGES_BRAVO.some((m) => within(correction).queryByText(m))).toBe(true);
    await utilisateur.click(screen.getByRole('button', { name: 'Suivant' }));
    expect(plateau()).toHaveLength(0);
  });

  it('partie quittée avant la fin : reprise au même achat au retour, puis enregistrée une seule fois en fin de série', async () => {
    const utilisateur = userEvent.setup();
    const premiere = rendreApp('/operation/addition/boutique');
    for (let i = 1; i <= 2; i += 1) {
      await composer(utilisateur, attendu());
      await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
      await utilisateur.click(screen.getByRole('button', { name: 'Suivant' }));
    }
    await utilisateur.click(screen.getByRole('button', { name: 'Poser 2 €' }));
    const panier = screen.getByRole('list', { name: 'Panier' }).textContent;
    premiere.unmount();
    expect(localStorage.getItem(cle(CLE_SERIES))).toBeNull();
    expect(fetch.mock.calls.some(([, o]) => o?.method === 'PUT')).toBe(false);

    rendreApp('/operation/addition/boutique');
    expect(screen.getByRole('list', { name: 'Calcul 3 sur 5' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Panier' }).textContent).toBe(panier);
    expect(plateau().map((b) => b.getAttribute('aria-label'))).toEqual(['Retirer 2 €']);
    await utilisateur.click(plateau()[0]);
    for (let i = 3; i <= 5; i += 1) {
      await composer(utilisateur, attendu());
      await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
      await utilisateur.click(screen.getByRole('button', { name: 'Suivant' }));
    }
    expect(screen.getByText(MESSAGES_FIN.monte)).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(cle(CLE_SERIES))).addition).toMatchObject({ niveau: 1, bonnes: 5 });
    expect(JSON.parse(localStorage.getItem(cle(CLE_TOTAUX))).addition).toEqual({ bonnes: 5, exercices: 5 });
    expect(JSON.parse(localStorage.getItem(cleParties()) ?? '{}')).not.toHaveProperty('boutique-addition');
  });

  it('partie gardée à un autre niveau ou illisible : nouvelle série', () => {
    localStorage.setItem(cleParties(), JSON.stringify({ 'boutique-addition': { niveau: 2, serie: [], index: 3, premiers: [] } }));
    rendreApp('/operation/addition/boutique');
    expect(screen.getByRole('list', { name: 'Calcul 1 sur 5' })).toBeInTheDocument();
  });

  it('série de 5 achats réussis : niveau 2, progression de l’addition enregistrée', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/operation/addition/boutique');
    expect(screen.getByRole('img', { name: 'Niveau 1 sur 3' })).toBeInTheDocument();
    for (let i = 1; i <= 5; i += 1) {
      expect(screen.getByRole('list', { name: `Calcul ${i} sur 5` })).toBeInTheDocument();
      await composer(utilisateur, attendu());
      await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
      await utilisateur.click(screen.getByRole('button', { name: 'Suivant' }));
    }
    expect(screen.getByText(MESSAGES_FIN.monte)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Niveau 2 sur 3' })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(cle(CLE_NIVEAUX))).addition).toBe(2);
    expect(JSON.parse(localStorage.getItem(cle(CLE_SERIES))).addition).toMatchObject({ niveau: 1, bonnes: 5 });
    expect(JSON.parse(localStorage.getItem(cle(CLE_TOTAUX))).addition).toEqual({ bonnes: 5, exercices: 5 });
    const put = fetch.mock.calls.find(([, o]) => o?.method === 'PUT');
    expect(put[0]).toBe(`/api/profils/${PROFIL_TEST}/progression/addition`);
    expect(JSON.parse(put[1].body)).toMatchObject({ niveau: 2, serie: { niveau: 1, bonnes: 5 } });

    // Série suivante au niveau 2 : total au-delà de 20 €, toujours ≤ 100 €.
    await utilisateur.click(screen.getByRole('button', { name: 'Continuer' }));
    expect(attendu()).toBeGreaterThan(20);
    expect(attendu()).toBeLessThanOrEqual(100);
  });

  it('niveau 1 : tous les montants affichés ≤ 20 € ; niveau 3 : ≤ 100 €', () => {
    const { unmount } = rendreApp('/operation/soustraction/boutique');
    for (const p of screen.getAllByTestId('prix')) expect(nombre(p)).toBeLessThanOrEqual(20);
    expect(nombre(screen.getByTestId('paye'))).toBeLessThanOrEqual(20);
    unmount();
    localStorage.setItem(cle(CLE_NIVEAUX), JSON.stringify({ soustraction: 3 }));
    rendreApp('/operation/soustraction/boutique');
    expect(nombre(screen.getByTestId('paye'))).toBeLessThanOrEqual(100);
    expect(attendu()).toBeGreaterThanOrEqual(0);
  });

  it('le bouton retour ramène à l’espace de l’opération', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/operation/soustraction/boutique');
    await utilisateur.click(screen.getByRole('button', { name: /Soustraction/ }));
    expect(screen.getByTestId('enonce')).toBeInTheDocument();
  });
});

describe('Petite boutique — multiplication', () => {
  it('N fois le même article dans le panier, même décor et même porte-monnaie', () => {
    const { container } = rendreApp('/operation/multiplication/boutique');
    expect(screen.getByTestId('argent-pour-jouer')).toBeInTheDocument();
    const articles = within(screen.getByRole('list', { name: 'Panier' })).getAllByRole('listitem');
    expect(articles.length).toBeGreaterThanOrEqual(2);
    expect(new Set(articles.map((a) => a.dataset.testid)).size).toBe(1);
    expect(new Set(screen.getAllByTestId('prix').map((p) => p.textContent)).size).toBe(1);
    expect(screen.getByRole('group', { name: 'Porte-monnaie' })).toBeInTheDocument();
    expect(attendu()).toBeLessThanOrEqual(20);
    expect(container.querySelector('a, input, iframe')).toBeNull();
  });

  it('total à revoir → indice (ajouter le prix plusieurs fois), puis addition répétée', async () => {
    const utilisateur = userEvent.setup();
    const { container } = rendreApp('/operation/multiplication/boutique');
    const total = attendu();
    const quantite = screen.getAllByTestId('prix').length;
    const prix = total / quantite;
    await composer(utilisateur, total + 1);
    await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
    const correction = screen.getByRole('region', { name: 'Correction' });
    expect(MESSAGES_ENCOURAGEMENT.some((m) => within(correction).queryByText(m))).toBe(true);
    expect(screen.getByText(`Ajoute ${prix} € ${quantite} fois !`)).toBeInTheDocument();
    expect(screen.getByTestId('solution')).toHaveTextContent(`${quantite} × ${prix} = ?`);
    expect(screen.getAllByTestId('groupe')).toHaveLength(quantite);
    expect(container.textContent).not.toMatch(MOTS_NEGATIFS);
    await utilisateur.click(screen.getByRole('button', { name: 'Solution' }));
    expect(screen.getByText(`${Array(quantite).fill(prix).join(' + ')} = ${total} €.`)).toBeInTheDocument();
    expect(screen.getByTestId('solution')).toHaveTextContent(`${quantite} × ${prix} = ${total}`);
  });

  it('série de 5 achats réussis : niveau 2 de la multiplication enregistré', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/operation/multiplication/boutique');
    for (let i = 1; i <= 5; i += 1) {
      await composer(utilisateur, attendu());
      await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
      const correction = screen.getByRole('region', { name: 'Correction' });
      expect(MESSAGES_BRAVO.some((m) => within(correction).queryByText(m))).toBe(true);
      await utilisateur.click(screen.getByRole('button', { name: 'Suivant' }));
    }
    expect(screen.getByText(MESSAGES_FIN.monte)).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(cle(CLE_NIVEAUX))).multiplication).toBe(2);
    expect(JSON.parse(localStorage.getItem(cle(CLE_TOTAUX))).multiplication).toEqual({ bonnes: 5, exercices: 5 });
    await utilisateur.click(screen.getByRole('button', { name: 'Continuer' }));
    expect(attendu()).toBeGreaterThan(20);
    expect(attendu()).toBeLessThanOrEqual(100);
  });
});

describe('Petite boutique — division (partage)', () => {
  it('2 à 5 enfants illustrés, un tas de parts, 3 réponses ; total ≤ 20 au niveau 1', () => {
    const { container } = rendreApp('/operation/division/boutique');
    expect(screen.getByText(MESSAGES_BOUTIQUE.division)).toBeInTheDocument();
    const { total, enfants, chacun } = partage();
    expect(enfants).toBeGreaterThanOrEqual(2);
    expect(enfants).toBeLessThanOrEqual(5);
    expect(total).toBeLessThanOrEqual(20);
    expect(Number.isInteger(chacun)).toBe(true);
    for (let i = 1; i <= enfants; i += 1) expect(screen.getByRole('button', { name: `Enfant ${i}` })).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'Réponses' })).getAllByRole('button')).toHaveLength(3);
    expect(reponse(chacun)).toBeInTheDocument();
    expect(container.querySelector('a, input, iframe')).toBeNull();
  });

  it('toucher une part puis un enfant lui donne la part ; un enfant seul ne reçoit rien', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/operation/division/boutique');
    const { parts } = partage();
    const recus = () => screen.getAllByTestId('recu').map((r) => r.querySelectorAll('.partage__recu > *').length);
    await utilisateur.click(screen.getByRole('button', { name: 'Enfant 1' }));
    expect(recus().every((n) => n === 0)).toBe(true);

    await utilisateur.click(parts[0]);
    expect(parts[0]).toHaveAttribute('aria-pressed', 'true');
    await utilisateur.click(screen.getByRole('button', { name: 'Enfant 2' }));
    expect(recus()[1]).toBe(1);
    expect(within(screen.getByTestId('tas')).getAllByRole('button')).toHaveLength(parts.length - 1);
    // Toucher les parts reçues en reprend une : elle retourne dans le tas.
    await utilisateur.click(screen.getByRole('button', { name: 'Reprendre une part à l’enfant 2' }));
    expect(recus()[1]).toBe(0);
    expect(within(screen.getByTestId('tas')).getAllByRole('button')).toHaveLength(parts.length);
    expect(screen.getByRole('button', { name: 'Reprendre une part à l’enfant 2' })).toBeDisabled();
    // Toucher deux fois la même part annule le choix.
    const [suivante] = within(screen.getByTestId('tas')).getAllByRole('button');
    await utilisateur.click(suivante);
    await utilisateur.click(suivante);
    expect(suivante).toHaveAttribute('aria-pressed', 'false');
  });

  it('billets de valeurs différentes : l’enfant choisit la valeur à reprendre', async () => {
    const utilisateur = userEvent.setup();
    const exercice = { nature: 'argent', unite: '€', enfants: 2, parts: [5, 2, 5, 2], propositions: [6, 7, 8] };
    function Controle() {
      const [brouillon, setBrouillon] = useState(null);
      return <Partage exercice={exercice} onRepondre={() => {}} brouillon={brouillon} onBrouillon={setBrouillon} />;
    }
    render(<Controle />);
    // Rien reçu : un emplacement désactivé.
    expect(screen.getByRole('button', { name: 'Reprendre une part à l’enfant 1' })).toBeDisabled();
    const tas = () => within(screen.getByTestId('tas')).queryAllByRole('button');
    for (let i = 0; i < 3; i += 1) {
      await utilisateur.click(tas()[0]);
      await utilisateur.click(screen.getByRole('button', { name: 'Enfant 1' }));
    }
    // Reçu : un 5 €, un 2 €, un 5 € → un bouton par valeur.
    const recus = within(screen.getAllByTestId('recu')[0]).getAllByRole('button');
    expect(recus.map((b) => b.dataset.valeur)).toEqual(['5', '2']);
    expect(recus.map((b) => b.children.length)).toEqual([2, 1]);
    await utilisateur.click(screen.getByRole('button', { name: 'Reprendre une part de 2 € à l’enfant 1' }));
    expect(tas().map((b) => b.dataset.valeur)).toEqual(['2', '2']);
    expect(screen.queryByRole('button', { name: 'Reprendre une part de 2 € à l’enfant 1' })).toBeNull();
    await utilisateur.click(screen.getByRole('button', { name: 'Reprendre une part de 5 € à l’enfant 1' }));
    expect(tas().map((b) => b.dataset.valeur)).toEqual(['2', '5', '2']);
  });

  it('tout partager à parts égales puis choisir la part de chacun → bravo', async () => {
    const utilisateur = userEvent.setup();
    rendreApp('/operation/division/boutique');
    const { parts, enfants, chacun } = partage();
    for (let i = 0; i < parts.length; i += 1) {
      await utilisateur.click(within(screen.getByTestId('tas')).getAllByRole('button')[0]);
      await utilisateur.click(screen.getByRole('button', { name: `Enfant ${(i % enfants) + 1}` }));
    }
    expect(within(screen.getByTestId('tas')).queryAllByRole('button')).toHaveLength(0);
    const recus = screen.getAllByTestId('recu').map((r) => r.querySelectorAll('.partage__recu > *').length);
    expect(new Set(recus).size).toBe(1);
    await utilisateur.click(reponse(chacun));
    const correction = screen.getByRole('region', { name: 'Correction' });
    expect(MESSAGES_BRAVO.some((m) => within(correction).queryByText(m))).toBe(true);
  });

  it('réponse à revoir → indice « parts égales » sans le résultat, puis solution expliquée', async () => {
    const utilisateur = userEvent.setup();
    const { container } = rendreApp('/operation/division/boutique');
    const { total, enfants, chacun } = partage();
    const autre = () =>
      within(screen.getByRole('group', { name: 'Réponses' }))
        .getAllByRole('button')
        .find((b) => Number.parseInt(b.textContent, 10) !== chacun);
    await utilisateur.click(autre());
    const correction = screen.getByRole('region', { name: 'Correction' });
    expect(MESSAGES_ENCOURAGEMENT.some((m) => within(correction).queryByText(m))).toBe(true);
    expect(screen.getByText(/fais des parts égales !$/)).toBeInTheDocument();
    expect(screen.getByTestId('solution')).toHaveTextContent(`${total} ÷ ${enfants} = ?`);
    // Indice : le total encore à partager (un seul tas), jamais les parts déjà faites (elles donnent le résultat).
    expect(screen.getAllByTestId('groupe')).toHaveLength(1);
    expect(container.textContent).not.toMatch(MOTS_NEGATIFS);
    await utilisateur.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(partage().total).toBe(total);
    // Le partage commencé est retrouvé après « Réessayer » et se corrige part par part.
    await utilisateur.click(within(screen.getByTestId('tas')).getAllByRole('button')[0]);
    await utilisateur.click(screen.getByRole('button', { name: 'Enfant 1' }));
    await utilisateur.click(autre());
    await utilisateur.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(screen.getAllByTestId('recu')[0].querySelectorAll('.partage__recu > *')).toHaveLength(1);
    await utilisateur.click(screen.getByRole('button', { name: 'Reprendre une part à l’enfant 1' }));
    expect(screen.getAllByTestId('recu')[0].querySelectorAll('.partage__recu > *')).toHaveLength(0);
    await utilisateur.click(autre());
    await utilisateur.click(screen.getByRole('button', { name: 'Solution' }));
    expect(screen.getByText(new RegExp(`entre ${enfants} enfants : ${chacun}( €)? chacun\\.$`))).toBeInTheDocument();
    expect(screen.getByTestId('solution')).toHaveTextContent(`${total} ÷ ${enfants} = ${chacun}`);
    expect(screen.getAllByTestId('groupe')).toHaveLength(enfants);
  });

  it('série de 5 partages réussis : niveau 2 de la division enregistré ; niveau 3 : ≤ 100 €', async () => {
    const utilisateur = userEvent.setup();
    const { unmount } = rendreApp('/operation/division/boutique');
    for (let i = 1; i <= 5; i += 1) {
      await utilisateur.click(reponse(partage().chacun));
      await utilisateur.click(screen.getByRole('button', { name: 'Suivant' }));
    }
    expect(screen.getByText(MESSAGES_FIN.monte)).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(cle(CLE_NIVEAUX))).division).toBe(2);
    expect(JSON.parse(localStorage.getItem(cle(CLE_SERIES))).division).toMatchObject({ niveau: 1, bonnes: 5 });
    const put = fetch.mock.calls.find(([, o]) => o?.method === 'PUT');
    expect(put[0]).toBe(`/api/profils/${PROFIL_TEST}/progression/division`);
    unmount();
    localStorage.setItem(cle(CLE_NIVEAUX), JSON.stringify({ division: 3 }));
    rendreApp('/operation/division/boutique');
    const { total, chacun } = partage();
    expect(total).toBeGreaterThan(20);
    expect(total).toBeLessThanOrEqual(100);
    expect(Number.isInteger(chacun)).toBe(true);
  });
});
