import Dessin from './Dessin.jsx';
import { NIVEAU_MAX } from '../logique/progression.js';

// Niveau sous forme d'étoiles SVG (pleines jusqu'au niveau atteint, grisées au-delà) : aucun caractère dont le
// rendu dépendrait des polices du système.
export default function Etoiles({ niveau, className = '' }) {
  return (
    <p className={`niveau ${className}`.trim()} role="img" aria-label={`Niveau ${niveau} sur ${NIVEAU_MAX}`} data-testid="niveau">
      {Array.from({ length: NIVEAU_MAX }, (_, i) => (
        <span key={i} aria-hidden="true" className={`niveau__etoile${i < niveau ? ' niveau__etoile--pleine' : ''}`}>
          <Dessin nom="etoile" />
        </span>
      ))}
    </p>
  );
}
