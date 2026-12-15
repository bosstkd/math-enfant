// Bandeau « Argent pour jouer » (petite boutique, marché) : toujours visible au-dessus du jeu.
export default function BandeauArgent() {
  return (
    <p className="boutique__bandeau" data-testid="argent-pour-jouer">
      <PieceJouet />
      Argent pour jouer
    </p>
  );
}

// Illustration : pièce souriante marquée « JEU » (argent pour jouer).
function PieceJouet() {
  return (
    <svg className="boutique__piece-jouet" viewBox="0 0 48 48" role="img" aria-label="Pièce pour jouer">
      <circle cx="24" cy="24" r="22" fill="#ffd166" stroke="#e09f3e" strokeWidth="3" />
      <circle cx="17" cy="19" r="2.5" fill="#3d2c1e" />
      <circle cx="31" cy="19" r="2.5" fill="#3d2c1e" />
      <path d="M15 27 Q24 35 33 27" fill="none" stroke="#3d2c1e" strokeWidth="2.5" strokeLinecap="round" />
      <text x="24" y="44" textAnchor="middle" fontSize="8" fontWeight="bold" fill="#3d2c1e">
        JEU
      </text>
    </svg>
  );
}
