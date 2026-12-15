// @vitest-environment node
// jsdom ne calcule pas la mise en page : on vérifie les règles CSS qui garantissent
// la taille minimale des boutons et l'absence de défilement horizontal à 360 px.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
// Variables du thème (story #236) : les valeurs de styles.css passent par src/theme.css, résolues ici.
const theme = readFileSync(new URL('../src/theme.css', import.meta.url), 'utf8');
const variables = Object.fromEntries([...theme.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const resoudre = (valeur) => {
  let v = valeur;
  for (let i = 0; i < 10 && /var\(--/.test(v); i += 1) {
    // Variable locale (--couleur posée par une page) : laissée telle quelle.
    v = v.replace(/var\((--[\w-]+)\)/g, (tout, nom) => variables[nom] ?? tout);
  }
  return v;
};

function regle(selecteur) {
  const echappe = selecteur.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = css.match(new RegExp(`(?:^|\\n)${echappe}\\s*\\{([^}]*)\\}`));
  if (!m) throw new Error(`Règle ${selecteur} introuvable`);
  return Object.fromEntries(
    m[1]
      .split(';')
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => {
        const i = d.indexOf(':');
        const propriete = d.slice(0, i).trim();
        // Les variables locales (--couleur d'une opération) restent telles quelles.
        return [propriete, propriete.startsWith('--') ? d.slice(i + 1).trim() : resoudre(d.slice(i + 1).trim())];
      }),
  );
}

const px = (v) => Number.parseFloat(v);

describe('Mise en page responsive', () => {
  it('les boutons mesurent au moins 64×64 px', () => {
    const bouton = regle('.bouton-operation');
    expect(px(bouton['min-width'])).toBeGreaterThanOrEqual(64);
    expect(px(bouton['min-height'])).toBeGreaterThanOrEqual(64);
  });

  it('la grille tient dans 360 px avec des boutons d’au moins 64 px de large', () => {
    const page = regle('.page');
    const grille = regle('.grille-operations');
    expect(grille['grid-template-columns']).toBe('repeat(2, minmax(0, 1fr))');
    expect(page.width).toBe('100%');
    const largeurColonne = (360 - 2 * px(page.padding) - px(grille.gap)) / 2;
    expect(largeurColonne).toBeGreaterThanOrEqual(64);
  });

  it('aucune largeur fixe ne dépasse 360 px', () => {
    const largeurs = [...css.matchAll(/(?:^|[\s;{])(?:min-)?width:\s*(\d+)px/g)].map((m) => Number(m[1]));
    for (const l of largeurs) expect(l).toBeLessThanOrEqual(360);
  });
});

describe('Exercices', () => {
  it('les boutons de réponse mesurent au moins 64×64 px et tiennent à 3 dans 360 px', () => {
    const bouton = regle('.bouton-reponse');
    expect(px(bouton['min-width'])).toBeGreaterThanOrEqual(64);
    expect(px(bouton['min-height'])).toBeGreaterThanOrEqual(64);
    const grille = regle('.exercice__reponses');
    expect(grille['grid-template-columns']).toBe('repeat(3, minmax(0, 1fr))');
    const largeur = (360 - 2 * px(regle('.page').padding) - 2 * px(grille.gap)) / 3;
    expect(largeur).toBeGreaterThanOrEqual(64);
  });

  it('le bouton Rejouer mesure au moins 64×64 px', () => {
    const bouton = regle('.bouton-rejouer');
    expect(px(bouton['min-width'])).toBeGreaterThanOrEqual(64);
    expect(px(bouton['min-height'])).toBeGreaterThanOrEqual(64);
  });
});

describe('Correction', () => {
  it('les boutons Réessayer / Suivant mesurent au moins 64×64 px et tiennent à 2 dans 360 px', () => {
    const bouton = regle('.bouton-action');
    expect(px(bouton['min-width'])).toBeGreaterThanOrEqual(64);
    expect(px(bouton['min-height'])).toBeGreaterThanOrEqual(64);
    const actions = regle('.feedback__actions');
    expect((360 - 2 * px(regle('.page').padding) - px(actions.gap)) / 2).toBeGreaterThanOrEqual(64);
  });

  it('les groupes d’objets passent à la ligne au lieu de déborder', () => {
    expect(regle('.illustration')['flex-wrap']).toBe('wrap');
    expect(regle('.illustration__groupe')['flex-wrap']).toBe('wrap');
    expect(regle('.illustration__groupe')['max-width']).toBe('100%');
    // Paquet (dizaine ou groupe entier) : un objet + son nombre, sur une seule ligne.
    expect(regle('.illustration__paquet').display).toBe('inline-flex');
    expect(regle('.illustration__nombre')['font-weight']).toBe('bold');
  });
});

describe('Tableau de progression', () => {
  it('le bouton « Mes progrès » mesure au moins 64×64 px', () => {
    const bouton = regle('.bouton-progres');
    expect(px(bouton['min-width'])).toBeGreaterThanOrEqual(64);
    expect(px(bouton['min-height'])).toBeGreaterThanOrEqual(64);
  });

  it('une seule colonne souple : pas de défilement horizontal à 360 px', () => {
    expect(regle('.tableau-progression')['grid-template-columns']).toBe('minmax(0, 1fr)');
    expect(regle('.tableau-progression__ligne')['grid-template-columns']).toBe('auto minmax(0, 1fr)');
  });
});

describe('Mode parent', () => {
  it('le bouton « Parents » reste touchable (≥ 48 px) et le tableau tient dans 360 px', () => {
    const bouton = regle('.bouton-parent');
    expect(px(bouton['min-width'])).toBeGreaterThanOrEqual(48);
    expect(px(bouton['min-height'])).toBeGreaterThanOrEqual(48);
    expect(regle('.tableau-parent')['grid-template-columns']).toBe('minmax(0, 1fr)');
    expect(regle('.tableau-parent__ligne')['grid-template-columns']).toBe('auto minmax(0, 1fr)');
    expect(regle('.controle-parental__champ').width).toBe('100%');
  });
});

describe('Petite boutique', () => {
  it('carte, Valider, pièces et billets : zones tactiles ≥ 64 px (critère : ≥ 48 px)', () => {
    for (const s of ['.carte-jeu', '.bouton-valider', '.bouton-argent']) {
      expect(px(regle(s)['min-width']), s).toBeGreaterThanOrEqual(64);
      expect(px(regle(s)['min-height']), s).toBeGreaterThanOrEqual(64);
    }
  });

  it('réserve à 3 colonnes et plateau qui passe à la ligne : rien ne déborde à 360 px', () => {
    const reserve = regle('.porte-monnaie__reserve');
    expect(reserve['grid-template-columns']).toBe('repeat(3, minmax(0, 1fr))');
    expect((360 - 2 * px(regle('.page').padding) - 2 * px(reserve.gap)) / 3).toBeGreaterThanOrEqual(64);
    expect(regle('.porte-monnaie__plateau')['flex-wrap']).toBe('wrap');
    expect(regle('.boutique__panier')['flex-wrap']).toBe('wrap');
    expect(regle('.article')['min-width']).toBe('0');
  });

  it('partage (division) : parts et enfants touchables ≥ 64 px, grilles qui tiennent dans 360 px', () => {
    for (const s of ['.bouton-part', '.bouton-enfant']) {
      expect(px(regle(s)['min-width']), s).toBeGreaterThanOrEqual(64);
      expect(px(regle(s)['min-height']), s).toBeGreaterThanOrEqual(64);
    }
    expect(regle('.partage__tas')['grid-template-columns']).toBe('repeat(auto-fill, minmax(76px, 1fr))');
    expect(regle('.partage__enfants')['grid-template-columns']).toBe('repeat(auto-fit, minmax(96px, 1fr))');
    const largeur = 360 - 2 * px(regle('.page').padding);
    expect(largeur - 2 * px(regle('.partage__tas').padding) - 8).toBeGreaterThanOrEqual(76);
    expect(largeur).toBeGreaterThanOrEqual(96);
    expect(regle('.partage__recu')['flex-wrap']).toBe('wrap');
    expect(regle('.partage__enfant')['min-width']).toBe('0');
  });
});

describe('Dizaines et unités', () => {
  it('boutons du jeu (modes, réserve, pièces posées, compteurs) d’au moins 64×64 px', () => {
    for (const s of ['.bouton-mode', '.bouton-reserve', '.bouton-piece', '.bouton-compteur']) {
      expect(px(regle(s)['min-width']), s).toBeGreaterThanOrEqual(64);
      expect(px(regle(s)['min-height']), s).toBeGreaterThanOrEqual(64);
    }
  });

  it('les 3 modes et la réserve tiennent dans 360 px ; plateau et assemblage passent à la ligne', () => {
    const padding = px(regle('.page').padding);
    const modes = regle('.dizaines__modes');
    expect(modes['grid-template-columns']).toBe('repeat(3, minmax(0, 1fr))');
    expect((360 - 2 * padding - 2 * px(modes.gap)) / 3).toBeGreaterThanOrEqual(64);
    const reserve = regle('.plateau-dizaines__reserve');
    expect(reserve['grid-template-columns']).toBe('repeat(2, minmax(0, 1fr))');
    expect(regle('.plateau-dizaines__zone')['flex-wrap']).toBe('wrap');
    expect(regle('.assemblage')['flex-wrap']).toBe('wrap');
    // compteur : libellé + bouton 64 + valeur 48 + bouton 64, marges et espaces compris
    const compteur = regle('.compteur');
    expect(compteur['grid-template-columns']).toBe('minmax(0, 1fr) 64px 48px 64px');
    const fixe = 64 + 48 + 64 + 3 * px(compteur.gap) + 2 * px(compteur.padding);
    expect(360 - 2 * padding - fixe).toBeGreaterThanOrEqual(100);
  });
});

describe('Correction avec retenue', () => {
  const secondes = (v) => (v.endsWith('ms') ? Number.parseFloat(v) / 1000 : Number.parseFloat(v));
  const reglesAnimees = [...css.matchAll(/(?:^|\n)(\.retenue[\w-]*)\s*\{([^}]*)\}/g)]
    .map((m) => m[1])
    .filter((sel) => regle(sel)['animation-name']);

  it('chaque animation se termine en 5 secondes au plus', () => {
    expect(reglesAnimees.length).toBeGreaterThanOrEqual(5);
    for (const sel of reglesAnimees) {
      const r = regle(sel);
      expect(r.animation, sel).toBeUndefined();
      expect(r['animation-iteration-count'] ?? '1', sel).toBe('1');
      expect(secondes(r['animation-delay'] ?? '0s') + secondes(r['animation-duration']), sel).toBeLessThanOrEqual(5);
    }
  });

  it('mouvement réduit : animations coupées (état final affiché)', () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.retenue__scene \* \{\s*animation: none;/);
  });

  it('le bouton « Revoir » mesure au moins 64 px', () => {
    const bouton = regle('.bouton-action');
    expect(px(bouton['min-height'])).toBeGreaterThanOrEqual(64);
    expect(px(regle('.bouton-revoir')['max-width'])).toBeGreaterThanOrEqual(64);
  });
});


describe('Album, présentation et mascotte animée', () => {
  it('boutons « Mon album » et « Présentation » d’au moins 64×64 px', () => {
    for (const s of ['.bouton-album', '.bouton-presentation']) {
      expect(px(regle(s)['min-width']), s).toBeGreaterThanOrEqual(64);
      expect(px(regle(s)['min-height']), s).toBeGreaterThanOrEqual(64);
    }
  });

  it('album : 4 colonnes souples qui tiennent dans 360 px', () => {
    expect(regle('.album__grille')['grid-template-columns']).toBe('repeat(4, minmax(0, 1fr))');
    expect(regle('.album__case')['min-width']).toBe('0');
    expect(regle('.autocollant').width).toBe('100%');
  });

  it('gestes de Pilou : courts (≤ 3 s), jamais en boucle, coupés si mouvement réduit', () => {
    const secondes = (v) => Number.parseFloat(v) / (v.endsWith('ms') ? 1000 : 1);
    for (const s of ['.mascotte--curieuse .mascotte__aile--droite', '.mascotte--contente .mascotte__corps', '.mascotte--encourageante .mascotte__corps']) {
      const r = regle(s);
      expect(r['animation-name'], s).toMatch(/^mascotte-/);
      const repetitions = Number(r['animation-iteration-count']);
      expect(Number.isInteger(repetitions), s).toBe(true);
      expect(secondes(r['animation-duration']) * repetitions, s).toBeLessThanOrEqual(3);
    }
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.mascotte \* \{\s*animation: none;/);
  });
});

describe('Bouton son', () => {
  it('toujours à portée : dans la bande du haut, hors du défilement ; seul le contenu défile (story #235)', () => {
    const son = regle('.bouton-son');
    const espace = regle('.espace-enfant');
    const bande = regle('.espace-enfant__bande');
    const contenu = regle('.espace-enfant__contenu');
    // l'espace enfant occupe exactement la fenêtre : la page elle-même ne défile pas
    expect(espace.display).toBe('flex');
    expect(espace['flex-direction']).toBe('column');
    expect(espace.height).toBe('100dvh');
    expect(espace.overflow).toBeUndefined();
    // bande de hauteur fixe, sans défilement, qui contient tout le bouton : rien de la page ne passe dessous
    expect(bande.flex).toBe('0 0 72px');
    expect(bande.overflow).toBeUndefined();
    expect(px(son.height)).toBeLessThanOrEqual(72);
    expect(son.position).toBe('relative');
    // le contenu, seul, défile dans son cadre (il ne peut pas remonter sous la bande)
    expect(contenu['overflow-y']).toBe('auto');
    expect(contenu['min-height']).toBe('0');
    // repère des éléments en position absolue : sans lui, ils échappent au cadre et font défiler la fenêtre
    expect(contenu.position).toBe('relative');
    expect(px(son['min-width'])).toBeGreaterThanOrEqual(64);
    expect(px(son['min-height'])).toBeGreaterThanOrEqual(64);
    // aucun élément fixe ou collant dans l'application (il pourrait masquer un élément une fois la page défilée)
    expect(css).not.toMatch(/position:\s*(fixed|sticky)/);
  });
});

describe("Carte d'aventure (story #237)", () => {
  it('entrée des mondes courte, jamais en boucle, et carte statique avec le mouvement réduit', () => {
    const r = regle('.carte-aventure .bouton-operation');
    expect(r['animation-name']).toBe('monde-apparaitre');
    expect(Number.parseFloat(r['animation-duration'])).toBeLessThanOrEqual(1);
    expect(r['animation-iteration-count'] ?? '1').toBe('1');
    expect(r['animation-fill-mode']).toBe('backwards');
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.carte-aventure \.bouton-operation \{\s*animation: none;/);
  });

  it('fond de carte et décor des mondes : variables du thème, illustration qui ne déborde pas', () => {
    expect(regle('.carte-aventure')['background-image']).toBe("url('./assets/mondes/carte.svg')");
    const decor = regle('.decor-monde');
    expect(decor['background-image']).toBe('none'); // --fond-monde, remplacé par chaque écran d'opération
    expect(decor['background-size']).toMatch(/^100% /);
    expect(px(decor['padding-bottom'])).toBeGreaterThanOrEqual(px(decor['background-size'].split(' ')[1]));
    expect(regle('.monde__image').width).toBe('100%');
  });
});
