import { useState } from 'react';
import { ancienProfilSansCle, anciensProgresDeLAppareil, oublierAncienProfil, rattacherAnciensProgres } from '../services/anciensProgres.js';
import Avatar from './Avatar.jsx';

// « Anciens progrès de cet appareil » (story #298), espace parent seulement (après le contrôle parental et la
// connexion du compte) : cet appareil garde un ancien profil anonyme d'avant les comptes que la migration du serveur
// n'a pas rattaché. Le parent touche l'enfant à qui l'ajouter, confirme, et ses progrès s'ajoutent (rien n'est
// écrasé : niveau le plus haut, calculs additionnés, autocollants additionnés).

export const TITRE_ANCIENS_PROGRES = 'Anciens progrès de cet appareil';
export const AIDE_ANCIENS_PROGRES =
  'Cet appareil garde des progrès d’avant les profils d’enfants. Touchez l’enfant à qui les ajouter.';
export const confirmationRattachement = (surnom) => `Ajouter ces anciens progrès à ceux de ${surnom} ?`;
export const MESSAGES_RATTACHEMENT = Object.freeze({
  aucun: 'Ces anciens progrès sont déjà rangés dans un profil : rien à ajouter.',
  refuses: 'Ces anciens progrès ne peuvent pas être ajoutés depuis cet appareil.',
  indisponible: 'Serveur injoignable pour l’instant : réessayez plus tard.',
});
export const messageRattaches = (surnom) => `Anciens progrès ajoutés à ceux de ${surnom}.`;
// Story #322 : appareil sans clé (très anciennes versions) : seul l'exploitant peut rattacher ses progrès.
export const AIDE_SANS_CLE =
  'Cet appareil garde des progrès d’avant les profils d’enfants, sans clé pour les ajouter d’ici. Donnez ce code à la personne qui gère l’application : elle les ajoutera au profil de votre enfant.';

/** Appareil sans clé : code de l'ancien profil à transmettre, puis « Code transmis » le retire de l'appareil. */
function CodeSansCle({ code }) {
  const [visible, setVisible] = useState(true);
  if (!visible) return null;
  return (
    <section className="anciens-progres" aria-label={TITRE_ANCIENS_PROGRES} data-testid="anciens-progres" data-etat="sans-cle">
      <h2 className="mes-enfants__titre">{TITRE_ANCIENS_PROGRES}</h2>
      <p className="compte-parent__aide">{AIDE_SANS_CLE}</p>
      <p className="anciens-progres__code" data-testid="code-ancien-profil">
        {code}
      </p>
      <div className="profil-formulaire__actions">
        <button
          type="button"
          className="bouton-profil"
          onClick={() => {
            oublierAncienProfil();
            setVisible(false);
          }}
        >
          Code transmis
        </button>
      </div>
    </section>
  );
}

export default function AnciensProgres({ profils = [], onRattaches, onSessionPerdue }) {
  const [present] = useState(() => anciensProgresDeLAppareil() !== null);
  const [sansCle] = useState(() => ancienProfilSansCle());
  const [choisi, setChoisi] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [resultat, setResultat] = useState(null); // { statut, surnom }

  if (!present && sansCle) return <CodeSansCle code={sansCle} />;
  if (!present || profils.length === 0) return null;
  const termine = resultat && resultat.statut !== 'indisponible';

  async function rattacher(profil) {
    setEnvoi(true);
    const r = await rattacherAnciensProgres(profil.id);
    setEnvoi(false);
    setChoisi(null);
    if (r.statut === 'deconnecte') {
      onSessionPerdue?.();
      return;
    }
    setResultat({ statut: r.statut, surnom: profil.surnom });
    if (r.statut === 'rattaches') onRattaches?.(profil.id);
  }

  const etat = resultat ? resultat.statut : choisi ? 'confirmation' : 'propose';
  return (
    <section className="anciens-progres" aria-label={TITRE_ANCIENS_PROGRES} data-testid="anciens-progres" data-etat={etat}>
      <h2 className="mes-enfants__titre">{TITRE_ANCIENS_PROGRES}</h2>
      {resultat && (
        <p className="compte-parent__message" role="status" data-testid="message-anciens-progres">
          {resultat.statut === 'rattaches' ? messageRattaches(resultat.surnom) : MESSAGES_RATTACHEMENT[resultat.statut]}
        </p>
      )}
      {!termine && !choisi && (
        <>
          <p className="compte-parent__aide">{AIDE_ANCIENS_PROGRES}</p>
          <div className="profil-enfant__actions" role="group" aria-label="Enfant qui reçoit les anciens progrès">
            {profils.map((p) => (
              <button key={p.id} type="button" className="bouton-profil" aria-label={`Ajouter à ${p.surnom}`} onClick={() => setChoisi(p)}>
                <Avatar id={p.avatarId} petit /> {p.surnom}
              </button>
            ))}
          </div>
        </>
      )}
      {!termine && choisi && (
        <div className="profil-enfant__confirmation" role="alertdialog" aria-label="Confirmation" data-testid="confirmation-rattachement">
          <p className="profil-enfant__question">{confirmationRattachement(choisi.surnom)}</p>
          <div className="profil-formulaire__actions">
            <button type="button" className="bouton-profil" disabled={envoi} onClick={() => rattacher(choisi)}>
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
