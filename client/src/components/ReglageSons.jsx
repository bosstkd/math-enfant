// Réglage « Sons » de l'espace parent (story #232) : enregistré avec les autres réglages parent.
// Décoché : aucun son dans l'espace enfant, bouton son de l'enfant bloqué (cadenas). Recoché : le choix
// de l'enfant s'applique de nouveau.
export const AIDE_SONS = 'Décochez pour couper tous les sons de l’espace enfant (son bouton reste bloqué sur « son coupé »).';

export default function ReglageSons({ sons = true, onChanger }) {
  return (
    <section className="reglage-sons" aria-label="Sons" data-testid="reglage-sons">
      <label className="reglage-sons__choix">
        <input type="checkbox" checked={sons} onChange={() => onChanger?.(!sons)} /> Sons
      </label>
      <p className="reglage-sons__aide">{AIDE_SONS}</p>
    </section>
  );
}
