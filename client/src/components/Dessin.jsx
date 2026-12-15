// Illustrations dessinées en SVG (rendu identique sur tous les systèmes, contrairement aux émojis) :
// autocollants de l'album, articles de la petite boutique, objets à compter des corrections, enfants du partage,
// et icônes des boutons et des écrans (`ICONES` : aucun émoji dans src/, testé par test/dessins.test.jsx).
// Chaque dessin tient dans un carré 64 × 64 ; le SVG mesure 1em (taille réglée par le texte du parent).
// Toujours décoratif (`aria-hidden`) : le nom accessible est porté par le parent.

const CONTOUR = '#3d2c1e';
const trait = { stroke: CONTOUR, strokeWidth: 2, strokeLinejoin: 'round', strokeLinecap: 'round' };

const Yeux = ({ y = 30, ecart = 8, cx = 32 }) => (
  <>
    <circle cx={cx - ecart} cy={y} r="3" fill={CONTOUR} />
    <circle cx={cx + ecart} cy={y} r="3" fill={CONTOUR} />
  </>
);
const Sourire = ({ y = 38, cx = 32, l = 6 }) => (
  <path d={`M${cx - l} ${y} Q${cx} ${y + l} ${cx + l} ${y}`} fill="none" {...trait} />
);

// Visage d'enfant (partage) : couleur de peau et de cheveux.
const enfant = (peau, cheveux, nattes) => () => (
  <>
    {nattes && <circle cx="12" cy="34" r="7" fill={cheveux} />}
    {nattes && <circle cx="52" cy="34" r="7" fill={cheveux} />}
    <circle cx="32" cy="34" r="20" fill={peau} {...trait} />
    <path d="M12 30 Q14 10 32 10 Q50 10 52 30 Q42 20 32 22 Q22 20 12 30 Z" fill={cheveux} />
    <Yeux y={34} ecart={7} />
    <Sourire y={42} l={6} />
  </>
);

export const DESSINS = {
  // — Autocollants —
  soleil: () => (
    <>
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
        <rect key={a} x="30" y="2" width="4" height="12" rx="2" fill="#f4a100" transform={`rotate(${a} 32 32)`} />
      ))}
      <circle cx="32" cy="32" r="16" fill="#ffcc33" {...trait} />
      <Yeux y={29} ecart={6} />
      <Sourire y={36} l={5} />
    </>
  ),
  'arc-en-ciel': () => (
    <>
      {['#ef476f', '#ffd166', '#06d6a0', '#118ab2'].map((c, i) => (
        <path key={c} d={`M${6 + i * 5} 48 A${26 - i * 5} ${26 - i * 5} 0 0 1 ${58 - i * 5} 48`} fill="none" stroke={c} strokeWidth="5" />
      ))}
      <ellipse cx="10" cy="50" rx="8" ry="5" fill="#fff" {...trait} />
      <ellipse cx="54" cy="50" rx="8" ry="5" fill="#fff" {...trait} />
    </>
  ),
  etoile: () => (
    <path
      d="M32 4 L40 23 L60 24 L44 37 L50 58 L32 46 L14 58 L20 37 L4 24 L24 23 Z"
      fill="#ffd23f"
      {...trait}
    />
  ),
  lune: () => (
    <>
      <path d="M40 6 A26 26 0 1 0 58 44 A20 20 0 1 1 40 6 Z" fill="#ffe08a" {...trait} />
      <circle cx="24" cy="30" r="2.5" fill={CONTOUR} />
    </>
  ),
  fusee: () => (
    <>
      <path d="M32 4 Q46 16 44 42 L20 42 Q18 16 32 4 Z" fill="#e9ecef" {...trait} />
      <circle cx="32" cy="22" r="6" fill="#4cc9f0" {...trait} />
      <path d="M20 32 L10 46 L20 44 Z" fill="#ef476f" {...trait} />
      <path d="M44 32 L54 46 L44 44 Z" fill="#ef476f" {...trait} />
      <path d="M24 44 L32 60 L40 44 Z" fill="#ff9f1c" {...trait} />
    </>
  ),
  planete: () => (
    <>
      <circle cx="32" cy="32" r="16" fill="#c77dff" {...trait} />
      <ellipse cx="32" cy="34" rx="28" ry="8" fill="none" stroke="#ffb703" strokeWidth="4" transform="rotate(-15 32 34)" />
      <circle cx="26" cy="26" r="3" fill="#e0aaff" />
    </>
  ),
  chat: () => (
    <>
      <path d="M12 26 L14 6 L28 18 Z" fill="#f8961e" {...trait} />
      <path d="M52 26 L50 6 L36 18 Z" fill="#f8961e" {...trait} />
      <circle cx="32" cy="36" r="22" fill="#f8961e" {...trait} />
      <Yeux y={32} />
      <path d="M29 39 L35 39 L32 42 Z" fill="#ff6b9d" />
      <path d="M8 38 L22 40 M8 46 L22 43 M56 38 L42 40 M56 46 L42 43" {...trait} />
    </>
  ),
  chien: () => (
    <>
      <circle cx="32" cy="34" r="20" fill="#d4a373" {...trait} />
      <ellipse cx="12" cy="30" rx="7" ry="14" fill="#8b5e34" {...trait} />
      <ellipse cx="52" cy="30" rx="7" ry="14" fill="#8b5e34" {...trait} />
      <Yeux y={30} ecart={7} />
      <ellipse cx="32" cy="40" rx="5" ry="4" fill={CONTOUR} />
      <Sourire y={46} l={4} />
    </>
  ),
  lapin: () => (
    <>
      <ellipse cx="22" cy="16" rx="6" ry="14" fill="#f8f9fa" {...trait} />
      <ellipse cx="42" cy="16" rx="6" ry="14" fill="#f8f9fa" {...trait} />
      <circle cx="32" cy="40" r="18" fill="#f8f9fa" {...trait} />
      <Yeux y={37} ecart={7} />
      <circle cx="32" cy="44" r="3" fill="#ff8fab" />
    </>
  ),
  panda: () => (
    <>
      <circle cx="14" cy="16" r="8" fill={CONTOUR} />
      <circle cx="50" cy="16" r="8" fill={CONTOUR} />
      <circle cx="32" cy="34" r="22" fill="#fff" {...trait} />
      <ellipse cx="23" cy="31" rx="6" ry="8" fill={CONTOUR} />
      <ellipse cx="41" cy="31" rx="6" ry="8" fill={CONTOUR} />
      <circle cx="23" cy="30" r="2" fill="#fff" />
      <circle cx="41" cy="30" r="2" fill="#fff" />
      <ellipse cx="32" cy="42" rx="4" ry="3" fill={CONTOUR} />
    </>
  ),
  renard: () => (
    <>
      <path d="M8 8 L22 22 L14 30 Z" fill="#f3722c" {...trait} />
      <path d="M56 8 L42 22 L50 30 Z" fill="#f3722c" {...trait} />
      <path d="M8 22 Q32 6 56 22 L32 58 Z" fill="#f3722c" {...trait} />
      <path d="M16 32 L32 58 L48 32 Q32 40 16 32 Z" fill="#fff" />
      <Yeux y={28} ecart={9} />
      <circle cx="32" cy="54" r="3" fill={CONTOUR} />
    </>
  ),
  tortue: () => (
    <>
      <circle cx="54" cy="38" r="7" fill="#90be6d" {...trait} />
      <ellipse cx="18" cy="50" rx="5" ry="4" fill="#90be6d" {...trait} />
      <ellipse cx="42" cy="50" rx="5" ry="4" fill="#90be6d" {...trait} />
      <path d="M6 44 Q8 18 30 18 Q50 18 50 44 Z" fill="#43aa8b" {...trait} />
      <path d="M18 30 L28 24 L38 30 L28 38 Z" fill="#277da1" />
      <circle cx="56" cy="36" r="1.8" fill={CONTOUR} />
    </>
  ),
  papillon: () => (
    <>
      <path d="M32 30 Q14 2 6 18 Q4 32 32 32 Z" fill="#4895ef" {...trait} />
      <path d="M32 30 Q50 2 58 18 Q60 32 32 32 Z" fill="#4895ef" {...trait} />
      <path d="M32 34 Q12 36 14 50 Q22 58 32 36 Z" fill="#f72585" {...trait} />
      <path d="M32 34 Q52 36 50 50 Q42 58 32 36 Z" fill="#f72585" {...trait} />
      <rect x="29" y="18" width="6" height="32" rx="3" fill={CONTOUR} />
    </>
  ),
  coccinelle: () => (
    <>
      <circle cx="32" cy="14" r="8" fill={CONTOUR} />
      <circle cx="32" cy="38" r="22" fill="#e63946" {...trait} />
      <line x1="32" y1="16" x2="32" y2="60" {...trait} />
      <circle cx="22" cy="30" r="4" fill={CONTOUR} />
      <circle cx="42" cy="30" r="4" fill={CONTOUR} />
      <circle cx="20" cy="46" r="4" fill={CONTOUR} />
      <circle cx="44" cy="46" r="4" fill={CONTOUR} />
    </>
  ),
  poisson: () => (
    <>
      <path d="M44 32 L62 16 L62 48 Z" fill="#ff9f1c" {...trait} />
      <ellipse cx="28" cy="32" rx="24" ry="16" fill="#ff9f1c" {...trait} />
      <path d="M22 18 Q24 32 22 46" fill="none" stroke="#fff" strokeWidth="4" />
      <circle cx="12" cy="28" r="3" fill={CONTOUR} />
    </>
  ),
  dauphin: () => (
    <>
      <path d="M6 40 Q16 12 44 14 Q58 16 60 30 Q50 26 44 28 Q40 46 14 46 Z" fill="#4cc9f0" {...trait} />
      <path d="M30 16 L36 4 L40 15 Z" fill="#4cc9f0" {...trait} />
      <path d="M14 46 L6 56 L20 50 Z" fill="#4cc9f0" {...trait} />
      <circle cx="46" cy="22" r="2.5" fill={CONTOUR} />
    </>
  ),
  licorne: () => (
    <>
      <path d="M30 4 L36 22 L26 20 Z" fill="#ffd166" {...trait} />
      <path d="M14 22 Q20 10 40 16 Q56 22 56 42 Q56 56 42 56 L20 56 Q10 40 14 22 Z" fill="#fff" {...trait} />
      <path d="M14 22 Q6 36 14 52 Q18 36 22 24 Z" fill="#ff8fab" />
      <circle cx="40" cy="32" r="3" fill={CONTOUR} />
      <circle cx="50" cy="48" r="2" fill="#ffafcc" />
    </>
  ),
  dinosaure: () => (
    <>
      <path
        d="M6 52 Q14 40 26 40 L30 22 Q30 8 44 8 Q56 8 56 18 Q56 24 46 24 L42 24 L44 42 Q44 54 30 54 Z"
        fill="#80ed99"
        {...trait}
      />
      <rect x="24" y="50" width="6" height="10" rx="2" fill="#80ed99" {...trait} />
      <rect x="36" y="50" width="6" height="10" rx="2" fill="#80ed99" {...trait} />
      <circle cx="46" cy="15" r="2.5" fill={CONTOUR} />
    </>
  ),
  fleur: () => (
    <>
      <rect x="30" y="34" width="4" height="28" fill="#55a630" />
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <ellipse key={a} cx="32" cy="14" rx="7" ry="11" fill="#ffd60a" {...trait} transform={`rotate(${a} 32 28)`} />
      ))}
      <circle cx="32" cy="28" r="8" fill="#9c6644" {...trait} />
    </>
  ),
  arbre: () => (
    <>
      <rect x="27" y="36" width="10" height="24" fill="#9c6644" {...trait} />
      <circle cx="32" cy="24" r="18" fill="#55a630" {...trait} />
      <circle cx="18" cy="32" r="10" fill="#55a630" {...trait} />
      <circle cx="46" cy="32" r="10" fill="#55a630" {...trait} />
    </>
  ),
  fraise: () => (
    <>
      <path d="M10 22 Q32 14 54 22 Q54 46 32 60 Q10 46 10 22 Z" fill="#e63946" {...trait} />
      <path d="M18 20 L26 8 L32 18 L38 8 L46 20 Q32 26 18 20 Z" fill="#55a630" {...trait} />
      {[
        [22, 32],
        [32, 30],
        [42, 32],
        [26, 42],
        [38, 42],
        [32, 51],
      ].map(([x, y]) => (
        <ellipse key={`${x}-${y}`} cx={x} cy={y} rx="1.5" ry="2.5" fill="#ffe066" />
      ))}
    </>
  ),
  gateau: () => (
    <>
      <path d="M14 34 L20 60 L44 60 L50 34 Z" fill="#f4a261" {...trait} />
      <path d="M10 34 Q10 14 32 14 Q54 14 54 34 Z" fill="#ffafcc" {...trait} />
      <circle cx="32" cy="10" r="5" fill="#e63946" {...trait} />
    </>
  ),
  ballon: () => (
    <>
      <path d="M32 46 Q28 54 34 62" fill="none" {...trait} />
      <ellipse cx="32" cy="24" rx="18" ry="22" fill="#ef476f" {...trait} />
      <path d="M28 46 L36 46 L32 42 Z" fill="#ef476f" {...trait} />
      <ellipse cx="25" cy="16" rx="4" ry="6" fill="#ffb3c6" />
    </>
  ),
  couronne: () => (
    <>
      <path d="M6 48 L10 16 L22 32 L32 10 L42 32 L54 16 L58 48 Z" fill="#ffd23f" {...trait} />
      <rect x="6" y="46" width="52" height="10" rx="2" fill="#ffd23f" {...trait} />
      <circle cx="32" cy="34" r="4" fill="#e63946" />
      <circle cx="18" cy="38" r="3" fill="#4895ef" />
      <circle cx="46" cy="38" r="3" fill="#4895ef" />
    </>
  ),

  // — Articles de la petite boutique —
  pomme: () => (
    <>
      <path d="M32 18 Q34 8 40 4" fill="none" {...trait} />
      <path d="M36 12 Q46 4 52 12 Q44 18 36 12 Z" fill="#55a630" {...trait} />
      <path d="M32 20 Q12 10 8 32 Q8 56 24 60 Q32 56 40 60 Q56 56 56 32 Q52 10 32 20 Z" fill="#e63946" {...trait} />
      <ellipse cx="20" cy="30" rx="3" ry="6" fill="#ff8fa3" />
    </>
  ),
  crayon: () => (
    <>
      <path d="M10 54 L14 42 L46 10 L54 18 L22 50 Z" fill="#ffd23f" {...trait} />
      <path d="M10 54 L14 42 L22 50 Z" fill="#f4d6a0" {...trait} />
      <path d="M10 54 L12 48 L16 52 Z" fill={CONTOUR} />
      <path d="M46 10 L54 18 L58 14 Q58 8 54 6 Q50 6 46 10 Z" fill="#ff8fab" {...trait} />
    </>
  ),
  jus: () => (
    <>
      <rect x="16" y="14" width="32" height="46" rx="3" fill="#ffb703" {...trait} />
      <rect x="16" y="28" width="32" height="18" fill="#fff" />
      <circle cx="32" cy="37" r="6" fill="#fb8500" />
      <path d="M38 14 L38 4 L46 4" fill="none" stroke="#4cc9f0" strokeWidth="3" strokeLinecap="round" />
    </>
  ),
  yoyo: () => (
    <>
      <path d="M32 4 L32 22" {...trait} />
      <circle cx="32" cy="40" r="20" fill="#7209b7" {...trait} />
      <circle cx="32" cy="40" r="12" fill="#b5179e" {...trait} />
      <circle cx="32" cy="40" r="4" fill="#fff" {...trait} />
    </>
  ),
  cahier: () => (
    <>
      <rect x="12" y="6" width="40" height="52" rx="3" fill="#ffd23f" {...trait} />
      <rect x="20" y="16" width="26" height="10" rx="2" fill="#fff" {...trait} />
      {[8, 18, 28, 38, 48].map((y) => (
        <circle key={y} cx="12" cy={y + 4} r="2.5" fill="#fff" {...trait} />
      ))}
    </>
  ),
  'part-de-gateau': () => (
    <>
      <path d="M8 34 L54 20 L56 50 L10 58 Z" fill="#f4a261" {...trait} />
      <path d="M8 34 L54 20 L56 30 L9 44 Z" fill="#ffafcc" {...trait} />
      <circle cx="40" cy="18" r="5" fill="#e63946" {...trait} />
    </>
  ),
  livre: () => (
    <>
      <rect x="10" y="6" width="42" height="52" rx="3" fill="#e63946" {...trait} />
      <rect x="10" y="6" width="8" height="52" fill="#9d0208" />
      <rect x="24" y="18" width="22" height="6" rx="2" fill="#ffd23f" />
      <path d="M52 52 L56 52 L56 60 L14 60" fill="none" {...trait} />
    </>
  ),
  peluche: () => (
    <>
      <circle cx="16" cy="14" r="8" fill="#b08968" {...trait} />
      <circle cx="48" cy="14" r="8" fill="#b08968" {...trait} />
      <circle cx="32" cy="30" r="20" fill="#b08968" {...trait} />
      <ellipse cx="32" cy="38" rx="9" ry="7" fill="#e6ccb2" {...trait} />
      <Yeux y={26} ecart={8} />
      <circle cx="32" cy="35" r="3" fill={CONTOUR} />
      <path d="M14 46 Q32 66 50 46" fill="#b08968" {...trait} />
    </>
  ),
  'ballon-de-foot': () => (
    <>
      <circle cx="32" cy="32" r="26" fill="#fff" {...trait} />
      <path d="M32 22 L41 29 L38 40 L26 40 L23 29 Z" fill={CONTOUR} />
      <path d="M32 22 L32 8 M41 29 L54 24 M38 40 L46 52 M26 40 L18 52 M23 29 L10 24" {...trait} />
    </>
  ),
  robot: () => (
    <>
      <path d="M32 4 L32 12" {...trait} />
      <circle cx="32" cy="4" r="3" fill="#ef476f" />
      <rect x="12" y="12" width="40" height="30" rx="6" fill="#adb5bd" {...trait} />
      <circle cx="24" cy="26" r="5" fill="#4cc9f0" {...trait} />
      <circle cx="40" cy="26" r="5" fill="#4cc9f0" {...trait} />
      <rect x="24" y="34" width="16" height="4" rx="2" fill={CONTOUR} />
      <rect x="18" y="44" width="28" height="16" rx="4" fill="#6c757d" {...trait} />
    </>
  ),
  trottinette: () => (
    <>
      <path d="M44 6 L48 48" fill="none" stroke="#4361ee" strokeWidth="4" strokeLinecap="round" />
      <path d="M38 8 L52 6" fill="none" stroke={CONTOUR} strokeWidth="4" strokeLinecap="round" />
      <rect x="10" y="44" width="40" height="6" rx="3" fill="#4361ee" {...trait} />
      <circle cx="14" cy="54" r="6" fill={CONTOUR} />
      <circle cx="48" cy="54" r="6" fill={CONTOUR} />
    </>
  ),
  guitare: () => (
    <>
      <rect x="40" y="2" width="12" height="10" rx="2" fill="#7f4f24" {...trait} transform="rotate(45 46 7)" />
      <path d="M44 12 L28 30" stroke="#7f4f24" strokeWidth="6" strokeLinecap="round" />
      <path d="M26 24 Q36 28 32 36 Q42 44 32 56 Q20 66 10 56 Q2 46 12 38 Q18 22 26 24 Z" fill="#f77f00" {...trait} />
      <circle cx="22" cy="44" r="5" fill={CONTOUR} />
    </>
  ),

  // — Objets des étals du marché —
  carotte: () => (
    <>
      <path d="M36 14 Q30 4 26 6 M38 14 Q40 2 46 6 M40 16 Q50 8 54 14" fill="none" stroke="#55a630" strokeWidth="4" strokeLinecap="round" />
      <path d="M30 16 Q44 12 48 22 L18 58 Q12 60 12 54 Z" fill="#fb8500" {...trait} />
      <path d="M28 30 L34 32 M22 40 L28 42" {...trait} />
    </>
  ),
  banane: () => (
    <>
      <path d="M10 18 Q12 52 50 50 Q58 48 56 42 Q30 44 22 14 Z" fill="#ffd23f" {...trait} />
      <path d="M8 14 L14 12 L16 18 L10 20 Z" fill="#7f4f24" {...trait} />
    </>
  ),
  poire: () => (
    <>
      <path d="M32 14 Q34 6 38 4" fill="none" {...trait} />
      <path d="M32 14 Q22 14 24 28 Q10 38 14 50 Q20 62 32 60 Q44 62 50 50 Q54 38 40 28 Q42 14 32 14 Z" fill="#a7c957" {...trait} />
      <ellipse cx="24" cy="44" rx="3" ry="6" fill="#d8f3a0" />
    </>
  ),
  salade: () => (
    <>
      <circle cx="32" cy="36" r="24" fill="#80b918" {...trait} />
      <circle cx="32" cy="38" r="15" fill="#aacc00" {...trait} />
      <path d="M32 24 Q26 34 32 50 M32 34 L24 30 M32 40 L40 34" fill="none" {...trait} />
    </>
  ),
  ananas: () => (
    <>
      <path d="M32 22 L24 4 L32 12 L32 2 L36 12 L44 4 Z" fill="#55a630" {...trait} />
      <ellipse cx="32" cy="42" rx="16" ry="20" fill="#f4a100" {...trait} />
      <path d="M20 32 L44 54 M44 32 L20 54 M18 42 L32 28 M46 42 L32 28" fill="none" stroke="#9c6644" strokeWidth="2" />
    </>
  ),
  pasteque: () => (
    <>
      <path d="M4 22 Q32 66 60 22 Z" fill="#55a630" {...trait} />
      <path d="M10 24 Q32 56 54 24 Z" fill="#ef476f" />
      {[20, 28, 36, 44].map((x) => (
        <ellipse key={x} cx={x} cy={x % 8 === 0 ? 32 : 36} rx="1.8" ry="3" fill={CONTOUR} />
      ))}
    </>
  ),
  citrouille: () => (
    <>
      <path d="M32 18 Q32 8 38 6" fill="none" stroke="#55a630" strokeWidth="4" strokeLinecap="round" />
      <ellipse cx="20" cy="38" rx="14" ry="20" fill="#f77f00" {...trait} />
      <ellipse cx="44" cy="38" rx="14" ry="20" fill="#f77f00" {...trait} />
      <ellipse cx="32" cy="38" rx="12" ry="21" fill="#fb8500" {...trait} />
    </>
  ),
  croissant: () => (
    <>
      <path d="M6 44 Q8 18 32 16 Q56 18 58 44 Q50 38 44 42 Q38 30 32 32 Q26 30 20 42 Q14 38 6 44 Z" fill="#e9a03b" {...trait} />
      <path d="M20 42 Q24 28 32 26 Q40 28 44 42" fill="none" {...trait} />
    </>
  ),
  baguette: () => (
    <>
      <rect x="4" y="26" width="56" height="14" rx="7" fill="#e9a03b" {...trait} transform="rotate(-30 32 33)" />
      <path d="M18 40 L22 34 M28 34 L32 28 M38 28 L42 22" fill="none" {...trait} />
    </>
  ),
  brioche: () => (
    <>
      <ellipse cx="32" cy="46" rx="24" ry="12" fill="#e9a03b" {...trait} />
      <circle cx="32" cy="30" r="12" fill="#f4a261" {...trait} />
      <circle cx="32" cy="16" r="6" fill="#f4a261" {...trait} />
    </>
  ),
  pain: () => (
    <>
      <ellipse cx="32" cy="38" rx="26" ry="18" fill="#c97c2a" {...trait} />
      <path d="M18 30 Q24 36 22 44 M30 26 Q36 34 34 44 M42 28 Q48 34 46 42" fill="none" stroke="#f4d6a0" strokeWidth="3" strokeLinecap="round" />
    </>
  ),
  tarte: () => (
    <>
      <ellipse cx="32" cy="38" rx="28" ry="14" fill="#e9a03b" {...trait} />
      <ellipse cx="32" cy="35" rx="22" ry="9" fill="#e63946" {...trait} />
      <circle cx="24" cy="34" r="3" fill="#9d0208" />
      <circle cx="36" cy="32" r="3" fill="#9d0208" />
      <circle cx="40" cy="38" r="3" fill="#9d0208" />
    </>
  ),
  bille: () => (
    <>
      <circle cx="32" cy="32" r="22" fill="#4cc9f0" {...trait} />
      <path d="M16 36 Q32 20 48 30" fill="none" stroke="#f72585" strokeWidth="5" strokeLinecap="round" />
      <circle cx="24" cy="22" r="5" fill="#fff" />
    </>
  ),
  toupie: () => (
    <>
      <path d="M32 4 L32 14" {...trait} />
      <path d="M8 26 Q32 10 56 26 L32 60 Z" fill="#ef476f" {...trait} />
      <path d="M8 26 Q32 40 56 26" fill="#ffd166" {...trait} />
    </>
  ),
  voiture: () => (
    <>
      <path d="M6 42 L10 30 L22 28 L28 18 L44 18 L52 30 L58 32 L58 42 Z" fill="#06d6a0" {...trait} />
      <path d="M30 22 L42 22 L46 30 L26 30 Z" fill="#a0e7ff" {...trait} />
      <circle cx="18" cy="44" r="7" fill={CONTOUR} />
      <circle cx="46" cy="44" r="7" fill={CONTOUR} />
    </>
  ),

  // — Objets à compter des corrections —
  biscuit: () => (
    <>
      <circle cx="32" cy="32" r="26" fill="#e0a96d" {...trait} />
      {[
        [22, 22],
        [40, 20],
        [30, 34],
        [44, 40],
        [20, 42],
      ].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="4" fill="#6f4518" />
      ))}
    </>
  ),
  bonbon: () => (
    <>
      <path d="M18 32 L4 20 L6 44 Z" fill="#f72585" {...trait} />
      <path d="M46 32 L60 20 L58 44 Z" fill="#f72585" {...trait} />
      <circle cx="32" cy="32" r="15" fill="#f72585" {...trait} />
      <path d="M24 24 Q32 32 24 40 M34 20 Q42 32 34 44" fill="none" stroke="#fff" strokeWidth="3" />
    </>
  ),
  piece: () => (
    <>
      <circle cx="32" cy="32" r="26" fill="#ffd23f" {...trait} />
      <circle cx="32" cy="32" r="18" fill="none" stroke="#e09f3e" strokeWidth="3" />
      <path d="M38 24 Q32 20 28 26 Q26 32 28 38 Q32 44 38 40 M24 30 L34 30 M24 35 L34 35" fill="none" stroke="#9c6644" strokeWidth="3" strokeLinecap="round" />
    </>
  ),

  // — Enfants du partage (sans prénom) —
  'enfant-1': enfant('#ffd7b5', '#8d5524', true),
  'enfant-2': enfant('#f1c27d', '#3d2c1e', false),
  'enfant-3': enfant('#e0ac69', '#e9c46a', false),
  'enfant-4': enfant('#c68642', '#1b1b1b', true),
  'enfant-5': enfant('#8d5524', '#1b1b1b', false),

  // — Icônes des boutons et des écrans (remplacent les émojis) —
  maison: () => (
    <>
      <path d="M8 30 L32 8 L56 30 Z" fill="#ef476f" {...trait} />
      <rect x="14" y="30" width="36" height="26" fill="#ffd166" {...trait} />
      <rect x="27" y="40" width="10" height="16" fill="#9c6644" {...trait} />
    </>
  ),
  'fleche-retour': () => (
    <path d="M30 10 L8 32 L30 54 L30 42 L56 42 L56 22 L30 22 Z" fill="#118ab2" {...trait} />
  ),
  etal: () => (
    <>
      <path d="M6 24 L12 8 L52 8 L58 24 Z" fill="#06d6a0" {...trait} />
      <path d="M22 8 L20 24 M32 8 L32 24 M42 8 L44 24" fill="none" {...trait} />
      <path d="M12 24 L12 58 M52 24 L52 58" {...trait} />
      <rect x="6" y="40" width="52" height="10" fill="#9c6644" {...trait} />
      <circle cx="20" cy="36" r="5" fill="#e63946" {...trait} />
      <circle cx="32" cy="36" r="5" fill="#ffd23f" {...trait} />
      <circle cx="44" cy="36" r="5" fill="#fb8500" {...trait} />
    </>
  ),
  // Jeu « La balance » : balance à deux plateaux (carte de l'espace, titre, consigne).
  balance: () => (
    <>
      <path d="M26 58 L38 58 L35 18 L29 18 Z" fill="#8d6e63" {...trait} />
      <rect x="6" y="14" width="52" height="5" rx="2" fill="#6d4c41" {...trait} />
      <circle cx="32" cy="14" r="4" fill="#ffcc33" {...trait} />
      <path d="M10 19 L4 34 M10 19 L16 34 M54 19 L48 34 M54 19 L60 34" fill="none" {...trait} />
      <path d="M2 34 L18 34 Q10 44 2 34 Z" fill="#ffcc33" {...trait} />
      <path d="M46 34 L62 34 Q54 44 46 34 Z" fill="#ffcc33" {...trait} />
    </>
  ),
  // Jeu « La grenouille qui saute » : la grenouille (carte de l'espace, ligne numérique, énoncé).
  grenouille: () => (
    <>
      <path d="M8 56 Q4 46 16 44 L22 52 Z M56 56 Q60 46 48 44 L42 52 Z" fill="#2d9a4e" {...trait} />
      <ellipse cx="32" cy="42" rx="22" ry="16" fill="#52b947" {...trait} />
      <ellipse cx="32" cy="46" rx="13" ry="9" fill="#c7f0a8" />
      <circle cx="20" cy="22" r="9" fill="#52b947" {...trait} />
      <circle cx="44" cy="22" r="9" fill="#52b947" {...trait} />
      <circle cx="20" cy="21" r="5" fill="#fff" {...trait} />
      <circle cx="44" cy="21" r="5" fill="#fff" {...trait} />
      <circle cx="21" cy="21" r="2.5" fill={CONTOUR} />
      <circle cx="45" cy="21" r="2.5" fill={CONTOUR} />
      <Sourire y={36} l={9} />
    </>
  ),
  // Jeu « Le panier » : le panier (carte de l'espace) et un sachet à remplir.
  panier: () => (
    <>
      <path d="M16 26 Q32 2 48 26" fill="none" stroke="#9c6644" strokeWidth="5" strokeLinecap="round" />
      <path d="M6 26 L58 26 L52 56 L12 56 Z" fill="#e9a03b" {...trait} />
      <path d="M10 36 L54 36 M12 46 L52 46 M24 26 L24 56 M40 26 L40 56" fill="none" stroke="#9c6644" strokeWidth="2" />
      <circle cx="22" cy="22" r="6" fill="#e63946" {...trait} />
      <circle cx="40" cy="20" r="6" fill="#ffd23f" {...trait} />
    </>
  ),
  sachet: () => (
    <>
      <path d="M14 18 L50 18 L56 58 L8 58 Z" fill="#fff3c4" {...trait} />
      <path d="M14 18 Q20 10 24 18 M40 18 Q44 10 50 18" fill="none" {...trait} />
      <path d="M22 8 Q32 2 42 8 L40 18 L24 18 Z" fill="#06d6a0" {...trait} />
    </>
  ),
  boutique: () => (
    <>
      <rect x="8" y="26" width="48" height="30" fill="#fff" {...trait} />
      <path d="M6 26 L12 10 L52 10 L58 26 Z" fill="#ef476f" {...trait} />
      <path d="M22 10 L20 26 M32 10 L32 26 M42 10 L44 26" fill="none" {...trait} />
      <rect x="14" y="34" width="16" height="12" fill="#a0e7ff" {...trait} />
      <rect x="36" y="34" width="12" height="22" fill="#9c6644" {...trait} />
    </>
  ),
  trophee: () => (
    <>
      <path d="M14 12 Q4 12 6 22 Q8 30 18 30 M50 12 Q60 12 58 22 Q56 30 46 30" fill="none" stroke="#e09f3e" strokeWidth="4" />
      <path d="M16 8 L48 8 L46 28 Q44 40 32 40 Q20 40 18 28 Z" fill="#ffd23f" {...trait} />
      <rect x="28" y="40" width="8" height="10" fill="#ffd23f" {...trait} />
      <rect x="18" y="50" width="28" height="8" rx="2" fill="#9c6644" {...trait} />
    </>
  ),
  briques: () => (
    <>
      <rect x="6" y="36" width="24" height="18" fill="#ef476f" {...trait} />
      <rect x="34" y="36" width="24" height="18" fill="#118ab2" {...trait} />
      <rect x="20" y="16" width="24" height="18" fill="#06d6a0" {...trait} />
      <circle cx="26" cy="13" r="3" fill="#06d6a0" {...trait} />
      <circle cx="38" cy="13" r="3" fill="#06d6a0" {...trait} />
    </>
  ),
  regard: () => (
    <>
      <ellipse cx="18" cy="32" rx="13" ry="16" fill="#fff" {...trait} />
      <ellipse cx="46" cy="32" rx="13" ry="16" fill="#fff" {...trait} />
      <circle cx="20" cy="34" r="6" fill={CONTOUR} />
      <circle cx="48" cy="34" r="6" fill={CONTOUR} />
    </>
  ),
  ciseaux: () => (
    <>
      <path d="M22 44 L52 8 M42 44 L12 8" fill="none" stroke="#8d99ae" strokeWidth="5" strokeLinecap="round" />
      <circle cx="18" cy="50" r="8" fill="#fff" stroke="#d81b4f" strokeWidth="4" />
      <circle cx="46" cy="50" r="8" fill="#fff" stroke="#d81b4f" strokeWidth="4" />
    </>
  ),
  coche: () => (
    <>
      <rect x="6" y="6" width="52" height="52" rx="12" fill="#06d6a0" {...trait} />
      <path d="M18 33 L28 43 L46 21" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  caisse: () => (
    <>
      <rect x="14" y="8" width="36" height="16" rx="3" fill="#e9f5db" {...trait} />
      <path d="M22 16 L42 16" fill="none" stroke="#2a9d8f" strokeWidth="4" strokeLinecap="round" />
      <path d="M10 28 L54 28 L58 50 L6 50 Z" fill="#ffd166" {...trait} />
      <rect x="4" y="50" width="56" height="10" rx="2" fill="#f4a261" {...trait} />
      <circle cx="22" cy="38" r="3" fill={CONTOUR} />
      <circle cx="32" cy="38" r="3" fill={CONTOUR} />
      <circle cx="42" cy="38" r="3" fill={CONTOUR} />
    </>
  ),
  boucle: () => (
    <>
      <rect x="6" y="6" width="52" height="52" rx="12" fill="#118ab2" {...trait} />
      <path d="M20 36 A13 13 0 1 0 24 22" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
      <path d="M16 14 L26 22 L16 28 Z" fill="#fff" />
    </>
  ),
  pousse: () => (
    <>
      <path d="M32 58 L32 28" fill="none" stroke="#2a9d8f" strokeWidth="5" strokeLinecap="round" />
      <path d="M32 34 Q12 34 10 14 Q30 14 32 34 Z" fill="#06d6a0" {...trait} />
      <path d="M32 28 Q50 28 54 10 Q34 10 32 28 Z" fill="#80ed99" {...trait} />
      <path d="M18 58 L46 58" fill="none" stroke="#9c6644" strokeWidth="5" strokeLinecap="round" />
    </>
  ),
  cadenas: () => (
    <>
      <path d="M20 30 L20 20 Q20 8 32 8 Q44 8 44 20 L44 30" fill="none" stroke="#8d99ae" strokeWidth="6" />
      <rect x="12" y="28" width="40" height="30" rx="6" fill="#ffd166" {...trait} />
      <circle cx="32" cy="41" r="4" fill={CONTOUR} />
      <rect x="30" y="42" width="4" height="9" fill={CONTOUR} />
    </>
  ),
  // Bouton son (story #232) : haut-parleur avec ondes / haut-parleur barré.
  son: () => (
    <>
      <path d="M8 24 L20 24 L34 10 L34 54 L20 40 L8 40 Z" fill="#ffd166" {...trait} />
      <path d="M42 24 Q48 32 42 40" fill="none" stroke="#118ab2" strokeWidth="5" strokeLinecap="round" />
      <path d="M48 16 Q60 32 48 48" fill="none" stroke="#118ab2" strokeWidth="5" strokeLinecap="round" />
    </>
  ),
  'son-coupe': () => (
    <>
      <path d="M8 24 L20 24 L34 10 L34 54 L20 40 L8 40 Z" fill="#c9bba8" {...trait} />
      <path d="M42 22 L58 42 M58 22 L42 42" fill="none" stroke="#8d99ae" strokeWidth="6" strokeLinecap="round" />
    </>
  ),
  // Mode d'emploi d'installation sur iPhone/iPad (story #245) : bouton « Partager » (boîte + flèche vers le haut)
  // puis « Sur l'écran d'accueil » (carré + signe plus).
  partager: () => (
    <>
      <path d="M22 24 L14 24 L14 58 L50 58 L50 24 L42 24" fill="#fff" {...trait} />
      <path d="M32 40 L32 6" fill="none" stroke="#118ab2" strokeWidth="5" strokeLinecap="round" />
      <path d="M22 16 L32 6 L42 16" fill="none" stroke="#118ab2" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  'ecran-accueil': () => (
    <>
      <rect x="8" y="8" width="48" height="48" rx="10" fill="#fff" {...trait} />
      <path d="M32 20 L32 44 M20 32 L44 32" fill="none" stroke={CONTOUR} strokeWidth="5" strokeLinecap="round" />
    </>
  ),
  hibou: () => (
    <>
      <path d="M14 16 L20 6 L26 14 M38 14 L44 6 L50 16" fill="#8d5524" {...trait} />
      <ellipse cx="32" cy="36" rx="22" ry="24" fill="#b07d4f" {...trait} />
      <ellipse cx="32" cy="44" rx="13" ry="14" fill="#f4e1c1" />
      <circle cx="23" cy="26" r="8" fill="#fff" {...trait} />
      <circle cx="41" cy="26" r="8" fill="#fff" {...trait} />
      <circle cx="23" cy="26" r="3.5" fill={CONTOUR} />
      <circle cx="41" cy="26" r="3.5" fill={CONTOUR} />
      <path d="M29 33 L35 33 L32 39 Z" fill="#f4a100" {...trait} />
    </>
  ),
};

export const NOMS_DESSINS = Object.keys(DESSINS);

export default function Dessin({ nom, className = '' }) {
  const Contenu = DESSINS[nom];
  return (
    <svg
      className={`dessin${className ? ` ${className}` : ''}`}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
      data-dessin={nom}
    >
      {Contenu ? <Contenu /> : null}
    </svg>
  );
}
