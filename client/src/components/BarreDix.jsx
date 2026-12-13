// Barre de dix : dix cubes collés en colonne (dessin décoratif, le texte accessible est porté par le parent).
export default function BarreDix({ className = '' }) {
  return (
    <svg className={`barre-dix ${className}`.trim()} viewBox="0 0 20 100" aria-hidden="true" data-testid="barre">
      {Array.from({ length: 10 }, (_, i) => (
        <rect key={i} x="1" y={1 + i * 9.8} width="18" height="9.8" rx="1.5" fill="#7b5cd6" stroke="#4a2f9e" strokeWidth="1.2" />
      ))}
    </svg>
  );
}
