// Le marché alimente la notion « addition » du tableau de progression en appelant la règle partagée
// « notion acquise » (`etatNotion` de src/logique/progression.js) : aucune nouvelle notion, aucune copie de la règle.
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { rendreApp } from './rendu.jsx';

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

const nombre = (el) => Number(el.textContent.match(/\d+/)[0]);

async function payer(utilisateur, montant) {
  let reste = montant;
  for (const v of [50, 20, 10, 5, 2, 1]) {
    while (reste >= v) {
      await utilisateur.click(screen.getByRole('button', { name: `Poser ${v} €` }));
      reste -= v;
    }
  }
  await utilisateur.click(screen.getByRole('button', { name: 'Valider' }));
}

describe('Le marché → notion « addition »', () => {
  it('une série de 4 paniers payés du premier coup sur 5 : la règle partagée classe l’addition « acquise »', async () => {
    const utilisateur = userEvent.setup();
    const { unmount } = rendreApp('/operation/addition/marche');
    await utilisateur.click(screen.getByRole('button', { name: /Fruits et légumes/ }));
    for (let i = 1; i <= 5; i += 1) {
      const total = screen.getAllByTestId('prix').map(nombre).reduce((s, p) => s + p, 0);
      if (i === 3) {
        // Une réponse à revoir, puis la solution.
        await payer(utilisateur, total + 1);
        await utilisateur.click(screen.getByRole('button', { name: 'Solution' }));
      } else {
        await payer(utilisateur, total);
      }
      await utilisateur.click(screen.getByRole('button', { name: 'Suivant' }));
    }
    unmount();

    appels.length = 0;
    rendreApp('/progression');
    const ligne = await screen.findByTestId('progres-addition');
    expect(ligne.querySelector('.notion').dataset.etat).toBe('acquise');
    // La règle partagée a bien été appelée avec la série jouée au marché (et aucune notion « marché » n'existe).
    expect(appels.some(({ serie, etat }) => serie?.bonnes === 4 && serie?.niveau === 1 && etat === 'acquise')).toBe(true);
    expect(screen.queryByTestId('progres-marche')).toBeNull();
  });
});
