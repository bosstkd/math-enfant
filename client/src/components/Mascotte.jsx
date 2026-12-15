import { useEffect, useRef, useState } from 'react';
import useMouvementReduit from '../hooks/useMouvementReduit.js';
import { CONFETTIS, celebrationAnimee, expressionValide } from '../logique/mascotte.js';
import { SON_CELEBRATION, jouerSon } from '../services/sons.js';

// Mascotte « Pilou » (story #238) : un seul composant pour tous les écrans, exercices et jeux.
// `expression` (logique/mascotte.js) : `neutre` (repos), `curieuse`, `contente`, `encourageante` — un dessin
// différent chacun (yeux, sourcils, ailes, tête) et un petit geste CSS (coupé si mouvement réduit : l'image change seule).
// Aucune expression triste, fâchée ou moqueuse : il n'en existe pas de dessin ; chaque bouche est un sourire.
// `celebration` : événement de fête (bonne réponse, autocollant gagné) ; chaque nouvelle valeur vraie joue le son
// « celebration » (service de sons centralisé : muet si son coupé) et des confettis < 2 s, sur un calque sans
// pointeur (jamais bloquant). Mouvement réduit : aucun confetti.
// Toucher Pilou : il répond par son « hou-hou » et un salut animé (`mascotte--coucou`, rejoué à chaque toucher).
export { EXPRESSIONS, EXPRESSIONS_PILOU } from '../logique/mascotte.js';

// Couleurs des confettis (dessin d'illustration, comme le hibou).
const COULEURS_CONFETTIS = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93'];

// Formes des confettis (indice `forme` de logique/mascotte.js) : rond, carré, étoile.
const FORMES_CONFETTIS = [
  (couleur) => <circle cx="0" cy="0" r="4" fill={couleur} />,
  (couleur) => <rect x="-3.5" y="-3.5" width="7" height="7" rx="1" fill={couleur} />,
  (couleur) => <polygon points="0,-5 1.4,-1.6 5,-1.2 2.2,1.2 3,5 0,3 -3,5 -2.2,1.2 -5,-1.2 -1.4,-1.6" fill={couleur} />,
];

// Calque de fête : un SVG sur Pilou, sans pointeur (styles.css), un groupe par confetti placé par `transform`.
function Celebration() {
  return (
    <svg className="celebration" data-testid="celebration" aria-hidden="true" viewBox="0 0 100 100">
      {CONFETTIS.map((c, i) => (
        <g key={i} transform={`translate(${c.x} 0)`}>
          <g className="celebration__confetti" data-vague={c.vague}>
            {FORMES_CONFETTIS[c.forme](COULEURS_CONFETTIS[i % COULEURS_CONFETTIS.length])}
          </g>
        </g>
      ))}
    </svg>
  );
}

const TRAIT = { fill: 'none', stroke: '#3d2c1e', strokeLinecap: 'round' };

// Yeux, sourcils et bouche de chaque expression (la bouche est toujours un sourire : point de contrôle plus bas
// que ses extrémités, vérifié par test/mascotte.test.jsx).
function Visage({ expression }) {
  if (expression === 'contente') {
    return (
      <g data-trait="yeux-rieurs">
        <path d="M30 46 Q36 38 42 46" {...TRAIT} strokeWidth="3" />
        <path d="M58 46 Q64 38 70 46" {...TRAIT} strokeWidth="3" />
        <circle cx="28" cy="58" r="4" fill="#ffafcc" />
        <circle cx="72" cy="58" r="4" fill="#ffafcc" />
        <path className="mascotte__bouche" d="M40 69 Q50 80 60 69" {...TRAIT} strokeWidth="2.5" />
      </g>
    );
  }
  if (expression === 'encourageante') {
    return (
      <g data-trait="yeux-doux">
        <circle cx="38" cy="45" r="6" fill="#3d2c1e" />
        <circle cx="62" cy="45" r="6" fill="#3d2c1e" />
        <circle cx="40" cy="43" r="2" fill="#fff" />
        <circle cx="64" cy="43" r="2" fill="#fff" />
        <circle cx="28" cy="58" r="3" fill="#ffafcc" />
        <circle cx="72" cy="58" r="3" fill="#ffafcc" />
        <path className="mascotte__bouche" d="M42 70 Q50 77 58 70" {...TRAIT} strokeWidth="2.5" />
      </g>
    );
  }
  if (expression === 'curieuse') {
    return (
      <g data-trait="yeux-curieux">
        <circle cx="39" cy="41" r="6" fill="#3d2c1e" />
        <circle cx="65" cy="41" r="7" fill="#3d2c1e" />
        <circle cx="41" cy="39" r="2" fill="#fff" />
        <circle cx="67" cy="39" r="2" fill="#fff" />
        <path data-trait="sourcil-leve" d="M56 26 Q64 21 72 26" {...TRAIT} strokeWidth="2.5" />
        <path className="mascotte__bouche" d="M45 70 Q50 74 55 70" {...TRAIT} strokeWidth="2.5" />
      </g>
    );
  }
  return (
    <g data-trait="yeux-ronds">
      <circle cx="38" cy="45" r="6" fill="#3d2c1e" />
      <circle cx="62" cy="45" r="6" fill="#3d2c1e" />
    </g>
  );
}

export default function Mascotte({ message, expression = 'neutre', celebration = null }) {
  const etat = expressionValide(expression);
  const [coucou, setCoucou] = useState(0);
  const reduit = useMouvementReduit();
  // Son de fête joué une fois par événement (référence gardée : pas de doublon en double montage StrictMode).
  const celebree = useRef(null);
  useEffect(() => {
    if (!celebration || celebree.current === celebration) return;
    celebree.current = celebration;
    jouerSon(SON_CELEBRATION);
  }, [celebration]);

  const toucher = () => {
    jouerSon('mascotte');
    setCoucou(coucou + 1);
  };
  const ailesLevees = etat === 'contente';
  const aileDroiteLevee = etat !== 'neutre';
  return (
    <div
      className={`mascotte mascotte--${etat}${coucou > 0 ? ' mascotte--coucou' : ''}`}
      data-testid="mascotte"
      data-expression={etat}
      data-celebration={Boolean(celebration)}
      data-coucou={coucou}
    >
      <span className="mascotte__scene">
        <svg key={coucou} className="mascotte__dessin" onClick={toucher} viewBox="0 0 100 100" role="img" aria-label="Pilou, la mascotte hibou">
          <g className="mascotte__corps">
            <g transform={etat === 'curieuse' ? 'rotate(-8 50 60)' : undefined}>
              <ellipse
                className="mascotte__aile mascotte__aile--gauche"
                cx="16"
                cy={ailesLevees ? 50 : 64}
                rx="9"
                ry="18"
                fill="#7f5539"
                transform={ailesLevees ? 'rotate(30 16 50)' : undefined}
              />
              <ellipse
                className="mascotte__aile mascotte__aile--droite"
                cx="84"
                cy={aileDroiteLevee ? 50 : 64}
                rx="9"
                ry="18"
                fill="#7f5539"
                transform={aileDroiteLevee ? 'rotate(-30 84 50)' : undefined}
              />
              <ellipse cx="50" cy="58" rx="36" ry="38" fill="#a47148" />
              <ellipse cx="50" cy="68" rx="22" ry="24" fill="#e6ccb2" />
              <polygon points="18,26 30,36 22,44" fill="#a47148" />
              <polygon points="82,26 70,36 78,44" fill="#a47148" />
              <circle cx="36" cy="44" r="13" fill="#fff" />
              <circle cx="64" cy="44" r="13" fill="#fff" />
              <polygon points="45,56 55,56 50,64" fill="#ffb703" />
              <Visage expression={etat} />
            </g>
          </g>
        </svg>
        {celebrationAnimee({ celebration, mouvementReduit: reduit }) && <Celebration key={String(celebration)} />}
      </span>
      <p className="mascotte__bulle">{message}</p>
    </div>
  );
}
