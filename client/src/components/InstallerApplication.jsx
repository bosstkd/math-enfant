import Dessin from './Dessin.jsx';
import useInstallation from '../hooks/useInstallation.js';

// Installation de l'application (story #245), affichée seulement dans la consultation du mode parent (après le
// contrôle parental) : jamais dans l'espace enfant. Bouton qui déclenche l'invite mise en attente
// (services/installation.js), mode d'emploi illustré sur iPhone/iPad, phrase simple ailleurs ; rien si déjà installée.
export const LIBELLE_INSTALLER = 'Installer l’application';
export const ETAPES_IOS = [
  { id: 'partager', dessin: 'partager', texte: 'Touchez « Partager »' },
  { id: 'ecran-accueil', dessin: 'ecran-accueil', texte: 'Puis « Sur l’écran d’accueil »' },
];
export const MESSAGE_NON_SUPPORTEE = 'Pour installer l’application, ouvrez-la avec Chrome ou Edge.';

export default function InstallerApplication() {
  const [etat, installer] = useInstallation();
  if (etat === 'installee') return null;
  return (
    <section className="installation" aria-label={LIBELLE_INSTALLER} data-testid="installation" data-etat={etat}>
      {etat === 'disponible' && (
        <button type="button" className="bouton-installer" onClick={installer}>
          <Dessin nom="ecran-accueil" /> {LIBELLE_INSTALLER}
        </button>
      )}
      {etat === 'ios' && (
        <ol className="installation__etapes" aria-label={LIBELLE_INSTALLER}>
          {ETAPES_IOS.map((e) => (
            <li key={e.id} className="installation__etape" data-testid={`etape-${e.id}`}>
              <Dessin nom={e.dessin} className="installation__illustration" />
              <span>{e.texte}</span>
            </li>
          ))}
        </ol>
      )}
      {etat === 'autre-navigateur' && <p className="installation__aide">{MESSAGE_NON_SUPPORTEE}</p>}
    </section>
  );
}
