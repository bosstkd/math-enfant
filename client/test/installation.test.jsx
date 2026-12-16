// Installation depuis le mode parent uniquement (story #245) : règles pures (détection iOS/iPadOS, mode
// standalone, états), service qui intercepte beforeinstallprompt / appinstalled, composant du mode parent.
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import InstallerApplication, { ETAPES_IOS, LIBELLE_INSTALLER, MESSAGE_NON_SUPPORTEE } from '../src/components/InstallerApplication.jsx';
import { ETATS_INSTALLATION, estInstallee, estIos, etatInstallation } from '../src/logique/installation.js';
import {
  EVENEMENT_INSTALLEE,
  EVENEMENT_INVITE,
  REQUETE_STANDALONE,
  creerServiceInstallation,
  demarrerInstallation,
} from '../src/services/installation.js';
import { nombreEnLettres } from '../src/logique/controleParental.js';
import { rendreApp } from './rendu.jsx';

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  ipadAncien: 'Mozilla/5.0 (iPad; CPU OS 12_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1 Mobile/15E148 Safari/604.1',
  ipadOs: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  chromeIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/124.0 Mobile/15E148 Safari/604.1',
  chromeAndroid: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36',
  firefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0',
};

describe('détection iOS / iPadOS', () => {
  it.each([
    ['iPhone (Safari)', { userAgent: UA.iphone, platform: 'iPhone', maxTouchPoints: 5 }, true],
    ['iPhone (Chrome)', { userAgent: UA.chromeIos, platform: 'iPhone', maxTouchPoints: 5 }, true],
    ['iPad ancien', { userAgent: UA.ipadAncien, platform: 'iPad', maxTouchPoints: 5 }, true],
    ['iPadOS présenté comme un Mac tactile', { userAgent: UA.ipadOs, platform: 'MacIntel', maxTouchPoints: 5 }, true],
    ['vrai Mac (sans toucher)', { userAgent: UA.ipadOs, platform: 'MacIntel', maxTouchPoints: 0 }, false],
    ['Android', { userAgent: UA.chromeAndroid, platform: 'Linux armv8l', maxTouchPoints: 5 }, false],
    ['Firefox de bureau', { userAgent: UA.firefox, platform: 'Linux x86_64', maxTouchPoints: 0 }, false],
    ['navigateur inconnu', {}, false],
  ])('%s', (_, navigateur, attendu) => {
    expect(estIos(navigateur)).toBe(attendu);
  });
});

describe('mode standalone et états', () => {
  it('installée si display-mode standalone ou navigator.standalone (iOS)', () => {
    expect(estInstallee({ standaloneMedia: true })).toBe(true);
    expect(estInstallee({ standaloneIos: true })).toBe(true);
    expect(estInstallee({ standaloneMedia: false, standaloneIos: undefined })).toBe(false);
    expect(estInstallee()).toBe(false);
  });

  it('installée prime, puis invite en attente, puis iOS, sinon non supportée', () => {
    expect(ETATS_INSTALLATION).toEqual(['disponible', 'ios', 'installee', 'autre-navigateur']);
    expect(etatInstallation({ installee: true, invite: true, ios: true })).toBe('installee');
    expect(etatInstallation({ invite: true })).toBe('disponible');
    expect(etatInstallation({ invite: true, ios: true })).toBe('disponible');
    expect(etatInstallation({ ios: true })).toBe('ios');
    expect(etatInstallation({})).toBe('autre-navigateur');
  });
});

/** Fenêtre factice : écouteurs réels (EventTarget), navigator et matchMedia contrôlés. */
function fenetreFactice({ navigateur = { userAgent: UA.chromeAndroid, platform: 'Linux', maxTouchPoints: 5 }, standalone = false } = {}) {
  const cible = new EventTarget();
  cible.navigator = navigateur;
  cible.matchMedia = vi.fn((requete) => ({ matches: requete === REQUETE_STANDALONE && standalone }));
  return cible;
}

/** beforeinstallprompt factice : prompt() espionné, choix du parent donné. */
function invite(outcome = 'accepted') {
  const e = new Event(EVENEMENT_INVITE, { cancelable: true });
  e.prompt = vi.fn(() => Promise.resolve());
  e.userChoice = Promise.resolve({ outcome, platform: 'web' });
  return e;
}

describe("service d'installation", () => {
  it('intercepte beforeinstallprompt (preventDefault) et le met en attente → disponible', () => {
    const fenetre = fenetreFactice();
    const service = creerServiceInstallation({ fenetre });
    const vus = [];
    service.abonner((e) => vus.push(e));
    expect(service.etat()).toBe('autre-navigateur');
    const e = invite();
    fenetre.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(e.prompt).not.toHaveBeenCalled(); // jamais montrée d'elle-même
    expect(service.etat()).toBe('disponible');
    expect(vus).toEqual(['disponible']);
  });

  it("installer() déclenche l'invite en attente ; accepté → installée", async () => {
    const fenetre = fenetreFactice();
    const service = creerServiceInstallation({ fenetre });
    const e = invite('accepted');
    fenetre.dispatchEvent(e);
    expect(await service.installer()).toBe('accepted');
    expect(e.prompt).toHaveBeenCalledTimes(1);
    expect(service.etat()).toBe('installee');
  });

  it('refus du parent → le bouton reste disponible', async () => {
    const fenetre = fenetreFactice();
    const service = creerServiceInstallation({ fenetre });
    fenetre.dispatchEvent(invite('dismissed'));
    expect(await service.installer()).toBe('dismissed');
    expect(service.etat()).toBe('disponible');
  });

  it('échec de prompt() silencieux, état inchangé ; sans invite → null', async () => {
    const fenetre = fenetreFactice();
    const service = creerServiceInstallation({ fenetre });
    expect(await service.installer()).toBeNull();
    const e = invite();
    e.prompt = vi.fn(() => Promise.reject(new Error('InvalidStateError')));
    fenetre.dispatchEvent(e);
    expect(await service.installer()).toBeNull();
    expect(service.etat()).toBe('disponible');
  });

  it('appinstalled → installée (bouton et mode d’emploi masqués)', () => {
    const fenetre = fenetreFactice();
    const service = creerServiceInstallation({ fenetre });
    fenetre.dispatchEvent(invite());
    fenetre.dispatchEvent(new Event(EVENEMENT_INSTALLEE));
    expect(service.etat()).toBe('installee');
  });

  it('iOS : mode d’emploi ; iPadOS (Mac tactile) compris', () => {
    expect(creerServiceInstallation({ fenetre: fenetreFactice({ navigateur: { userAgent: UA.iphone, platform: 'iPhone', maxTouchPoints: 5 } }) }).etat()).toBe('ios');
    expect(creerServiceInstallation({ fenetre: fenetreFactice({ navigateur: { userAgent: UA.ipadOs, platform: 'MacIntel', maxTouchPoints: 5 } }) }).etat()).toBe('ios');
  });

  it('déjà installée : display-mode standalone ou navigator.standalone', () => {
    expect(creerServiceInstallation({ fenetre: fenetreFactice({ standalone: true }) }).etat()).toBe('installee');
    const ios = fenetreFactice({ navigateur: { userAgent: UA.iphone, platform: 'iPhone', maxTouchPoints: 5, standalone: true } });
    expect(creerServiceInstallation({ fenetre: ios }).etat()).toBe('installee');
  });

  it('arreter() retire les écouteurs', () => {
    const fenetre = fenetreFactice();
    const service = creerServiceInstallation({ fenetre });
    service.arreter();
    const e = invite();
    fenetre.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
    expect(service.etat()).toBe('autre-navigateur');
  });

  it('singleton : démarré une seule fois', () => {
    expect(demarrerInstallation(window)).toBe(demarrerInstallation(window));
  });
});

describe('composant « Installer l’application »', () => {
  it('invite en attente : gros bouton qui la déclenche, toujours là après un refus', async () => {
    demarrerInstallation(window);
    const e = invite('dismissed');
    window.dispatchEvent(e);
    render(<InstallerApplication />);
    const bouton = screen.getByRole('button', { name: LIBELLE_INSTALLER });
    expect(bouton).toHaveClass('bouton-installer');
    await userEvent.setup().click(bouton);
    expect(e.prompt).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: LIBELLE_INSTALLER })).toBeInTheDocument();
  });

  it('invite qui arrive après l’affichage : le bouton apparaît', () => {
    demarrerInstallation(window);
    render(<InstallerApplication />);
    expect(screen.getByTestId('installation')).toHaveAttribute('data-etat', 'autre-navigateur');
    act(() => {
      window.dispatchEvent(invite());
    });
    expect(screen.getByRole('button', { name: LIBELLE_INSTALLER })).toBeInTheDocument();
  });

  it('navigateur sans installation : phrase simple, aucun lien', () => {
    render(<InstallerApplication />);
    const zone = screen.getByTestId('installation');
    expect(zone).toHaveTextContent(MESSAGE_NON_SUPPORTEE);
    expect(MESSAGE_NON_SUPPORTEE).toBe('Pour installer l’application, ouvrez-la avec Chrome ou Edge.');
    expect(zone.querySelector('a')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('iPhone / iPad : mode d’emploi illustré en 2 étapes (dessins locaux), sans bouton ni lien', () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(UA.ipadOs);
    vi.spyOn(window.navigator, 'platform', 'get').mockReturnValue('MacIntel');
    Object.defineProperty(window.navigator, 'maxTouchPoints', { value: 5, configurable: true });
    try {
      render(<InstallerApplication />);
      const zone = screen.getByTestId('installation');
      expect(zone).toHaveAttribute('data-etat', 'ios');
      const etapes = within(zone).getAllByRole('listitem');
      expect(etapes).toHaveLength(2);
      expect(etapes[0]).toHaveTextContent('Partager');
      expect(etapes[1]).toHaveTextContent('Sur l’écran d’accueil');
      expect(ETAPES_IOS.map((e) => e.dessin)).toEqual(['partager', 'ecran-accueil']);
      expect(etapes[0].querySelector('svg[data-dessin=partager]')).not.toBeNull();
      expect(etapes[1].querySelector('svg[data-dessin=ecran-accueil]')).not.toBeNull();
      expect(zone.querySelector('a, img')).toBeNull();
      expect(within(zone).queryByRole('button')).toBeNull();
    } finally {
      vi.restoreAllMocks();
      delete window.navigator.maxTouchPoints;
    }
  });

  it('déjà installée (display-mode standalone) ou appinstalled : rien affiché', () => {
    vi.stubGlobal('matchMedia', vi.fn((q) => ({ matches: q === REQUETE_STANDALONE })));
    const { unmount } = render(<InstallerApplication />);
    expect(screen.queryByTestId('installation')).toBeNull();
    unmount();
    vi.unstubAllGlobals();
  });

  it('appinstalled pendant l’affichage : le bouton disparaît', () => {
    demarrerInstallation(window);
    window.dispatchEvent(invite());
    render(<InstallerApplication />);
    expect(screen.getByRole('button', { name: LIBELLE_INSTALLER })).toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new Event(EVENEMENT_INSTALLEE));
    });
    expect(screen.queryByTestId('installation')).toBeNull();
  });
});

async function resoudre(utilisateur) {
  const enonce = screen.getByTestId('question-controle').textContent;
  const m = enonce.match(/^Combien font (.+) plus (.+) \?$/);
  const valeur = (texte) => Array.from({ length: 100 }, (_, n) => n).find((n) => nombreEnLettres(n) === texte);
  await utilisateur.type(screen.getByLabelText('Réponse'), String(valeur(m[1]) + valeur(m[2])));
  await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
}

describe('mode parent uniquement', () => {
  it('bouton absent avant le contrôle parental, présent après', async () => {
    demarrerInstallation(window);
    window.dispatchEvent(invite());
    const utilisateur = userEvent.setup();
    rendreApp('/parent');
    expect(screen.queryByRole('button', { name: LIBELLE_INSTALLER })).toBeNull();
    expect(screen.queryByTestId('installation')).toBeNull();
    await resoudre(utilisateur);
    expect(screen.getByRole('button', { name: LIBELLE_INSTALLER })).toBeInTheDocument();
  });

  it.each(['/', '/operation/addition', '/dizaines', '/album', '/progression', '/operation/addition/boutique'])(
    'espace enfant %s : aucun élément d’installation, invite toujours en attente',
    (chemin) => {
      demarrerInstallation(window);
      const e = invite();
      window.dispatchEvent(e);
      rendreApp(chemin);
      expect(e.defaultPrevented).toBe(true);
      expect(e.prompt).not.toHaveBeenCalled();
      expect(screen.queryByTestId('installation')).toBeNull();
      expect(screen.queryByText(/install/i)).toBeNull();
    },
  );
});
