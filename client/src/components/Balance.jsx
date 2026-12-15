import Dessin from './Dessin.jsx';
import { inclinaison } from '../logique/balance.js';

// Jeu « La balance » : deux plateaux posés sur un fléau. Le fléau penche du côté le plus lourd (angle de
// `inclinaison`), les plateaux suivent (montent / descendent). Transition CSS seule (aucune minuterie) ;
// mouvement réduit : la position change sans transition (règle `prefers-reduced-motion`).

// Déplacement vertical d'un plateau (px) par degré d'inclinaison.
export const PX_PAR_DEGRE = 2;

// Objets d'un plateau : `nombre` objets dont les `ajoutes` derniers sont marqués comme posés par l'enfant.
function Objets({ nombre, ajoutes = 0, objet }) {
  return (
    <span className="balance__objets">
      {Array.from({ length: nombre }, (_, i) => (
        <span
          key={i}
          className={i >= nombre - ajoutes ? 'balance__objet balance__objet--ajoute' : 'balance__objet'}
          data-testid="objet-balance"
        >
          <Dessin nom={objet} />
        </span>
      ))}
    </span>
  );
}

// `gauche` = plateau fixe, `droite` = plateau manipulé (dont `ajoutes` objets posés par l'enfant).
// `libelle` : nom accessible de la scène (« 8 à gauche, 5 à droite »).
export function SceneBalance({ gauche, droite, ajoutes = 0, objet, libelle }) {
  const { penche, angle } = inclinaison(gauche, droite);
  const decalage = angle * PX_PAR_DEGRE;
  return (
    <div className="balance" data-testid="balance" data-penche={penche} data-angle={angle} role="img" aria-label={libelle}>
      <div className="balance__plateaux">
        <div
          className="balance__plateau"
          data-testid="plateau-gauche"
          data-nombre={gauche}
          style={{ transform: `translateY(${-decalage}px)` }}
        >
          <Objets nombre={gauche} objet={objet} />
        </div>
        <div
          className="balance__plateau"
          data-testid="plateau-droite"
          data-nombre={droite}
          style={{ transform: `translateY(${decalage}px)` }}
        >
          <Objets nombre={droite} ajoutes={ajoutes} objet={objet} />
        </div>
      </div>
      <div className="balance__fleau" data-testid="fleau" style={{ transform: `rotate(${angle}deg)` }} />
      <div className="balance__pied" />
    </div>
  );
}
