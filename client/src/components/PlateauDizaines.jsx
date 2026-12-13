import BarreDix from './BarreDix.jsx';
import CubeUnite from './CubeUnite.jsx';
import { MAX_PAR_SORTE, poser, retirer } from '../logique/dizaines.js';

const range = (n) => Array.from({ length: n }, (_, i) => i);

// Plateau et réserve manipulables au toucher (jeu « Dizaines et unités », mode « Composer »).
// Toucher la réserve pose une barre de dix ou un cube sur le plateau ; toucher une pièce posée la retire.
// Au plus 9 barres et 9 cubes : le bouton de la réserve se désactive une fois la limite atteinte.
// Contrôlé : `valeur` = { dizaines, unites }, `onChange(nouvelleValeur)`. Le nombre obtenu n'est jamais affiché.
export default function PlateauDizaines({ valeur, onChange }) {
  return (
    <div className="plateau-dizaines">
      <div className="plateau-dizaines__plateau" aria-label="Plateau" role="group" data-testid="plateau">
        <ul className="plateau-dizaines__zone" aria-label="Barres posées">
          {range(valeur.dizaines).map((i) => (
            <li key={i}>
              <button type="button" className="bouton-piece bouton-piece--barre" aria-label="Retirer une barre" onClick={() => onChange(retirer(valeur, 'dizaines'))}>
                <BarreDix />
              </button>
            </li>
          ))}
        </ul>
        <ul className="plateau-dizaines__zone" aria-label="Cubes posés">
          {range(valeur.unites).map((i) => (
            <li key={i}>
              <button type="button" className="bouton-piece" aria-label="Retirer un cube" onClick={() => onChange(retirer(valeur, 'unites'))}>
                <CubeUnite />
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="plateau-dizaines__reserve" role="group" aria-label="Réserve">
        <button
          type="button"
          className="bouton-reserve"
          aria-label="Poser une barre"
          disabled={valeur.dizaines >= MAX_PAR_SORTE}
          onClick={() => onChange(poser(valeur, 'dizaines'))}
        >
          <BarreDix />
          <span aria-hidden="true">Barre</span>
        </button>
        <button
          type="button"
          className="bouton-reserve"
          aria-label="Poser un cube"
          disabled={valeur.unites >= MAX_PAR_SORTE}
          onClick={() => onChange(poser(valeur, 'unites'))}
        >
          <CubeUnite />
          <span aria-hidden="true">Cube</span>
        </button>
      </div>
    </div>
  );
}
