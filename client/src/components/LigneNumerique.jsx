import { useEffect, useRef, useState } from 'react';
import Dessin from './Dessin.jsx';
import useMouvementReduit from '../hooks/useMouvementReduit.js';
import { BOND, etapesSauts, graduations } from '../logique/grenouille.js';

// Jeu « La grenouille qui saute » : ligne numérique (au plus 21 graduations, défilement horizontal dans son cadre
// sur téléphone) et grenouille. Composants sans minuterie : chaque saut est une animation CSS ; la fin d'un saut
// (`animationend`) lance le suivant. Mouvement réduit : aucune animation, la grenouille avance d'un saut à chaque
// toucher de « Un saut ».

// Position (en % de la piste) du milieu de la graduation `valeur`.
const pourcent = (valeur, [debut, fin]) => ((valeur - debut) / (fin - debut + 1)) * 100;
const largeurCase = ([debut, fin]) => 100 / (fin - debut + 1);

// Classe d'animation d'un saut, d'après son déplacement signé : 1 ou 10 graduations, en avant ou en arrière.
const CLASSES_SAUT = { 1: 'grenouille-avant-1', '-1': 'grenouille-arriere-1', 10: 'grenouille-avant-10', '-10': 'grenouille-arriere-10' };
const classeSaut = (de, a) => CLASSES_SAUT[Math.sign(a - de) * (Math.abs(a - de) >= BOND ? BOND : 1)];

// Une graduation : bouton à toucher pendant l'énoncé, simple repère dans la correction.
function Graduation({ valeur, choisie, onToucher }) {
  if (!onToucher) {
    return (
      <span className="ligne-numerique__graduation" data-testid="graduation" data-valeur={valeur}>
        {valeur}
      </span>
    );
  }
  return (
    <button
      type="button"
      className="bouton-graduation"
      data-testid="graduation"
      data-valeur={valeur}
      aria-pressed={choisie}
      onClick={() => onToucher(valeur)}
    >
      {valeur}
    </button>
  );
}

// Ligne numérique : graduations (boutons si `onToucher`, sinon simples repères), arcs des sauts déjà faits,
// grenouille sur `position`. `saut` = { de, a, numero } du saut en cours d'animation (ou null).
export function LigneNumerique({ fenetre, position, choisie = null, arcs = [], saut = null, onToucher, onFinSaut, libelle }) {
  const cadre = useRef(null);
  const valeurs = graduations(fenetre);

  // La grenouille reste visible : le cadre défile pour la centrer (sans animation de défilement).
  useEffect(() => {
    const el = cadre.current;
    if (!el) return;
    const milieu = ((pourcent(position, fenetre) + largeurCase(fenetre) / 2) / 100) * el.scrollWidth;
    el.scrollLeft = Math.max(0, milieu - el.clientWidth / 2);
  }, [position, fenetre]);

  return (
    <div
      ref={cadre}
      className="ligne-numerique"
      data-testid="ligne-numerique"
      data-debut={fenetre[0]}
      data-fin={fenetre[1]}
      role="group"
      aria-label={libelle}
    >
      <div className="ligne-numerique__piste">
        {arcs.map((arc, i) => (
          <span
            key={i}
            aria-hidden="true"
            className="ligne-numerique__arc"
            data-testid="arc"
            data-de={arc.de}
            data-a={arc.a}
            style={{
              left: `${pourcent(Math.min(arc.de, arc.a), fenetre) + largeurCase(fenetre) / 2}%`,
              width: `${Math.abs(arc.a - arc.de) * largeurCase(fenetre)}%`,
            }}
          />
        ))}
        <span
          key={saut ? saut.numero : -1}
          aria-hidden="true"
          className={saut ? `grenouille ${classeSaut(saut.de, saut.a)}` : 'grenouille'}
          data-testid="grenouille"
          data-position={position}
          style={{ left: `${pourcent(position, fenetre)}%`, width: `${largeurCase(fenetre)}%` }}
          onAnimationEnd={saut ? onFinSaut : undefined}
        >
          <Dessin nom="grenouille" />
        </span>
        {valeurs.map((v) => (
          <Graduation key={v} valeur={v} choisie={choisie === v} onToucher={onToucher} />
        ))}
      </div>
    </div>
  );
}

// Correction de la grenouille (`explication.grenouille`) : pendant l'indice, la grenouille attend sur le départ
// (aucun saut fait : l'arrivée n'est jamais montrée) ; avec la solution (ou une réponse juste), elle fait chaque saut
// jusqu'au bon résultat, arcs à l'appui. « Revoir » rejoue les sauts.
export function CorrectionGrenouille({ exercice, montrer = false, libelle }) {
  const reduit = useMouvementReduit();
  // Tour de lecture (« Revoir » relance l'animation même pour un seul saut).
  const [tour, setTour] = useState(0);
  const etapes = etapesSauts(exercice);
  // Sauts commencés ; hors mouvement réduit, le dernier commencé est en cours d'animation et `total + 1` = arrivée.
  const [fait, setFait] = useState(() => (montrer && !reduit && etapes.length > 0 ? 1 : 0));
  const total = etapes.length;
  const positions = [exercice.depart, ...etapes];
  const vus = montrer ? Math.min(fait, total) : 0;
  const position = positions[vus];
  const arcs = Array.from({ length: vus }, (_, i) => ({ de: positions[i], a: positions[i + 1] }));
  const animer = montrer && !reduit && fait >= 1 && fait <= total;
  const saut = animer ? { de: positions[vus - 1], a: positions[vus], numero: tour * 100 + vus } : null;
  const fini = reduit ? fait >= total : fait > total;

  return (
    <div className="correction-grenouille" data-testid="correction-grenouille" data-fait={vus} data-sauts={total} data-fini={montrer && fini}>
      <div className="correction-grenouille__scene" role="img" aria-label={libelle}>
        <LigneNumerique
          fenetre={exercice.fenetre}
          position={position}
          arcs={arcs}
          saut={saut}
          onFinSaut={() => setFait((f) => Math.min(total + 1, f + 1))}
        />
      </div>
      {montrer && reduit && !fini && (
        <button type="button" className="bouton-action bouton-action--secondaire bouton-revoir" onClick={() => setFait((f) => Math.min(total, f + 1))}>
          <Dessin nom="grenouille" /> Un saut
        </button>
      )}
      {montrer && fini && total > 0 && (
        <button
          type="button"
          className="bouton-action bouton-action--secondaire bouton-revoir"
          onClick={() => {
            setTour((t) => t + 1);
            setFait(reduit ? 0 : 1);
          }}
        >
          <Dessin nom="boucle" /> Revoir
        </button>
      )}
    </div>
  );
}
