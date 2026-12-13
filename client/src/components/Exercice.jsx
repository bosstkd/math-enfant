import { useState } from 'react';
import Autocollant from './Autocollant.jsx';
import Feedback from './Feedback.jsx';
import Mascotte from './Mascotte.jsx';
import { genererSerie } from '../logique/generateur.js';
import { BOUTONS_FIN, MESSAGES_FIN, bilanSerie, niveauValide } from '../logique/progression.js';
import { gagnerAutocollant } from '../services/album.js';

export const MESSAGE_DEBUT = 'Trouve la bonne réponse !';
export const MESSAGE_AUTOCOLLANT = 'Tu as gagné un autocollant !';

// Série de 5 calculs : l'enfant touche une des 3 réponses, reçoit une correction encourageante
// (<Feedback>), puis réessaie ou passe au calcul suivant. Aucun score d'erreurs n'est affiché.
// Pas de chronomètre : on avance uniquement au rythme de l'enfant.
// Fin de série : bilan (calculs réussis du premier coup) → `onFinSerie({ niveau, issue, bonnes, niveauSerie })`
// (`niveau` = niveau retenu après la série, `niveauSerie` = niveau auquel la série a été jouée).
// La série suivante utilise la propriété `niveau` en vigueur (mise à jour par le parent).
// Réutilisable par les jeux (ex. petite boutique) : `generer(operationId, niveau, aleatoire)` fabrique la série,
// `Enonce({ exercice, onRepondre })` affiche un calcul et appelle `onRepondre(valeur)`, `messageDebut` = bulle de Pilou.
// Série terminée (toutes les questions répondues) : 1 autocollant gagné (`gagner`, quel que soit le score) ;
// une série quittée avant la fin n'appelle jamais `gagner` (rien n'est affiché).
export default function Exercice({
  operation,
  niveau = 1,
  aleatoire = Math.random,
  onReponse,
  onFinSerie,
  generer = genererSerie,
  Enonce = EnonceChoix,
  messageDebut = MESSAGE_DEBUT,
  gagner = gagnerAutocollant,
}) {
  const [serie, setSerie] = useState(() => generer(operation.id, niveau, aleatoire));
  const [index, setIndex] = useState(0);
  // Réponse en cours de correction : { correcte, numero } ou null. `numero` renouvelle le message.
  const [retour, setRetour] = useState(null);
  // Résultat du premier essai de chaque calcul (true/false), pour le bilan de fin de série.
  const [premiers, setPremiers] = useState([]);
  const [bilan, setBilan] = useState(null);
  const [autocollant, setAutocollant] = useState(null);

  function repondre(valeur) {
    const exercice = serie[index];
    const correcte = valeur === exercice.resultat;
    onReponse?.({ exercice, reponse: valeur, correcte });
    if (premiers[index] === undefined) {
      const copie = [...premiers];
      copie[index] = correcte;
      setPremiers(copie);
    }
    setRetour({ correcte, numero: (retour?.numero ?? 0) + 1 });
  }

  function suivant() {
    setRetour(null);
    setIndex(index + 1);
    if (index + 1 >= serie.length) {
      const bonnes = premiers.filter(Boolean).length;
      const resultat = { ...bilanSerie(niveau, bonnes), bonnes, niveauSerie: niveauValide(niveau) };
      setBilan(resultat);
      onFinSerie?.(resultat);
      setAutocollant(gagner());
    }
  }

  function rejouer() {
    setSerie(generer(operation.id, bilan?.niveau ?? niveau, aleatoire));
    setIndex(0);
    setRetour(null);
    setPremiers([]);
    setBilan(null);
    setAutocollant(null);
  }

  if (index >= serie.length) {
    const issue = bilan?.issue ?? 'continue';
    return (
      <section className="exercice" aria-label="Série terminée">
        <Mascotte message={MESSAGES_FIN[issue]} humeur="joie" />
        {issue === 'monte' && (
          <p className="exercice__trophee" aria-hidden="true">
            🏆
          </p>
        )}
        {autocollant && (
          <div className="gain" data-testid="autocollant-gagne">
            <p className="gain__titre">{MESSAGE_AUTOCOLLANT}</p>
            <Autocollant autocollant={autocollant} grand />
          </div>
        )}
        <button type="button" className="bouton-rejouer" onClick={rejouer}>
          {BOUTONS_FIN[issue]}
        </button>
      </section>
    );
  }

  const exercice = serie[index];
  return (
    <section className="exercice" aria-label="Exercice">
      {!retour && <Mascotte message={messageDebut} />}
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

// Énoncé par défaut : le calcul et 3 réponses à toucher.
function EnonceChoix({ exercice, onRepondre }) {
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
