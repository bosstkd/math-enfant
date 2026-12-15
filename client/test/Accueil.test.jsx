import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { cleanup } from '@testing-library/react';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MESSAGE_BIENVENUE } from '../src/pages/Accueil.jsx';
import { MONDES, styleMonde } from '../src/data/mondes.js';
import { OPERATIONS } from '../src/data/operations.js';
import { CLE_REGLAGES } from '../src/services/reglages.js';
import { rendreApp } from './rendu.jsx';

// Carte d'aventure (story #237) : un monde illustré par opération autorisée par le parent.
const activer = (operations) => localStorage.setItem(CLE_REGLAGES, JSON.stringify({ operationsActives: operations, version: 1 }));
const carte = () => screen.getByRole('navigation', { name: 'Choisir une opération' });
const mondesAffiches = () => within(carte()).getAllByRole('button').map((b) => b.dataset.monde);
const dossierMondes = join(import.meta.dirname, '..', 'src', 'assets', 'mondes');

describe("Page d'accueil : carte d'aventure", () => {
  it('affiche 4 mondes, un par opération, chacun libellé par le nom de son opération', () => {
    rendreApp('/');
    const boutons = within(carte()).getAllByRole('button');
    expect(boutons).toHaveLength(4);
    expect(boutons.map((b) => b.getAttribute('aria-label'))).toEqual(['Addition', 'Soustraction', 'Multiplication', 'Division']);
    for (const op of OPERATIONS) expect(within(carte()).getByRole('button', { name: op.libelle })).toBeInTheDocument();
  });

  it('chaque monde a son illustration SVG fournie avec l’application et un nom court (1 ou 2 mots)', () => {
    rendreApp('/');
    const images = new Set();
    for (const bouton of within(carte()).getAllByRole('button')) {
      const monde = MONDES[bouton.dataset.monde];
      const image = bouton.querySelector('img.monde__image');
      expect(image.getAttribute('src')).toBe(monde.image);
      // Fichier SVG importé par Vite : intégré au paquet (data:image/svg+xml) ou servi par l'application (…/x.svg).
      expect(image.getAttribute('src')).toMatch(/^data:image\/svg\+xml|\.svg$/);
      expect(image.getAttribute('src')).not.toMatch(/^(?:https?:)?\/\//);
      expect(image.getAttribute('alt')).toBe('');
      images.add(monde.image);
      const nom = bouton.querySelector('.monde__nom').textContent;
      expect(nom).toBe(monde.nom);
      expect(nom.trim().split(/\s+/).length).toBeLessThanOrEqual(2);
      expect(bouton.querySelector('.bouton-operation__libelle').textContent.trim().split(/\s+/)).toHaveLength(1);
    }
    expect(images.size).toBe(4);
    expect(new Set(Object.values(MONDES).map((m) => m.nom)).size).toBe(4);
  });

  it.each([
    [['addition'], 1],
    [['soustraction', 'division'], 2],
    [['addition', 'soustraction', 'multiplication', 'division'], 4],
  ])('seuls les mondes autorisés par le parent sont affichés (%j)', (actives, nombre) => {
    activer(actives);
    rendreApp('/');
    expect(mondesAffiches()).toEqual(actives);
    expect(carte().dataset.mondes).toBe(String(nombre));
  });

  it('la carte reflète un changement de sélection du parent à la visite suivante', () => {
    activer(['addition', 'multiplication']);
    rendreApp('/');
    expect(mondesAffiches()).toEqual(['addition', 'multiplication']);
    cleanup();
    activer(['division']);
    rendreApp('/');
    expect(mondesAffiches()).toEqual(['division']);
  });

  it.each(OPERATIONS.map((op) => [op.id, op.libelle]))('toucher le monde « %s » ouvre l’espace de l’opération, dans son décor', async (id, libelle) => {
    const utilisateur = userEvent.setup();
    rendreApp('/');
    await utilisateur.click(within(carte()).getByRole('button', { name: libelle }));
    const page = screen.getByRole('main');
    expect(page.dataset.monde).toBe(id);
    expect(page.classList.contains('decor-monde')).toBe(true);
    expect(page.style.getPropertyValue('--fond-monde')).toBe(`var(--fond-monde-${id})`);
    expect(page.style.getPropertyValue('--couleur')).toBe(`var(--couleur-${id})`);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(libelle);
    // Mêmes exercices qu'avant : série de calculs avec ses propositions.
    expect(screen.getAllByRole('button').some((b) => b.classList.contains('bouton-reponse'))).toBe(true);
  });

  it.each([
    ['boutique', 'addition'],
    ['marche', 'addition'],
    ['panier', 'division'],
  ])('le jeu « %s » reprend le décor du monde %s', (jeu, id) => {
    rendreApp(`/operation/${id}/${jeu}`);
    const page = screen.getByRole('main');
    expect(page.dataset.monde).toBe(id);
    expect(page.style.getPropertyValue('--fond-monde')).toBe(`var(--fond-monde-${id})`);
  });

  it('affiche la mascotte avec un message de bienvenue d’une phrase au plus', () => {
    rendreApp('/');
    const mascotte = screen.getByTestId('mascotte');
    expect(within(mascotte).getByRole('img', { name: /mascotte/i })).toBeInTheDocument();
    expect(within(mascotte).getByText(MESSAGE_BIENVENUE)).toBeInTheDocument();
    const phrases = MESSAGE_BIENVENUE.split(/[.!?]+/).filter((p) => p.trim() !== '');
    expect(phrases).toHaveLength(1);
  });

  it('ni score comparatif, ni classement, ni compte à rebours sur la carte', () => {
    const { container } = rendreApp('/');
    expect(container.textContent).not.toMatch(/\d|classement|score|points|rang|chrono|secondes?|minutes?/i);
    expect(container.querySelectorAll('progress, meter, [role=timer], [role=progressbar]')).toHaveLength(0);
  });

  it('ne contient ni lien externe, ni publicité, ni champ de saisie', () => {
    const { container } = rendreApp('/');
    expect(container.querySelectorAll('a[href^="http"], a[href^="//"], a[target]')).toHaveLength(0);
    expect(container.querySelectorAll('input, textarea, select, form, [contenteditable]')).toHaveLength(0);
    expect(container.querySelectorAll('iframe, embed, object, script')).toHaveLength(0);
    expect(container.textContent).not.toMatch(/publicit|sponsor|acheter|€/i);
  });
});

describe('Illustrations des mondes (fichiers SVG locaux)', () => {
  const theme = readFileSync(join(import.meta.dirname, '..', 'src', 'theme.css'), 'utf8');
  const fichiers = ['carte', ...OPERATIONS.flatMap((op) => [op.id, `fond-${op.id}`])];

  it.each(fichiers)('%s.svg : SVG fourni, sans aucune ressource extérieure', (nom) => {
    const chemin = join(dossierMondes, `${nom}.svg`);
    expect(existsSync(chemin)).toBe(true);
    const svg = readFileSync(chemin, 'utf8');
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    const sansEspaceDeNoms = svg.replace('xmlns="http://www.w3.org/2000/svg"', '');
    expect(sansEspaceDeNoms).not.toMatch(/https?:|\/\/|href|<image|<script|@import|url\(/i);
  });

  it('le thème donne à chaque monde son fond (et à la carte le sien), en fichiers locaux', () => {
    expect(theme).toMatch(/--fond-carte: url\('\.\/assets\/mondes\/carte\.svg'\);/);
    expect(theme).toMatch(/--fond-monde: none;/);
    for (const op of OPERATIONS) {
      expect(theme).toMatch(new RegExp(`--fond-monde-${op.id}: url\\('\\./assets/mondes/fond-${op.id}\\.svg'\\);`));
      expect(styleMonde(op)).toEqual({ '--couleur': `var(--couleur-${op.id})`, '--fond-monde': `var(--fond-monde-${op.id})` });
    }
  });
});
