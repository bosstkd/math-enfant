import { VALEURS_ARGENT, estPiece } from '../logique/boutique.js';

// Une pièce (ronde) ou un billet (rectangle), en argent pour jouer.
export function Argent({ valeur }) {
  return (
    <span aria-hidden="true" className={estPiece(valeur) ? 'argent argent--piece' : 'argent argent--billet'} data-valeur={valeur}>
      {valeur} €
    </span>
  );
}

// Porte-monnaie réutilisable : réserve de pièces (1 €, 2 €) et de billets (5 € à 50 €), plateau.
// Toucher la réserve pose l'argent sur le plateau ; toucher l'argent posé le retire.
// Contrôlé : `valeurs` = montants posés (dans l'ordre), `onChange(nouvellesValeurs)`.
// Le total n'est jamais affiché : c'est à l'enfant de le composer.
export default function PorteMonnaie({ valeurs, onChange }) {
  const poser = (valeur) => onChange([...valeurs, valeur]);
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
