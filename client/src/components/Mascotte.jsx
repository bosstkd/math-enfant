import { useState } from 'react';
import { jouerSon } from '../services/sons.js';

// Mascotte « Pilou » : petit hibou dessiné en SVG, accompagné d'une bulle de message.
// `humeur` : état animé (CSS seul, quelques mouvements puis repos, coupé si mouvement réduit) :
// - `neutre` (défaut) : posé ;
// - `presente` : salue d'une aile (présentation d'un jeu) ;
// - `joie` : yeux rieurs, joues roses, ailes levées, petit saut (bonne réponse, fin de série) ;
// - `encourage` : sourire, aile levée « pouce », hochement de tête (réponse à revoir).
// Aucun état triste ni fâché : il n'en existe pas de dessin.
// Toucher Pilou : il répond par son « hou-hou » (services/sons.js) et un salut animé (`mascotte--coucou`,
// rejoué à chaque toucher), équivalent visuel du son.
export const HUMEURS = ['neutre', 'presente', 'joie', 'encourage'];

export default function Mascotte({ message, humeur = 'neutre' }) {
  const etat = HUMEURS.includes(humeur) ? humeur : 'neutre';
  const [coucou, setCoucou] = useState(0);
  const toucher = () => {
    jouerSon('mascotte');
    setCoucou(coucou + 1);
  };
  const rieur = etat === 'joie';
  return (
    <div
      className={`mascotte mascotte--${etat}${coucou > 0 ? ' mascotte--coucou' : ''}`}
      data-testid="mascotte"
      data-humeur={etat}
      data-coucou={coucou}
    >
      <svg key={coucou} className="mascotte__dessin" onClick={toucher} viewBox="0 0 100 100" role="img" aria-label="Pilou, la mascotte hibou">
        <g className="mascotte__corps">
          <ellipse
            className="mascotte__aile mascotte__aile--gauche"
            cx="16"
            cy={rieur ? 50 : 64}
            rx="9"
            ry="18"
            fill="#7f5539"
            transform={rieur ? 'rotate(30 16 50)' : undefined}
          />
          <ellipse
            className="mascotte__aile mascotte__aile--droite"
            cx="84"
            cy={etat === 'neutre' ? 64 : 50}
            rx="9"
            ry="18"
            fill="#7f5539"
            transform={etat === 'neutre' ? undefined : 'rotate(-30 84 50)'}
          />
          <ellipse cx="50" cy="58" rx="36" ry="38" fill="#a47148" />
          <ellipse cx="50" cy="68" rx="22" ry="24" fill="#e6ccb2" />
          <polygon points="18,26 30,36 22,44" fill="#a47148" />
          <polygon points="82,26 70,36 78,44" fill="#a47148" />
          <circle cx="36" cy="44" r="13" fill="#fff" />
          <circle cx="64" cy="44" r="13" fill="#fff" />
          {rieur ? (
            <>
              <path d="M30 46 Q36 38 42 46" fill="none" stroke="#3d2c1e" strokeWidth="3" strokeLinecap="round" />
              <path d="M58 46 Q64 38 70 46" fill="none" stroke="#3d2c1e" strokeWidth="3" strokeLinecap="round" />
              <circle cx="28" cy="58" r="4" fill="#ffafcc" />
              <circle cx="72" cy="58" r="4" fill="#ffafcc" />
            </>
          ) : (
            <>
              <circle cx="38" cy="45" r="6" fill="#3d2c1e" />
              <circle cx="62" cy="45" r="6" fill="#3d2c1e" />
            </>
          )}
          <polygon points="45,56 55,56 50,64" fill="#ffb703" />
          {etat !== 'neutre' && (
            <path d="M42 70 Q50 77 58 70" fill="none" stroke="#3d2c1e" strokeWidth="2.5" strokeLinecap="round" />
          )}
        </g>
      </svg>
      <p className="mascotte__bulle">{message}</p>
    </div>
  );
}
