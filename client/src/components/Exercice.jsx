import { useState } from 'react';
import Mascotte from './Mascotte.jsx';
import { genererSerie } from '../logique/generateur.js';

export const MESSAGE_DEBUT = 'Trouve la bonne réponse !';
export const MESSAGE_FIN = 'Bravo, série terminée !';

// Série de 5 calculs : l'enfant touche une des 3 réponses, puis passe au calcul suivant.
// Pas de chronomètre : on avance uniquement au rythme de l'enfant.
export default function Exercice({ operation, niveau = 1, aleatoire = Math.random, onReponse }) {
  const [serie, setSerie] = useState(() => genererSerie(operation.id, niveau, aleatoire));
  const [index, setIndex] = useState(0);

  function repondre(valeur) {
    const exercice = serie[index];
    onReponse?.({ exercice, reponse: valeur, correcte: valeur === exercice.resultat });
    setIndex(index + 1);
  }

  function rejouer() {
    setSerie(genererSerie(operation.id, niveau, aleatoire));
    setIndex(0);
  }

  if (index >= serie.length) {
    return (
      <section className="exercice" aria-label="Série terminée">
        <Mascotte message={MESSAGE_FIN} />
        <button type="button" className="bouton-rejouer" onClick={rejouer}>
          Rejouer
        </button>
      </section>
    );
  }

  const exercice = serie[index];
  return (
    <section className="exercice" aria-label="Exercice">
      <Mascotte message={MESSAGE_DEBUT} />
      <ol className="exercice__progression" aria-label={`Calcul ${index + 1} sur ${serie.length}`}>
        {serie.map((e, i) => (
          <li
            key={i}
            className={`exercice__point${i < index ? ' exercice__point--fait' : ''}${i === index ? ' exercice__point--actuel' : ''}`}
          />
        ))}
      </ol>
      <p className="exercice__enonce" data-testid="enonce">
        {exercice.enonce}
      </p>
      <div className="exercice__reponses" role="group" aria-label="Réponses">
        {exercice.propositions.map((p) => (
          <button key={p} type="button" className="bouton-reponse" onClick={() => repondre(p)}>
            {p}
          </button>
        ))}
      </div>
    </section>
  );
}
