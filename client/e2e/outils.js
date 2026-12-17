import { expect } from '@playwright/test';
import { nombreEnLettres } from '../src/logique/controleParental.js';

// Profil d'enfant actif (story #258 : seules les données d'un profil d'enfant sont envoyées au serveur).
export const JOUEUR_E2E = Object.freeze({ id: '0b5f0e2c-8a5d-4c3e-9f1a-2b3c4d5e6f70', surnom: 'Lou', avatarId: 'chat' });

/** Avatar déjà touché dans cet onglet (profil actif connu de l'appareil, entrée faite) : l'enfant joue pour lui. */
export async function activerJoueur(page, joueur = JOUEUR_E2E) {
  await page.addInitScript((j) => {
    localStorage.setItem('maths-en-jouant.joueurs', JSON.stringify([j]));
    localStorage.setItem('maths-en-jouant.joueur', JSON.stringify(j));
    sessionStorage.setItem('maths-en-jouant.entree', '1');
  }, joueur);
}

/** Clé locale d'une donnée de jeu du profil (`cleDuProfil` de src/services/stockage.js). */
export const cleDuJoueur = (base, joueur = JOUEUR_E2E) => `maths-en-jouant.${base}.${joueur.id}`;

// API simulée : les envois de progression réussissent (et sont journalisés), le reste est hors ligne.
// `joueur` : profil d'enfant actif (sans lui, rien n'est envoyé : données de l'appareil sans profil).
export async function simulerApi(page, { joueur = false } = {}) {
  if (joueur) await activerJoueur(page);
  const envois = [];
  await page.route('**/api/**', (route) => {
    const req = route.request();
    if (req.method() === 'PUT' && /\/progression\/[a-z]+$/.test(req.url())) {
      envois.push({ url: req.url(), corps: req.postDataJSON(), cle: req.headers()['x-cle-parent'] });
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    }
    return route.abort();
  });
  return envois;
}

/** Taille minimale d'une zone touchable de l'espace enfant (--touche-min de src/theme.css, critère de la story #236). */
export const TOUCHE_MIN = 56;

/** Mesure : aucun défilement horizontal, et chaque bouton visible atteint sa taille minimale. Visible = a une boîte
 *  (getClientRects), éléments fixes compris : aucun bouton n'échappe à la mesure. Dans l'espace enfant, le bouton son
 *  est mesuré comme les autres, n'est jamais fixe ni collant, reste dans la bande du haut (hors du cadre qui défile,
 *  la fenêtre elle-même ne défilant pas) et ne chevauche aucun élément visible de la page (story #235 : un élément
 *  remonté par le défilement est rogné par son cadre, seule sa partie visible compte). */
export async function verifierMiseEnPage(page, nomEcran) {
  const mesures = await page.evaluate(() => {
    const visible = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
    const boite = (e) => {
      const r = e.getBoundingClientRect();
      return { gauche: r.left + scrollX, haut: r.top + scrollY, droite: r.right + scrollX, bas: r.bottom + scrollY };
    };
    const son = document.querySelector('.bouton-son');
    const contenu = document.querySelector('.espace-enfant__contenu');
    const cadre = contenu && boite(contenu);
    const chevauches = [];
    if (son) {
      const b = boite(son);
      for (const e of document.querySelectorAll('button, a, input, img, svg, h1, h2, p, li, [data-testid]')) {
        if (e === son || e.contains(son) || son.contains(e) || !visible(e)) continue;
        let r = boite(e);
        if (cadre && contenu.contains(e)) {
          r = { gauche: Math.max(r.gauche, cadre.gauche), droite: Math.min(r.droite, cadre.droite),
            haut: Math.max(r.haut, cadre.haut), bas: Math.min(r.bas, cadre.bas) };
        }
        if (r.gauche < b.droite && r.droite > b.gauche && r.haut < b.bas && r.bas > b.haut)
          chevauches.push(`${e.tagName.toLowerCase()} « ${e.textContent.trim().slice(0, 30)} »`);
      }
    }
    return {
      largeurPage: Math.max(document.documentElement.scrollWidth, contenu ? contenu.scrollWidth : 0),
      largeurFenetre: window.innerWidth,
      espaceEnfant: document.querySelector('.espace-enfant') !== null,
      hauteurPage: document.documentElement.scrollHeight,
      hauteurFenetre: window.innerHeight,
      son: son && {
        position: getComputedStyle(son).position,
        chevauches,
        dansBande: son.closest('.espace-enfant__bande') !== null,
        dansCadre: contenu !== null && contenu.contains(son),
      },
      // Zones touchables : boutons, et dans l'espace enfant tout lien, rôle bouton ou champ (story #236 : ≥ 56 px).
      boutons: [...document.querySelectorAll(document.querySelector('.espace-enfant')
        ? 'button, a[href], [role="button"], input:not([type="hidden"]), select, textarea' : 'button')].filter(visible).map((b) => {
        const r = b.getBoundingClientRect();
        // Bouton dans un cadre qui défile horizontalement (ligne numérique de la grenouille) : c'est le cadre, pas le
        // bouton, qui doit tenir dans l'écran (le bouton est atteint en faisant défiler ce cadre).
        let cadreDefilant = b.parentElement;
        while (cadreDefilant && !['auto', 'scroll'].includes(getComputedStyle(cadreDefilant).overflowX)) cadreDefilant = cadreDefilant.parentElement;
        const droite = cadreDefilant && cadreDefilant !== contenu ? cadreDefilant.getBoundingClientRect().right : r.right;
        return { texte: b.textContent.trim() || b.getAttribute('aria-label') || '', classe: b.getAttribute('class') || '', largeur: r.width, hauteur: r.height, droite };
      }),
    };
  });
  expect(mesures.largeurPage, `${nomEcran} : défilement horizontal`).toBeLessThanOrEqual(mesures.largeurFenetre);
  expect(mesures.boutons.length, `${nomEcran} : aucun bouton`).toBeGreaterThan(0);
  if (mesures.espaceEnfant) {
    expect(mesures.son, `${nomEcran} : bouton son absent`).not.toBeNull();
    expect(mesures.boutons.some((b) => b.classe.includes('bouton-son')), `${nomEcran} : bouton son non mesuré`).toBe(true);
    expect(['fixed', 'sticky'], `${nomEcran} : bouton son superposé au défilement`).not.toContain(mesures.son.position);
    expect(mesures.son.chevauches, `${nomEcran} : bouton son posé sur un élément`).toEqual([]);
    expect(mesures.son.dansBande && !mesures.son.dansCadre, `${nomEcran} : bouton son hors de la bande du haut`).toBe(true);
    expect(mesures.hauteurPage, `${nomEcran} : la fenêtre défile (le bouton son sortirait de la vue)`)
      .toBeLessThanOrEqual(mesures.hauteurFenetre);
  }
  for (const b of mesures.boutons) {
    // Charte (story #236) : toute zone touchable de l'espace enfant ≥ 56 px (TOUCHE_MIN), bouton discret « Parents »
    // compris ; les boutons du jeu gardent 64 px. Espace parent (hors espace enfant) : 48 px.
    const min = b.classe.includes('bouton-parent') ? (mesures.espaceEnfant ? TOUCHE_MIN : 48) : 64;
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

/** Petite boutique : montant attendu (total du panier, ou monnaie à rendre si une somme est donnée). */
export async function montantBoutique(page) {
  const prix = (await page.getByTestId('prix').allTextContents()).map((t) => Number.parseInt(t, 10));
  const total = prix.reduce((s, p) => s + p, 0);
  const paye = page.getByTestId('paye');
  if ((await paye.count()) === 0) return total;
  return Number((await paye.textContent()).match(/\d+/)[0]) - total;
}

/** Petite boutique : pose le montant avec le moins de pièces et billets possible. */
export async function composerMontant(page, montant) {
  let reste = montant;
  for (const v of [50, 20, 10, 5, 2, 1]) {
    while (reste >= v) {
      await page.getByRole('button', { name: `Poser ${v} €` }).click();
      reste -= v;
    }
  }
}

/** Petite boutique, division : somme à partager (parts du tas), nombre d'enfants et part de chacun. */
export async function partageBoutique(page) {
  const valeurs = await page.getByTestId('tas').getByRole('button').evaluateAll((bs) => bs.map((b) => Number(b.dataset.valeur)));
  const total = valeurs.reduce((s, v) => s + v, 0);
  const enfants = await page.getByTestId('enfant').count();
  return { parts: valeurs.length, total, enfants, chacun: total / enfants };
}

/** Petite boutique, division : distribue toutes les parts (une part touchée, puis un enfant, à tour de rôle). */
export async function distribuerParts(page) {
  const { parts, enfants } = await partageBoutique(page);
  for (let i = 0; i < parts; i++) {
    await page.getByTestId('tas').getByRole('button').first().click();
    await page.getByRole('button', { name: `Enfant ${(i % enfants) + 1}`, exact: true }).click();
  }
}

/** Bouton de réponse « n » ou « n € ». */
export const boutonReponse = (page, n) => page.getByRole('group', { name: 'Réponses' }).getByRole('button', { name: new RegExp(`^${n}( €)?$`) });

/** Dizaines et unités : répond juste à l'énoncé affiché (Composer, Lire ou Décomposer). */
export async function repondreDizaines(page) {
  const enonce = page.getByTestId('enonce-dizaines');
  const assemblage = enonce.getByTestId('assemblage');
  if ((await assemblage.count()) > 0) {
    const n = 10 * (await assemblage.getByTestId('barre').count()) + (await assemblage.getByTestId('cube').count());
    await boutonReponse(page, n).click();
    return;
  }
  const n = Number(await page.getByTestId('nombre-cible').textContent());
  const decomposer = (await page.getByRole('group', { name: 'Dizaines' }).count()) > 0;
  const [barre, cube] = decomposer ? ['Ajouter une dizaine', 'Ajouter une unité'] : ['Poser une barre', 'Poser un cube'];
  for (let i = 0; i < Math.floor(n / 10); i++) await page.getByRole('button', { name: barre }).click();
  for (let i = 0; i < n % 10; i++) await page.getByRole('button', { name: cube }).click();
  await page.getByRole('button', { name: 'Valider' }).click();
}
