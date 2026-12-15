import { VALEURS_ARGENT, estPiece, totalPlateau } from '../logique/boutique.js';
import { jouerSon } from '../services/sons.js';

// Une pièce (ronde) ou un billet (rectangle), en argent pour jouer ; `mini` : version réduite (parts reçues).
export function Argent({ valeur, mini = false }) {
  const classe = `argent ${estPiece(valeur) ? 'argent--piece' : 'argent--billet'}${mini ? ' argent--mini' : ''}`;
  return (
    <span aria-hidden="true" className={classe} data-valeur={valeur}>
      {valeur} €
    </span>
  );
}

// Porte-monnaie réutilisable : réserve de pièces (1 €, 2 €) et de billets (5 € à 50 €), plateau.
// Toucher la réserve pose l'argent sur le plateau ; toucher l'argent posé le retire.
// Contrôlé : `valeurs` = montants posés (dans l'ordre), `onChange(nouvellesValeurs)`.
// Petite boutique : le total n'est jamais affiché (c'est à l'enfant de le composer) ; le marché passe
// `montantVisible` : le montant posé est affiché en permanence sous le plateau.
// `verbe` : début de la phrase du montant (« Tu donnes » pour payer, « Tu rends » pour la monnaie).
export default function PorteMonnaie({ valeurs, onChange, montantVisible = false, verbe = 'Tu donnes' }) {
  // Pièce qui tombe : son + argent qui tombe sur le plateau (animation CSS `argent-tomber`).
  const poser = (valeur) => {
    jouerSon('piece');
    onChange([...valeurs, valeur]);
  };
  const retirer = (index) => onChange(valeurs.filter((_, i) => i !== index));

  return (
    <div className="porte-monnaie">
      <ul className="porte-monnaie__plateau" aria-label="Plateau" data-testid="plateau">
        {valeurs.map((valeur, i) => (
          <li key={i}>
            <button type="button" className="bouton-argent" aria-label={`Retirer ${valeur} €`} onClick={() => retirer(i)}>
              <Argent valeur={valeur} />
            </button>
          </li>
        ))}
      </ul>
      {montantVisible && (
        <p className="porte-monnaie__montant" data-testid="montant-pose" aria-live="polite">
          {verbe} <strong>{totalPlateau(valeurs)} €</strong>
        </p>
      )}
      <div className="porte-monnaie__reserve" role="group" aria-label="Porte-monnaie">
        {VALEURS_ARGENT.map((valeur) => (
          <button key={valeur} type="button" className="bouton-argent" aria-label={`Poser ${valeur} €`} onClick={() => poser(valeur)}>
            <Argent valeur={valeur} />
          </button>
        ))}
      </div>
    </div>
  );
}
