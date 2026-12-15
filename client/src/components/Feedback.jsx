import { useState } from 'react';
import Assemblage from './Assemblage.jsx';
import Dessin from './Dessin.jsx';
import CorrectionRetenue from './CorrectionRetenue.jsx';
import Mascotte from './Mascotte.jsx';
import { CorrectionPanier } from './Panier.jsx';
import { CorrectionGrenouille } from './LigneNumerique.jsx';
import { Argent } from './PorteMonnaie.jsx';
import { choisirMessage, expliquer } from '../logique/feedback.js';
import { exempleMonnaie } from '../logique/marche.js';
import { estPaiement, messagePaiement } from '../logique/sons.js';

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

// « Rendre la monnaie » (`explication.monnaie`) : le billet donné, moins le prix de l'achat (objets + total),
// égale la monnaie à rendre : « ? » pendant l'indice ; avec la solution, la somme et un exemple de combinaison
// juste en pièces et billets de la boutique.
export function MonnaieRendue({ exercice, solution = false }) {
  const { billet, total, articles, resultat } = exercice;
  const monnaie = solution ? `${resultat} €` : '?';
  const exemple = solution ? exempleMonnaie(resultat) : [];
  const libelle = `${billet} € − ${total} € = ${monnaie}${solution ? ` : ${exemple.map((v) => `${v} €`).join(' + ')}` : ''}`;
  return (
    <div className="monnaie-rendue" role="img" aria-label={libelle} data-testid="monnaie-rendue">
      <span className="monnaie-rendue__terme" data-testid="monnaie-billet" aria-hidden="true">
        <Argent valeur={billet} />
      </span>
      <span className="monnaie-rendue__signe" aria-hidden="true">
        −
      </span>
      <span className="monnaie-rendue__terme monnaie-rendue__achat" data-testid="monnaie-prix" aria-hidden="true">
        {articles.map((article, i) => (
          <Dessin key={i} nom={article.dessin} />
        ))}
        <span className="monnaie-rendue__prix">{total} €</span>
      </span>
      <span className="monnaie-rendue__signe" aria-hidden="true">
        =
      </span>
      <span className="monnaie-rendue__terme monnaie-rendue__resultat" data-testid="monnaie-attendue" aria-hidden="true">
        {solution ? (
          <>
            <span className="monnaie-rendue__exemple" data-testid="monnaie-exemple">
              {exemple.map((v, i) => (
                <Argent key={i} valeur={v} mini />
              ))}
            </span>
            <span className="monnaie-rendue__prix">{monnaie}</span>
          </>
        ) : (
          <span className="monnaie-rendue__prix">?</span>
        )}
      </span>
    </div>
  );
}

// Retour après une réponse : message de Pilou. Si la réponse est à revoir, d'abord un indice
// (illustration + phrase, sans le résultat) avec « Réessayer » ou « Solution » ; la solution
// n'apparaît qu'à la demande, suivie de « Suivant ». Aucun score affiché.
// Pilou réagit : contente + confettis (bonne réponse) ou encourageante (réponse à revoir, sans fête ni tristesse).
// Jeu « Dizaines et unités » (`explication.assemblage`) : le bon assemblage de barres et de cubes est dessiné
// avec la solution (tout de suite si la réponse est juste), jamais pendant l'indice.
// Addition / soustraction avec retenue (`explication.retenue`) : <CorrectionRetenue> (barres et cubes animés,
// bouton « Revoir ») remplace les objets à compter, pendant l'indice comme avec la solution ; la scène est
// remontée (`key`) à l'affichage de la solution, donc l'animation repart d'elle-même depuis le début.
// Paiement juste (porte-monnaie, `estPaiement`) : confirmation « Payé ! » / « Monnaie rendue ! » avec le tiroir-caisse,
// équivalent visuel du son de caisse.
// Le panier (`explication.panier`) : <CorrectionPanier> (sachets remplis / partage fait + calcul écrit).
// La grenouille (`explication.grenouille`) : <CorrectionGrenouille> (ligne numérique) ; la grenouille fait chaque saut
// pendant l'indice (arrivée écrite « ? ») comme avec la solution ; `reponse` (graduation touchée) y est marquée,
// à côté de la bonne arrivée avec la solution.
export default function Feedback({ exercice, correcte, reponse = null, aleatoire = Math.random, onReessayer, onSuivant }) {
  const [message] = useState(() => choisirMessage(correcte, aleatoire));
  const [solutionVue, setSolutionVue] = useState(false);
  const explication = expliquer(exercice);
  const indice = !correcte && !solutionVue;

  return (
    <section className={`feedback feedback--${correcte ? 'bravo' : 'aide'}`} aria-label="Correction">
      <Mascotte message={message} expression={correcte ? 'contente' : 'encourageante'} celebration={correcte} />
      {correcte && estPaiement(exercice) && (
        <p className="feedback__paiement" data-testid="paiement-valide" role="status">
          <Dessin nom="caisse" /> {messagePaiement(exercice)}
        </p>
      )}
      {explication.assemblage && !indice && <Assemblage {...explication.assemblage} libelle={explication.solution} />}
      {explication.grenouille && (
        <CorrectionGrenouille
          key={indice ? 'indice' : 'solution'}
          exercice={exercice}
          solution={!indice}
          choisie={Number.isInteger(reponse) ? reponse : null}
          libelle={indice ? explication.indice : explication.solution}
        />
      )}
      {!correcte && (
        <>
          {exercice.contexte === 'marche' && exercice.operation === 'addition' && (
            <AdditionPanier articles={exercice.articles} total={indice ? null : exercice.resultat} />
          )}
          {explication.monnaie && <MonnaieRendue exercice={exercice} solution={!indice} />}
          {explication.panier && <CorrectionPanier exercice={exercice} solution={!indice} />}
          {explication.retenue && (
            <CorrectionRetenue
              key={indice ? 'indice' : 'solution'}
              retenue={explication.retenue}
              libelle={indice ? explication.indice : explication.solution}
            />
          )}
          {!explication.assemblage && !explication.retenue && !explication.monnaie && !explication.panier && !explication.grenouille && (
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
