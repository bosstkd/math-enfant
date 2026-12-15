import { useEffect, useState } from 'react';
import Autocollant from './Autocollant.jsx';
import Feedback from './Feedback.jsx';
import Mascotte from './Mascotte.jsx';
import { genererSerie } from '../logique/generateur.js';
import { BOUTONS_FIN, MESSAGES_FIN, bilanSerie, niveauValide } from '../logique/progression.js';
import { partieValide } from '../logique/parties.js';
import { sonReponse } from '../logique/sons.js';
import { gagnerAutocollant } from '../services/album.js';
import { jouerSon } from '../services/sons.js';
import { ecrirePartie, effacerPartie, lirePartie } from '../services/parties.js';
import Dessin from './Dessin.jsx';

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
// Brouillon : `Enonce` reçoit aussi `brouillon` / `onBrouillon` (argent posé, partage, plateau…), gardés par
// l'exercice pendant la correction : « Réessayer » retrouve l'énoncé tel que l'enfant l'avait laissé ; effacé au calcul suivant.
// `memoriser` (clé, optionnelle) : la partie en cours est gardée localement (services/parties.js) et reprise au retour
// si le niveau est le même ; elle est effacée en fin de série. Ainsi une partie quittée est terminée plus tard, puis
// enregistrée comme toute série (aucun enregistrement par réponse).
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
  memoriser = null,
}) {
  // Partie reprise (même opération, même niveau) ou nouvelle série.
  const [depart] = useState(
    () =>
      (memoriser && partieValide(lirePartie(memoriser), { operation: operation.id, niveau: niveauValide(niveau) })) || {
        niveau: niveauValide(niveau),
        serie: generer(operation.id, niveau, aleatoire),
        index: 0,
        premiers: [],
        brouillon: null,
      },
  );
  const [niveauJeu, setNiveauJeu] = useState(depart.niveau);
  const [serie, setSerie] = useState(depart.serie);
  const [index, setIndex] = useState(depart.index);
  // Réponse en cours de correction : { correcte, reponse, numero } ou null. `numero` renouvelle le message ;
  // `reponse` (valeur donnée) est passée à <Feedback> (ex. graduation touchée, marquée dans la correction).
  const [retour, setRetour] = useState(null);
  // Résultat du premier essai de chaque calcul (true/false), pour le bilan de fin de série.
  const [premiers, setPremiers] = useState(depart.premiers);
  // État de l'énoncé en cours (conservé après « Réessayer »).
  const [brouillon, setBrouillon] = useState(depart.brouillon);
  const [bilan, setBilan] = useState(null);
  const [autocollant, setAutocollant] = useState(null);

  // Partie mémorisée à chaque changement ; effacée une fois la série terminée.
  useEffect(() => {
    if (!memoriser) return;
    if (index >= serie.length) effacerPartie(memoriser);
    else ecrirePartie(memoriser, { niveau: niveauJeu, serie, index, premiers: [...premiers].map((p) => p ?? null), brouillon });
  }, [memoriser, niveauJeu, serie, index, premiers, brouillon]);

  function repondre(valeur) {
    const exercice = serie[index];
    const correcte = valeur === exercice.resultat;
    onReponse?.({ exercice, reponse: valeur, correcte });
    // Son de la correction : joie, tiroir-caisse (paiement juste) ou son doux (à revoir).
    jouerSon(sonReponse(exercice, correcte));
    if (premiers[index] === undefined) {
      const copie = [...premiers];
      copie[index] = correcte;
      setPremiers(copie);
    }
    setRetour({ correcte, reponse: valeur, numero: (retour?.numero ?? 0) + 1 });
  }

  function suivant() {
    setRetour(null);
    setBrouillon(null);
    setIndex(index + 1);
    if (index + 1 >= serie.length) {
      const bonnes = premiers.filter(Boolean).length;
      const resultat = { ...bilanSerie(niveau, bonnes), bonnes, niveauSerie: niveauValide(niveau) };
      setBilan(resultat);
      onFinSerie?.(resultat);
      const gagne = gagner();
      setAutocollant(gagne);
      // Fanfare avec l'apparition de l'autocollant gagné.
      if (gagne) jouerSon('fanfare');
    }
  }

  function rejouer() {
    const prochain = bilan?.niveau ?? niveau;
    setNiveauJeu(niveauValide(prochain));
    setSerie(generer(operation.id, prochain, aleatoire));
    setIndex(0);
    setRetour(null);
    setPremiers([]);
    setBrouillon(null);
    setBilan(null);
    setAutocollant(null);
  }

  if (index >= serie.length) {
    const issue = bilan?.issue ?? 'continue';
    return (
      <section className="exercice" aria-label="Série terminée">
        <Mascotte message={MESSAGES_FIN[issue]} expression="contente" celebration={autocollant ? autocollant.id : null} />
        {issue === 'monte' && (
          <p className="exercice__trophee" aria-hidden="true">
            <Dessin nom="trophee" />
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
      {!retour && <Mascotte message={messageDebut} expression="curieuse" />}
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
          reponse={retour.reponse}
          aleatoire={aleatoire}
          onReessayer={() => setRetour(null)}
          onSuivant={suivant}
        />
      ) : (
        <Enonce exercice={exercice} onRepondre={repondre} brouillon={brouillon} onBrouillon={setBrouillon} />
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
