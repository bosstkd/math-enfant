import { useState } from 'react';
import Mascotte from './Mascotte.jsx';
import { choisirMessage, expliquer } from '../logique/feedback.js';

// Illustration de la correction : des boîtes d'objets à compter (objets enlevés barrés).
export function Illustration({ explication }) {
  const { groupes, objet, signe, solution } = explication;
  return (
    <div className="illustration" role="img" aria-label={solution} data-testid="illustration">
      {groupes.map((g, i) => (
        <span key={i} className="illustration__morceau">
          {i > 0 && signe && (
            <span className="illustration__signe" aria-hidden="true">
              {signe}
            </span>
          )}
          <span className="illustration__groupe" data-testid="groupe">
            {Array.from({ length: g.nombre }, (_, j) => (
              <span
                key={j}
                aria-hidden="true"
                className={`illustration__objet${j >= g.nombre - g.enleves ? ' illustration__objet--enleve' : ''}`}
              >
                {objet}
              </span>
            ))}
          </span>
        </span>
      ))}
    </div>
  );
}

// Retour après une réponse : message de Pilou ; si la réponse est à revoir,
// explication illustrée et choix entre « Réessayer » et « Suivant ». Aucun score affiché.
export default function Feedback({ exercice, correcte, aleatoire = Math.random, onReessayer, onSuivant }) {
  const [message] = useState(() => choisirMessage(correcte, aleatoire));
  const explication = expliquer(exercice);

  return (
    <section className={`feedback feedback--${correcte ? 'bravo' : 'aide'}`} aria-label="Correction">
      <Mascotte message={message} />
      {!correcte && (
        <>
          <Illustration explication={explication} />
          <p className="feedback__phrase">{explication.phrase}</p>
        </>
      )}
      <p className="feedback__solution" data-testid="solution">
        {explication.solution}
      </p>
      <div className="feedback__actions">
        {!correcte && (
          <button type="button" className="bouton-action bouton-action--secondaire" onClick={onReessayer}>
            Réessayer
          </button>
        )}
        <button type="button" className="bouton-action" onClick={onSuivant}>
          Suivant
        </button>
      </div>
    </section>
  );
}
