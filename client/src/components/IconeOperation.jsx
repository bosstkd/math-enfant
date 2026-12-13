// Icône d'une opération (ou du jeu des dizaines) : le symbole dans une pastille colorée.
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
      <circle cx="32" cy="32" r="30" fill="#fff" />
      <circle cx="32" cy="32" r="26" fill={operation.couleur} />
      <text
        x="32"
        y="33"
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={String(operation.symbole).length > 1 ? 30 : 38}
        fontWeight="bold"
        fill="#fff"
      >
        {operation.symbole}
      </text>
    </svg>
  );
}
