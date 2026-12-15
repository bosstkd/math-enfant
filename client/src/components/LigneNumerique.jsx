import { useEffect, useRef, useState } from 'react';
import Dessin from './Dessin.jsx';
import useMouvementReduit from '../hooks/useMouvementReduit.js';
import { BOND, etapesSauts, etiquetteGraduation, graduations, marqueGraduation } from '../logique/grenouille.js';
import { SON_SAUT } from '../logique/sons.js';
import { jouerSon } from '../services/sons.js';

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

// Une graduation : bouton à toucher pendant l'énoncé, simple repère dans la correction (`etiquette` = texte
// affiché, `marque` = 'choisie' (réponse de l'enfant) / 'juste' (bonne arrivée) / null).
function Graduation({ valeur, choisie, onToucher, etiquette = String(valeur), marque = null }) {
  if (!onToucher) {
    return (
      <span
        className={`ligne-numerique__graduation${marque ? ` ligne-numerique__graduation--${marque}` : ''}`}
        data-testid="graduation"
        data-valeur={valeur}
        data-marque={marque ?? undefined}
      >
        {etiquette}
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
// Correction : `etiquette(v)` = texte d'une graduation, `marque(v)` = sa marque (choisie / juste / null).
export function LigneNumerique({
  fenetre,
  position,
  choisie = null,
  arcs = [],
  saut = null,
  onToucher,
  onFinSaut,
  libelle,
  etiquette = String,
  marque = () => null,
}) {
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
          <Graduation key={v} valeur={v} choisie={choisie === v} onToucher={onToucher} etiquette={etiquette(v)} marque={marque(v)} />
        ))}
      </div>
    </div>
  );
}

// Correction de la grenouille (`explication.grenouille`) : la grenouille fait chaque saut depuis le départ, arcs à
// l'appui, un son « saut » par saut (pendant l'indice comme avec la solution, ou tout de suite si c'est juste).
// Pendant l'indice, l'arrivée n'est jamais écrite : seules les graduations du départ et de la réponse de l'enfant
// gardent leur nombre, l'arrivée porte « ? », les autres sont des repères vides (l'enfant compte les sauts).
// La graduation touchée par l'enfant (`choisie`) est marquée ; avec la solution, la bonne arrivée l'est aussi,
// à côté. « Revoir » rejoue les sauts.
export function CorrectionGrenouille({ exercice, solution = false, choisie = null, libelle }) {
  const reduit = useMouvementReduit();
  // Tour de lecture (« Revoir » relance l'animation même pour un seul saut).
  const [tour, setTour] = useState(0);
  const etapes = etapesSauts(exercice);
  const total = etapes.length;
  // Sauts commencés ; hors mouvement réduit, le dernier commencé est en cours d'animation et `total + 1` = arrivée.
  const [fait, setFait] = useState(() => (!reduit && total > 0 ? 1 : 0));
  const positions = [exercice.depart, ...etapes];
  const vus = Math.min(fait, total);
  const position = positions[vus];
  const arcs = Array.from({ length: vus }, (_, i) => ({ de: positions[i], a: positions[i + 1] }));
  const animer = !reduit && fait >= 1 && fait <= total;
  const numero = tour * 100 + vus;
  const saut = animer ? { de: positions[vus - 1], a: positions[vus], numero } : null;
  const fini = reduit ? fait >= total : fait > total;
  const choix = { choisie, depart: exercice.depart, resultat: exercice.resultat, solution };

  // Un son par saut animé (une seule fois par saut, même en double rendu StrictMode).
  const sonJoue = useRef(null);
  useEffect(() => {
    if (!animer || sonJoue.current === numero) return;
    sonJoue.current = numero;
    jouerSon(SON_SAUT);
  }, [animer, numero]);

  return (
    <div
      className="correction-grenouille"
      data-testid="correction-grenouille"
      data-fait={vus}
      data-sauts={total}
      data-fini={fini}
      data-solution={solution}
      data-choisie={choisie ?? undefined}
    >
      <div className="correction-grenouille__scene" role="img" aria-label={libelle}>
        <LigneNumerique
          fenetre={exercice.fenetre}
          position={position}
          arcs={arcs}
          saut={saut}
          onFinSaut={() => setFait((f) => Math.min(total + 1, f + 1))}
          etiquette={(v) => etiquetteGraduation(v, choix)}
          marque={(v) => marqueGraduation(v, choix)}
        />
      </div>
      {reduit && !fini && (
        <button
          type="button"
          className="bouton-action bouton-action--secondaire bouton-revoir"
          onClick={() => {
            jouerSon(SON_SAUT);
            setFait((f) => Math.min(total, f + 1));
          }}
        >
          <Dessin nom="grenouille" /> Un saut
        </button>
      )}
      {fini && total > 0 && (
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
