// Icône d'une opération (ou du jeu des dizaines) : le symbole dans une pastille colorée. Couleurs du thème (theme.css)
// passées en style : un attribut SVG « fill » n'accepte pas de variable CSS.
export default function IconeOperation({ operation, taille = 64 }) {
  return (
    <svg
      className="icone-operation"
      width={taille}
      height={taille}
      viewBox="0 0 64 64"
      aria-hidden="true"
      data-testid={`icone-${operation.id}`}
    >
      <circle cx="32" cy="32" r="30" style={{ fill: 'var(--couleur-surface)' }} />
      <circle cx="32" cy="32" r="26" style={{ fill: operation.couleur }} />
      <text
        x="32"
        y="33"
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={String(operation.symbole).length > 1 ? 30 : 38}
        fontWeight="bold"
        style={{ fill: 'var(--couleur-sur-couleur)' }}
      >
        {operation.symbole}
      </text>
    </svg>
  );
}
