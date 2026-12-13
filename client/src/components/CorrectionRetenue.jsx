import { Fragment, useState } from 'react';
import Assemblage from './Assemblage.jsx';
import BarreDix from './BarreDix.jsx';
import CubeUnite from './CubeUnite.jsx';

// Correction animée d'un calcul avec retenue, dessinée avec les barres de dix et les cubes du jeu
// « Dizaines et unités ». Animation purement CSS (aucune minuterie, ≤ 5 s, coupée si l'enfant préfère
// moins de mouvement) ; « Revoir » remonte la scène (`key`) pour la rejouer depuis le début.
// `libelle` (lu par les lecteurs d'écran) ne donne pas le résultat pendant l'indice.

const repeter = (n, rendu) => Array.from({ length: n }, (_, i) => rendu(i));

// Addition : les nombres en barres et cubes, puis chaque groupe de 10 cubes se regroupe en une barre.
function Regroupement({ termes, dizaines, paquets, unites }) {
  return (
    <>
      <div className="retenue__nombres">
        {termes.map((t, i) => (
          <Fragment key={i}>
            {i > 0 && (
              <span className="retenue__signe" aria-hidden="true">
                +
              </span>
            )}
            <Assemblage {...t} />
          </Fragment>
        ))}
      </div>
      <div className="retenue__etape retenue__etape--apparait" data-testid="etape-regroupement">
        <span className="assemblage__barres">{repeter(dizaines, (i) => <BarreDix key={i} />)}</span>
        {repeter(paquets, (i) => (
          <span key={i} className="retenue__echange" data-testid="regroupement">
            <span className="retenue__dix retenue__dix--regroupe">{repeter(10, (j) => <CubeUnite key={j} />)}</span>
            <BarreDix className="retenue__barre-nouvelle" />
          </span>
        ))}
        {unites > 0 && <span className="assemblage__cubes">{repeter(unites, (i) => <CubeUnite key={i} />)}</span>}
      </div>
    </>
  );
}

// Soustraction : une barre du premier nombre se transforme en 10 cubes, puis on enlève le second nombre
// (barres et cubes enlevés pâlis, comme les objets barrés de la correction habituelle).
function Echange({ depart, enleve }) {
  const gardees = depart.dizaines - 1 - enleve.dizaines;
  const enlevee = (i) => <BarreDix key={i} className="retenue__enleve" />;
  return (
    <div className="retenue__etape retenue__etape--echange">
      <span className="assemblage__barres">
        {repeter(gardees, (i) => <BarreDix key={i} />)}
        {repeter(enleve.dizaines, enlevee)}
      </span>
      <span className="retenue__echange" data-testid="echange">
        <BarreDix className="retenue__barre-echangee" />
        <span className="retenue__dix retenue__dix--echange">
          {repeter(10, (j) => (
            <CubeUnite key={j} className={j >= 10 - enleve.unites + depart.unites ? 'retenue__enleve' : ''} />
          ))}
        </span>
      </span>
      {depart.unites > 0 && (
        <span className="assemblage__cubes">
          {repeter(depart.unites, (i) => <CubeUnite key={i} className="retenue__enleve" />)}
        </span>
      )}
    </div>
  );
}

export default function CorrectionRetenue({ retenue, libelle }) {
  const [tour, setTour] = useState(0);
  return (
    <div className="retenue">
      <div
        key={tour}
        className={`retenue__scene retenue__scene--${retenue.type}`}
        role="img"
        aria-label={libelle}
        data-testid="retenue"
        data-type={retenue.type}
        data-tour={tour}
      >
        {retenue.type === 'regroupement' ? <Regroupement {...retenue} /> : <Echange {...retenue} />}
      </div>
      <button type="button" className="bouton-action bouton-action--secondaire bouton-revoir" onClick={() => setTour((t) => t + 1)}>
        Revoir
      </button>
    </div>
  );
}
