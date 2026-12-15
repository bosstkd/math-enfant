import Dessin from './Dessin.jsx';
import useMiseAJour from '../hooks/useMiseAJour.js';

// Mise à jour de l'application (story #247), affichée seulement dans la consultation du mode parent (après le
// contrôle parental), jamais dans l'espace enfant : rien tant qu'aucune nouvelle version n'attend.
export const LIBELLE_METTRE_A_JOUR = 'Mettre à jour';
export const MESSAGE_NOUVELLE_VERSION = 'Une nouvelle version de l’application est prête.';
export const MESSAGE_PARTIE_GARDEE = 'La partie en cours de votre enfant est gardée.';

export default function MiseAJourApplication() {
  const [etat, mettreAJour] = useMiseAJour();
  if (etat === 'aJour') return null;
  return (
    <section className="mise-a-jour" aria-label="Mise à jour" data-testid="mise-a-jour" data-etat={etat}>
      <p className="mise-a-jour__message">{MESSAGE_NOUVELLE_VERSION}</p>
      <p className="mise-a-jour__aide">{MESSAGE_PARTIE_GARDEE}</p>
      <button type="button" className="bouton-mettre-a-jour" onClick={mettreAJour} disabled={etat === 'enCours'}>
        <Dessin nom="boucle" /> {LIBELLE_METTRE_A_JOUR}
      </button>
    </section>
  );
}
