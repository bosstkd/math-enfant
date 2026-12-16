// Cube unité : un seul petit cube (dessin décoratif, le texte accessible est porté par le parent).
export default function CubeUnite({ className = '' }) {
  return (
    <svg className={`cube-unite ${className}`.trim()} viewBox="0 0 20 20" aria-hidden="true" data-testid="cube">
      <rect x="1" y="1" width="18" height="18" rx="2.5" fill="#ffb703" stroke="#a86400" strokeWidth="1.5" />
    </svg>
  );
}
