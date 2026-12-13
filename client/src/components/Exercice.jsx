import { useState } from 'react';
import Feedback from './Feedback.jsx';
import Mascotte from './Mascotte.jsx';
import { genererSerie } from '../logique/generateur.js';

export const MESSAGE_DEBUT = 'Trouve la bonne réponse !';
export const MESSAGE_FIN = 'Bravo, série terminée !';

// Série de 5 calculs : l'enfant touche une des 3 réponses, reçoit une correction encourageante
// (<Feedback>), puis réessaie ou passe au calcul suivant. Aucun score d'erreurs n'est affiché.
// Pas de chronomètre : on avance uniquement au rythme de l'enfant.
export default function Exercice({ operation, niveau = 1, aleatoire = Math.random, onReponse }) {
  const [serie, setSerie] = useState(() => genererSerie(operation.id, niveau, aleatoire));
  const [index, setIndex] = useState(0);
  // Réponse en cours de correction : { correcte, numero } ou null. `numero` renouvelle le message.
  const [retour, setRetour] = useState(null);

  function repondre(valeur) {
    const exercice = serie[index];
    const correcte = valeur === exercice.resultat;
    onReponse?.({ exercice, reponse: valeur, correcte });
    setRetour({ correcte, numero: (retour?.numero ?? 0) + 1 });
  }

  function suivant() {
    setRetour(null);
    setIndex(index + 1);
  }

  function rejouer() {
    setSerie(genererSerie(operation.id, niveau, aleatoire));
    setIndex(0);
    setRetour(null);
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
      {!retour && <Mascotte message={MESSAGE_DEBUT} />}
      <ol className="exercice__progression" aria-label={`Calcul ${index + 1} sur ${serie.length}`}>
        {serie.map((e, i) => (
          <li
            key={i}
            className={`exercice__point${i < index ? ' exercice__point--fait' : ''}${i === index ? ' exercice__point--actuel' : ''}`}
          />
        ))}
      </ol>
      {retour ? (
        <Feedback
          key={retour.numero}
          exercice={exercice}
          correcte={retour.correcte}
          aleatoire={aleatoire}
          onReessayer={() => setRetour(null)}
          onSuivant={suivant}
        />
      ) : (
        <Enonce exercice={exercice} onRepondre={repondre} />
      )}
    </section>
  );
}

function Enonce({ exercice, onRepondre }) {
  return (
    <>
      <p className="exercice__enonce" data-testid="enonce">
        {exercice.enonce}
      </p>
      <div className="exercice__reponses" role="group" aria-label="Réponses">
        {exercice.propositions.map((p) => (
          <button key={p} type="button" className="bouton-reponse" onClick={() => onRepondre(p)}>
            {p}
          </button>
        ))}
      </div>
    </>
  );
}
