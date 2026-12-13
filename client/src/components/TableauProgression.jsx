import Etoiles from './Etoiles.jsx';
import IconeOperation from './IconeOperation.jsx';
import { NOTIONS } from '../data/operations.js';
import { ICONES_NOTION, LIBELLES_NOTION, NIVEAU_MIN, etatNotion } from '../logique/progression.js';
import Dessin from './Dessin.jsx';

// Tableau de progression de l'enfant : pour chaque notion (4 opérations + « Dizaines et unités »), le niveau atteint (étoiles)
// et l'état de la notion (acquise / à revoir / à découvrir). Uniquement ses propres progrès :
// aucun classement, aucun score, aucune comparaison.
export default function TableauProgression({ niveaux = {}, series = {} }) {
  return (
    <ul className="tableau-progression" aria-label="Mes progrès">
      {NOTIONS.map((op) => {
        const etat = etatNotion(series[op.id]);
        return (
          <li key={op.id} className="tableau-progression__ligne" style={{ '--couleur': op.couleur }} data-testid={`progres-${op.id}`}>
            <IconeOperation operation={op} taille={56} />
            <span className="tableau-progression__libelle">{op.libelle}</span>
            <Etoiles niveau={niveaux[op.id] ?? NIVEAU_MIN} className="tableau-progression__etoiles" />
            <span className={`notion notion--${etat}`} data-etat={etat}>
              <Dessin nom={ICONES_NOTION[etat]} /> {LIBELLES_NOTION[etat]}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
