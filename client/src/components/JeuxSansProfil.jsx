import { useState } from 'react';
import { ajouterJeuxAppareil, jeuxDeLAppareil } from '../services/jeuxAppareil.js';
import Avatar from './Avatar.jsx';

// « Jeux faits sans profil sur cet appareil » (story #328), espace parent seulement (après le contrôle parental et la
// connexion du compte) : jeux ouverts sans profil après une déconnexion (données de l'appareil, jamais envoyées).
// Le parent touche l'enfant à qui les ajouter, confirme, et ils s'ajoutent à ses progrès (rien n'est écrasé : niveau
// le plus haut, calculs et autocollants additionnés), puis partent vers le serveur avec ceux de l'enfant.

export const TITRE_JEUX_SANS_PROFIL = 'Jeux faits sans profil sur cet appareil';
export const AIDE_JEUX_SANS_PROFIL =
  'Ces jeux ont été faits sans profil, par exemple après une déconnexion : ils ne sont gardés que sur cet appareil. Touchez l’enfant à qui les ajouter.';
export const resumeJeux = ({ calculs, autocollants }) =>
  `${calculs} calcul${calculs > 1 ? 's' : ''}, ${autocollants} autocollant${autocollants > 1 ? 's' : ''}.`;
export const confirmationJeux = (surnom) => `Ajouter ces jeux aux progrès de ${surnom} ?`;
export const messageJeuxAjoutes = (surnom) => `Jeux de cet appareil ajoutés aux progrès de ${surnom}.`;

export default function JeuxSansProfil({ profils = [], onAjoutes }) {
  const [choisi, setChoisi] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [ajoutes, setAjoutes] = useState(null); // surnom de l'enfant qui les a reçus

  // Relu à chaque rendu : la 1re migration de l'appareil (liste des profils lue) peut les avoir déjà rangés.
  // Pendant la confirmation et l'ajout, le bloc reste affiché (les clés de l'appareil sont vidées avant la fin).
  const jeux = ajoutes || choisi ? null : jeuxDeLAppareil();
  if (!ajoutes && !choisi && (!jeux || profils.length === 0)) return null;

  async function ajouter(profil) {
    setEnvoi(true);
    const { statut } = await ajouterJeuxAppareil(profil.id);
    setEnvoi(false);
    setChoisi(null);
    if (statut !== 'ajoutes') return; // déjà rangés, ou plus aucun compte connu : rien n'a été ajouté
    setAjoutes(profil.surnom);
    onAjoutes?.(profil.id);
  }

  const etat = ajoutes ? 'ajoutes' : choisi ? 'confirmation' : 'propose';
  return (
    <section className="jeux-sans-profil" aria-label={TITRE_JEUX_SANS_PROFIL} data-testid="jeux-sans-profil" data-etat={etat}>
      <h2 className="mes-enfants__titre">{TITRE_JEUX_SANS_PROFIL}</h2>
      {ajoutes && (
        <p className="compte-parent__message" role="status" data-testid="message-jeux-sans-profil">
          {messageJeuxAjoutes(ajoutes)}
        </p>
      )}
      {!ajoutes && !choisi && (
        <>
          <p className="compte-parent__aide">{AIDE_JEUX_SANS_PROFIL}</p>
          <p className="compte-parent__aide" data-testid="resume-jeux-sans-profil">
            {resumeJeux(jeux)}
          </p>
          <div className="profil-enfant__actions" role="group" aria-label="Enfant qui reçoit les jeux de cet appareil">
            {profils.map((p) => (
              <button key={p.id} type="button" className="bouton-profil" aria-label={`Ajouter les jeux à ${p.surnom}`} onClick={() => setChoisi(p)}>
                <Avatar id={p.avatarId} petit /> {p.surnom}
              </button>
            ))}
          </div>
        </>
      )}
      {!ajoutes && choisi && (
        <div className="profil-enfant__confirmation" role="alertdialog" aria-label="Confirmation" data-testid="confirmation-jeux-sans-profil">
          <p className="profil-enfant__question">{confirmationJeux(choisi.surnom)}</p>
          <div className="profil-formulaire__actions">
            <button type="button" className="bouton-profil" disabled={envoi} onClick={() => ajouter(choisi)}>
              Oui, ajouter
            </button>
            <button type="button" className="bouton-profil" disabled={envoi} onClick={() => setChoisi(null)}>
              Annuler
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
