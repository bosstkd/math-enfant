import { useState } from 'react';
import Assemblage from './Assemblage.jsx';
import Dessin from './Dessin.jsx';
import CorrectionRetenue from './CorrectionRetenue.jsx';
import Mascotte from './Mascotte.jsx';
import { choisirMessage, expliquer } from '../logique/feedback.js';

// Un élément dessiné : un objet seul, ou un paquet (objet + nombre, ex. une dizaine).
function Morceau({ objet, valeur, enleve }) {
  const classe = enleve ? ' illustration__objet--enleve' : '';
  if (valeur === 1) {
    return (
      <span aria-hidden="true" className={`illustration__objet${classe}`}>
        <Dessin nom={objet} />
      </span>
    );
  }
  return (
    <span aria-hidden="true" className={`illustration__paquet${classe}`} data-valeur={valeur}>
      <Dessin nom={objet} />
      <span className="illustration__nombre">{valeur}</span>
    </span>
  );
}

// Illustration de la correction : des boîtes d'objets à compter (objets enlevés barrés),
// les dizaines regroupées en paquets pour rester lisibles sur téléphone.
// `libelle` ne donne pas le résultat tant que l'enfant n'a pas demandé la solution.
// `groupes` : ceux de la solution par défaut ; pendant l'indice, `explication.groupesIndice` (division : objets
// encore à partager, pour que l'enfant fasse les groupes lui-même).
export function Illustration({ explication, libelle = explication.solution, groupes = explication.groupes }) {
  const { objet, signe } = explication;
  return (
    <div className="illustration" role="img" aria-label={libelle} data-testid="illustration">
      {groupes.map((g, i) => (
        <span key={i} className="illustration__morceau">
          {i > 0 && signe && (
            <span className="illustration__signe" aria-hidden="true">
              {signe}
            </span>
          )}
          <span className="illustration__groupe" data-testid="groupe">
            {g.morceaux.map((m, j) => (
              <Morceau key={j} objet={objet} {...m} />
            ))}
          </span>
        </span>
      ))}
    </div>
  );
}

// Marché (`exercice.contexte === 'marche'`) : l'addition des prix posée avec les objets du panier
// (« ? » pendant l'indice, le total avec la solution).
export function AdditionPanier({ articles, total = null }) {
  const resultat = total === null ? '?' : `${total} €`;
  const prix = articles.map((a) => `${a.prix} €`);
  const libelle = `${prix.join(' + ')} = ${resultat}`;
  return (
    <div className="addition-prix" role="img" aria-label={libelle} data-testid="addition-prix">
      {articles.map((article, i) => (
        <span key={i} className="addition-prix__terme">
          {i > 0 && (
            <span className="addition-prix__signe" aria-hidden="true">
              +
            </span>
          )}
          <span className="addition-prix__objet" aria-hidden="true">
            <Dessin nom={article.dessin} />
            <span className="addition-prix__prix">{article.prix} €</span>
          </span>
        </span>
      ))}
      <span className="addition-prix__signe" aria-hidden="true">
        =
      </span>
      <span className="addition-prix__total" aria-hidden="true">
        {resultat}
      </span>
    </div>
  );
}

// Retour après une réponse : message de Pilou. Si la réponse est à revoir, d'abord un indice
// (illustration + phrase, sans le résultat) avec « Réessayer » ou « Solution » ; la solution
// n'apparaît qu'à la demande, suivie de « Suivant ». Aucun score affiché.
// Pilou réagit : joie (bonne réponse) ou encouragement (réponse à revoir), jamais de tristesse.
// Jeu « Dizaines et unités » (`explication.assemblage`) : le bon assemblage de barres et de cubes est dessiné
// avec la solution (tout de suite si la réponse est juste), jamais pendant l'indice.
// Addition / soustraction avec retenue (`explication.retenue`) : <CorrectionRetenue> (barres et cubes animés,
// bouton « Revoir ») remplace les objets à compter, pendant l'indice comme avec la solution ; la scène est
// remontée (`key`) à l'affichage de la solution, donc l'animation repart d'elle-même depuis le début.
export default function Feedback({ exercice, correcte, aleatoire = Math.random, onReessayer, onSuivant }) {
  const [message] = useState(() => choisirMessage(correcte, aleatoire));
  const [solutionVue, setSolutionVue] = useState(false);
  const explication = expliquer(exercice);
  const indice = !correcte && !solutionVue;

  return (
    <section className={`feedback feedback--${correcte ? 'bravo' : 'aide'}`} aria-label="Correction">
      <Mascotte message={message} humeur={correcte ? 'joie' : 'encourage'} />
      {explication.assemblage && !indice && <Assemblage {...explication.assemblage} libelle={explication.solution} />}
      {!correcte && (
        <>
          {exercice.contexte === 'marche' && (
            <AdditionPanier articles={exercice.articles} total={indice ? null : exercice.resultat} />
          )}
          {explication.retenue && (
            <CorrectionRetenue
              key={indice ? 'indice' : 'solution'}
              retenue={explication.retenue}
              libelle={indice ? explication.indice : explication.solution}
            />
          )}
          {!explication.assemblage && !explication.retenue && (
            <Illustration
              explication={explication}
              libelle={indice ? explication.indice : explication.solution}
              groupes={indice ? explication.groupesIndice : explication.groupes}
            />
          )}
          <p className="feedback__phrase">{indice ? explication.indice : explication.phrase}</p>
        </>
      )}
      <p className="feedback__solution" data-testid="solution">
        {indice ? explication.question : explication.solution}
      </p>
      <div className="feedback__actions">
        {indice ? (
          <>
            <button type="button" className="bouton-action bouton-action--secondaire" onClick={onReessayer}>
              Réessayer
            </button>
            <button type="button" className="bouton-action" onClick={() => setSolutionVue(true)}>
              Solution
            </button>
          </>
        ) : (
          <button type="button" className="bouton-action" onClick={onSuivant}>
            Suivant
          </button>
        )}
      </div>
    </section>
  );
}
