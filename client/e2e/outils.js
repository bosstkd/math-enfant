import { expect } from '@playwright/test';
import { nombreEnLettres } from '../src/logique/controleParental.js';

// API simulée : les envois de progression réussissent (et sont journalisés), le reste est hors ligne.
export async function simulerApi(page) {
  const envois = [];
  await page.route('**/api/**', (route) => {
    const req = route.request();
    if (req.method() === 'PUT' && /\/progression\/[a-z]+$/.test(req.url())) {
      envois.push({ url: req.url(), corps: req.postDataJSON() });
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    }
    return route.abort();
  });
  return envois;
}

/** Mesure : aucun défilement horizontal, et chaque bouton visible atteint sa taille minimale. */
export async function verifierMiseEnPage(page, nomEcran) {
  const mesures = await page.evaluate(() => ({
    largeurPage: document.documentElement.scrollWidth,
    largeurFenetre: window.innerWidth,
    boutons: [...document.querySelectorAll('button')]
      .filter((b) => b.offsetParent !== null)
      .map((b) => {
        const r = b.getBoundingClientRect();
        return { texte: b.textContent.trim(), classe: b.className, largeur: r.width, hauteur: r.height, droite: r.right };
      }),
  }));
  expect(mesures.largeurPage, `${nomEcran} : défilement horizontal`).toBeLessThanOrEqual(mesures.largeurFenetre);
  expect(mesures.boutons.length, `${nomEcran} : aucun bouton`).toBeGreaterThan(0);
  for (const b of mesures.boutons) {
    // Bouton discret « Parents » : touchable (≥ 48 px) mais volontairement moins visible.
    const min = b.classe.includes('bouton-parent') ? 48 : 64;
    const nom = `${nomEcran} — « ${b.texte} »`;
    expect(Math.round(b.largeur), `${nom} : largeur`).toBeGreaterThanOrEqual(min);
    expect(Math.round(b.hauteur), `${nom} : hauteur`).toBeGreaterThanOrEqual(min);
    expect(Math.floor(b.droite), `${nom} : dépasse de l’écran`).toBeLessThanOrEqual(mesures.largeurFenetre);
  }
}

/** Résultat du calcul affiché (« a + b = ? »). */
export async function resultatAffiche(page) {
  const [a, signe, b] = (await page.getByTestId('enonce').textContent()).split(' ');
  const x = Number(a);
  const y = Number(b);
  return { '+': x + y, '−': x - y, '×': x * y, '÷': x / y }[signe];
}

/** Répond à la question de contrôle parental (nombres en toutes lettres). */
export async function deverrouillerParent(page) {
  const question = await page.getByTestId('question-controle').textContent();
  const m = /Combien font (.+) plus (.+) \?/.exec(question);
  const valeur = (lettres) => [...Array(100).keys()].find((n) => nombreEnLettres(n) === lettres);
  await page.getByLabel('Réponse').fill(String(valeur(m[1]) + valeur(m[2])));
  await page.getByRole('button', { name: 'Valider' }).click();
}
