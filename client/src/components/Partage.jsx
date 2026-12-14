import { useState } from 'react';
import useBrouillon from '../hooks/useBrouillon.js';
import { destinatairesValides, donnerPart, recusParValeur, reprendrePart } from '../logique/boutique.js';
import Dessin from './Dessin.jsx';
import { Argent } from './PorteMonnaie.jsx';

// Enfants illustrés (2 à 5 par partage), sans prénom : noms de dessins SVG (components/Dessin.jsx).
export const VISAGES = ['enfant-1', 'enfant-2', 'enfant-3', 'enfant-4', 'enfant-5'];

// Une part dessinée : un article (dessin SVG) ou une pièce / un billet.
function DessinPart({ exercice, valeur, mini = false }) {
  if (exercice.nature === 'articles') {
    return (
      <span aria-hidden="true" className={mini ? 'part part--mini' : 'part'}>
        <Dessin nom={exercice.article.dessin} />
      </span>
    );
  }
  return <Argent valeur={valeur} mini={mini} />;
}

const libellePart = (exercice, valeur) => (exercice.nature === 'articles' ? exercice.article.nom : `${valeur} €`);

// Partage (petite boutique, division) : l'enfant touche une part du tas, puis un enfant pour la lui donner.
// Toucher les parts reçues par un enfant lui en reprend une (retour au tas) : le partage se corrige à tout moment.
// Parts reçues regroupées par valeur : un bouton par valeur, l'enfant choisit laquelle reprendre (billet ou pièce).
// Ensuite il choisit combien reçoit chacun parmi 3 réponses. Le partage est une aide : la réponse reste
// toujours possible. Aucun minuteur, aucun compteur affiché. Le partage est gardé par <Exercice> (brouillon) :
// retrouvé après « Réessayer ».
export default function Partage({ exercice, onRepondre, brouillon, onBrouillon }) {
  // Pour chaque part (même ordre que `exercice.parts`) : index de l'enfant qui l'a reçue, ou null.
  const [destinataires, setDestinataires] = useBrouillon(brouillon, onBrouillon, (d) => destinatairesValides(d, exercice));
  const [choisie, setChoisie] = useState(null);

  function donner(enfant) {
    if (choisie === null) return;
    setDestinataires(donnerPart(destinataires, choisie, enfant));
    setChoisie(null);
  }

  function reprendre(enfant, valeur) {
    setDestinataires(reprendrePart(destinataires, enfant, { valeur, parts: exercice.parts }));
    setChoisie(null);
  }

  const reste = exercice.parts.map((valeur, i) => ({ valeur, i })).filter(({ i }) => destinataires[i] === null);
  const unite = exercice.unite ? ` ${exercice.unite}` : '';
  // Plusieurs valeurs de parts dans l'énoncé : le bouton nomme la valeur reprise.
  const valeursMelees = new Set(exercice.parts).size > 1;
  const libelleReprise = (enfant, valeur) =>
    valeursMelees && valeur !== undefined
      ? `Reprendre une part de ${libellePart(exercice, valeur)} à l’enfant ${enfant + 1}`
      : `Reprendre une part à l’enfant ${enfant + 1}`;

  return (
    <div className="partage" data-testid="partage">
      <ul className="partage__tas" aria-label="À partager" data-testid="tas">
        {reste.map(({ valeur, i }) => (
          <li key={i}>
            <button
              type="button"
              className="bouton-part"
              aria-pressed={choisie === i}
              aria-label={libellePart(exercice, valeur)}
              data-valeur={valeur}
              onClick={() => setChoisie(choisie === i ? null : i)}
            >
              <DessinPart exercice={exercice} valeur={valeur} />
            </button>
          </li>
        ))}
      </ul>
      <ul className="partage__enfants" aria-label="Enfants">
        {Array.from({ length: exercice.enfants }, (_, enfant) => (
          <li key={enfant} className="partage__enfant" data-testid="enfant">
            <button type="button" className="bouton-enfant" aria-label={`Enfant ${enfant + 1}`} onClick={() => donner(enfant)}>
              <Dessin nom={VISAGES[enfant]} className="enfant__visage" />
            </button>
            <RecusEnfant
              exercice={exercice}
              groupes={recusParValeur(destinataires, exercice.parts, enfant)}
              libelle={(valeur) => libelleReprise(enfant, valeur)}
              onReprendre={(valeur) => reprendre(enfant, valeur)}
            />
          </li>
        ))}
      </ul>
      <p className="partage__question">Chacun reçoit ?</p>
      <div className="exercice__reponses" role="group" aria-label="Réponses">
        {exercice.propositions.map((p) => (
          <button key={p} type="button" className="bouton-reponse" onClick={() => onRepondre(p)}>
            {p}
            {unite}
          </button>
        ))}
      </div>
    </div>
  );
}

// Parts reçues par un enfant : un bouton par valeur reçue (toucher = en reprendre une de cette valeur) ;
// rien reçu → emplacement vide désactivé.
function RecusEnfant({ exercice, groupes, libelle, onReprendre }) {
  return (
    <div className="partage__recus" data-testid="recu">
      {groupes.length === 0 && <button type="button" className="partage__recu" aria-label={libelle()} disabled />}
      {groupes.map(({ valeur, indices }) => (
        <button
          key={valeur}
          type="button"
          className="partage__recu"
          data-valeur={valeur}
          aria-label={libelle(valeur)}
          onClick={() => onReprendre(valeur)}
        >
          {indices.map((i) => (
            <DessinPart key={i} exercice={exercice} valeur={valeur} mini />
          ))}
        </button>
      ))}
    </div>
  );
}
