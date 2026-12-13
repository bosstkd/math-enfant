// Mascotte « Pilou » : petit hibou dessiné en SVG, accompagné d'une bulle de message.
export default function Mascotte({ message }) {
  return (
    <div className="mascotte" data-testid="mascotte">
      <svg
        className="mascotte__dessin"
        viewBox="0 0 100 100"
        role="img"
        aria-label="Pilou, la mascotte hibou"
      >
        <ellipse cx="50" cy="58" rx="36" ry="38" fill="#a47148" />
        <ellipse cx="50" cy="68" rx="22" ry="24" fill="#e6ccb2" />
        <polygon points="18,26 30,36 22,44" fill="#a47148" />
        <polygon points="82,26 70,36 78,44" fill="#a47148" />
        <circle cx="36" cy="44" r="13" fill="#fff" />
        <circle cx="64" cy="44" r="13" fill="#fff" />
        <circle cx="38" cy="45" r="6" fill="#3d2c1e" />
        <circle cx="62" cy="45" r="6" fill="#3d2c1e" />
        <polygon points="45,56 55,56 50,64" fill="#ffb703" />
      </svg>
      <p className="mascotte__bulle">{message}</p>
    </div>
  );
}
