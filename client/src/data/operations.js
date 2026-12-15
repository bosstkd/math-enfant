import { ID_DIZAINES, IDS_NOTIONS, IDS_OPERATIONS } from '../../../partage/referentiel.js';

// Les identifiants (opérations, notions) viennent du référentiel commun au serveur : partage/referentiel.js.
// Ici, seulement l'affichage : libellé, symbole et couleur de chaque opération / notion (variable du thème,
// src/theme.css : fond des gros boutons à texte blanc, contraste testé par test/theme.test.js).
const AFFICHAGE = {
  addition: { libelle: 'Addition', symbole: '+', couleur: 'var(--couleur-addition)' },
  soustraction: { libelle: 'Soustraction', symbole: '−', couleur: 'var(--couleur-soustraction)' },
  multiplication: { libelle: 'Multiplication', symbole: '×', couleur: 'var(--couleur-multiplication)' },
  division: { libelle: 'Division', symbole: '÷', couleur: 'var(--couleur-division)' },
  [ID_DIZAINES]: { libelle: 'Dizaines et unités', symbole: '10', couleur: 'var(--couleur-dizaines)' },
};

const decrire = (id) => ({ id, ...AFFICHAGE[id] });

// Les quatre opérations proposées à l'enfant. `id` sert dans l'URL (/operation/:id).
export const OPERATIONS = IDS_OPERATIONS.map(decrire);

export function trouverOperation(id) {
  return OPERATIONS.find((op) => op.id === id);
}

// Jeu « Dizaines et unités » : suivi dans la progression comme une notion à part entière (`id` = clé de progression),
// mais ce n'est pas une opération (pas de réglage parent propre : proposé si l'addition ou la soustraction est active).
export const JEU_DIZAINES = decrire(ID_DIZAINES);

// Notions du tableau de progression (et clés de progression) : les quatre opérations puis le jeu des dizaines.
export const NOTIONS = IDS_NOTIONS.map(decrire);
