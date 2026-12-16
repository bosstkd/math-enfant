// Mise à jour de l'application proposée au parent (story #247) : règle pure, service qui suit l'inscription du
// service worker (version en attente, activation par MESSAGE_ACTIVER, rechargement de la seule page qui l'a demandé),
// composant affiché uniquement dans la consultation du mode parent, jamais dans l'espace enfant.
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import MiseAJourApplication, {
  LIBELLE_METTRE_A_JOUR,
  MESSAGE_NOUVELLE_VERSION,
} from '../src/components/MiseAJourApplication.jsx';
import { ETATS_MISE_A_JOUR, MESSAGE_ACTIVER, etatMiseAJour } from '../src/logique/miseAJour.js';
import { optionsPwa } from '../pwa.js';
import { creerServiceMiseAJour, demarrerMiseAJour } from '../src/services/miseAJour.js';
import { rendreApp } from './rendu.jsx';
import { nombreEnLettres } from '../src/logique/controleParental.js';

/** Service worker factice : état, postMessage espionné, statechange. */
function worker(state = 'installed') {
  const w = new EventTarget();
  w.state = state;
  w.postMessage = vi.fn();
  w.passer = (etat) => {
    w.state = etat;
    w.dispatchEvent(new Event('statechange'));
  };
  return w;
}

/** Fenêtre factice : navigator.serviceWorker (contrôleur, inscription), location.reload espionné. */
function fenetreFactice({ controleur = worker('activated'), waiting = null, installing = null, sansInscription = false } = {}) {
  const inscription = new EventTarget();
  Object.assign(inscription, { waiting, installing, active: controleur, update: vi.fn(() => Promise.resolve()) });
  const sw = new EventTarget();
  sw.controller = controleur;
  sw.getRegistration = vi.fn(() => Promise.resolve(sansInscription ? undefined : inscription));
  return { navigator: { serviceWorker: sw }, location: { reload: vi.fn() }, inscription, sw };
}

const attendre = () => new Promise((r) => setTimeout(r, 0));

describe('règle pure', () => {
  it('disponible seulement si la page est servie par une version installée et qu’une nouvelle attend', () => {
    expect(ETATS_MISE_A_JOUR).toEqual(['aJour', 'disponible', 'enCours']);
    expect(etatMiseAJour()).toBe('aJour');
    expect(etatMiseAJour({ enAttente: true })).toBe('aJour'); // première installation : rien à proposer
    expect(etatMiseAJour({ controlee: true })).toBe('aJour');
    expect(etatMiseAJour({ controlee: true, enAttente: true })).toBe('disponible');
    expect(etatMiseAJour({ controlee: true, enAttente: true, demandee: true })).toBe('enCours');
  });

  it('le service worker généré comprend le message d’activation (generateSW sans skipWaiting)', () => {
    const options = optionsPwa('/');
    expect(options.workbox.skipWaiting).toBe(false);
    const modele = readFileSync(join(process.cwd(), 'node_modules/workbox-build/build/templates/sw-template.js'), 'utf8');
    expect(modele).toContain(`event.data.type === '${MESSAGE_ACTIVER.type}'`);
    expect(modele).toContain('self.skipWaiting()');
  });
});

describe('service de mise à jour', () => {
  it('sans service worker (jsdom, navigateur ancien) : aucune, jamais en échec', async () => {
    const service = creerServiceMiseAJour({ fenetre: { navigator: {} } });
    await expect(service.chercher()).resolves.toBe('aJour');
    expect(service.mettreAJour()).toBe(false);
    const sansInscription = creerServiceMiseAJour({ fenetre: fenetreFactice({ sansInscription: true }) });
    await expect(sansInscription.chercher()).resolves.toBe('aJour');
  });

  it('version déjà en attente → disponible ; chercher() demande une vérification au navigateur', async () => {
    const f = fenetreFactice({ waiting: worker() });
    const service = creerServiceMiseAJour({ fenetre: f });
    await expect(service.chercher()).resolves.toBe('disponible');
    expect(f.inscription.update).toHaveBeenCalledTimes(1);
  });

  it('vérification en échec (hors connexion) : état lu quand même', async () => {
    const f = fenetreFactice();
    f.inscription.update = vi.fn(() => Promise.reject(new Error('hors connexion')));
    await expect(creerServiceMiseAJour({ fenetre: f }).chercher()).resolves.toBe('aJour');
  });

  it('nouvelle version trouvée puis installée → les abonnés sont prévenus', async () => {
    const f = fenetreFactice();
    const service = creerServiceMiseAJour({ fenetre: f });
    const vus = [];
    service.abonner((e) => vus.push(e));
    await service.pret;
    const nouvelle = worker('installing');
    f.inscription.installing = nouvelle;
    f.inscription.dispatchEvent(new Event('updatefound'));
    f.inscription.installing = null;
    f.inscription.waiting = nouvelle;
    nouvelle.passer('installed');
    expect(vus.at(-1)).toBe('disponible');
  });

  it('première installation (aucun contrôleur) : rien à proposer', async () => {
    const f = fenetreFactice({ controleur: null, waiting: worker() });
    const service = creerServiceMiseAJour({ fenetre: f });
    await expect(service.chercher()).resolves.toBe('aJour');
    expect(service.mettreAJour()).toBe(false);
  });

  it('mettre à jour : message d’activation à la version en attente, rechargement au changement de contrôleur', async () => {
    const attente = worker();
    const f = fenetreFactice({ waiting: attente });
    const service = creerServiceMiseAJour({ fenetre: f });
    await service.pret;
    f.sw.dispatchEvent(new Event('controllerchange')); // changement non demandé : aucun rechargement
    expect(f.location.reload).not.toHaveBeenCalled();
    expect(service.mettreAJour()).toBe(true);
    expect(attente.postMessage).toHaveBeenCalledWith(MESSAGE_ACTIVER);
    expect(service.etat()).toBe('enCours');
    expect(f.location.reload).not.toHaveBeenCalled();
    f.sw.dispatchEvent(new Event('controllerchange'));
    expect(f.location.reload).toHaveBeenCalledTimes(1);
  });

  it('autre onglet (qui n’a rien demandé) : jamais rechargé', async () => {
    const f = fenetreFactice({ waiting: worker() });
    const demandeur = creerServiceMiseAJour({ fenetre: f });
    const autre = { ...f, location: { reload: vi.fn() } };
    creerServiceMiseAJour({ fenetre: autre });
    await demandeur.pret;
    demandeur.mettreAJour();
    f.sw.dispatchEvent(new Event('controllerchange'));
    expect(autre.location.reload).not.toHaveBeenCalled();
    expect(f.location.reload).toHaveBeenCalledTimes(1);
  });

  it('arrêté : écouteurs retirés, plus de rechargement', async () => {
    const f = fenetreFactice({ waiting: worker() });
    const service = creerServiceMiseAJour({ fenetre: f });
    await service.pret;
    service.mettreAJour();
    service.arreter();
    f.sw.dispatchEvent(new Event('controllerchange'));
    expect(f.location.reload).not.toHaveBeenCalled();
  });
});

describe('composant du mode parent', () => {
  it('rien affiché sans nouvelle version', async () => {
    const { container } = render(<MiseAJourApplication />);
    await act(attendre);
    expect(container).toBeEmptyDOMElement();
  });

  it('nouvelle version : message, bouton ≥ 1 mot, toucher → activation, bouton désactivé', async () => {
    const attente = worker();
    const f = fenetreFactice({ waiting: attente });
    demarrerMiseAJour(f);
    render(<MiseAJourApplication />);
    const section = await screen.findByTestId('mise-a-jour');
    expect(section).toHaveAttribute('data-etat', 'disponible');
    expect(section).toHaveTextContent(MESSAGE_NOUVELLE_VERSION);
    await userEvent.click(screen.getByRole('button', { name: LIBELLE_METTRE_A_JOUR }));
    expect(attente.postMessage).toHaveBeenCalledWith(MESSAGE_ACTIVER);
    expect(section).toHaveAttribute('data-etat', 'enCours');
    expect(screen.getByRole('button', { name: LIBELLE_METTRE_A_JOUR })).toBeDisabled();
  });

  it('jamais dans l’espace enfant ; dans le mode parent seulement après le contrôle', async () => {
    demarrerMiseAJour(fenetreFactice({ waiting: worker() }));
    rendreApp('/');
    await act(attendre);
    expect(screen.queryByTestId('mise-a-jour')).toBeNull();
    expect(screen.queryByText(MESSAGE_NOUVELLE_VERSION)).toBeNull();
  });

  it('mode parent : proposée après la question de contrôle', async () => {
    demarrerMiseAJour(fenetreFactice({ waiting: worker() }));
    rendreApp('/parent');
    await act(attendre);
    expect(screen.queryByTestId('mise-a-jour')).toBeNull();
    const question = screen.getByTestId('question-controle').textContent;
    const m = /Combien font (.+) plus (.+) \?/.exec(question);
    const valeur = (lettres) => [...Array(100).keys()].find((n) => nombreEnLettres(n) === lettres);
    await userEvent.type(screen.getByLabelText('Réponse'), String(valeur(m[1]) + valeur(m[2])));
    await userEvent.click(screen.getByRole('button', { name: 'Valider' }));
    expect(await screen.findByTestId('mise-a-jour')).toHaveAttribute('data-etat', 'disponible');
  });
});
