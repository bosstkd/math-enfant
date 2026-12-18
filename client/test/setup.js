import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { reinitialiserInstallation } from '../src/services/installation.js';
import { reinitialiserMiseAJour } from '../src/services/miseAJour.js';
import { reinitialiserEntree } from '../src/services/joueurs.js';

// Par défaut, l'API n'est pas joignable (hors ligne) ; les tests qui en ont besoin redéfinissent fetch.
beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('hors ligne'))),
  );
});

afterEach(() => {
  cleanup();
  reinitialiserInstallation(); // invite d'installation : singleton oublié entre deux tests
  reinitialiserMiseAJour(); // mise à jour proposée au parent : singleton oublié entre deux tests
  vi.unstubAllGlobals();
  globalThis.localStorage?.clear();
  globalThis.sessionStorage?.clear(); // entrée dans l'espace enfant (story #257)
  reinitialiserEntree();
});
