import BarreDix from './BarreDix.jsx';
import CubeUnite from './CubeUnite.jsx';

// Assemblage affiché (non manipulable) : `dizaines` barres de dix puis `unites` cubes.
// `libelle` = texte lu par les lecteurs d'écran (ne donne pas le nombre en mode « Lire »).
export default function Assemblage({ dizaines, unites, libelle }) {
  return (
    <div className="assemblage" role="img" aria-label={libelle} data-testid="assemblage">
      {dizaines > 0 && (
        <span className="assemblage__barres">
          {Array.from({ length: dizaines }, (_, i) => (
            <BarreDix key={i} />
          ))}
        </span>
      )}
      {unites > 0 && (
        <span className="assemblage__cubes">
          {Array.from({ length: unites }, (_, i) => (
            <CubeUnite key={i} />
          ))}
        </span>
      )}
    </div>
  );
}
