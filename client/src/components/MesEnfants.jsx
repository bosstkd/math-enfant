import { useEffect, useId, useRef, useState } from 'react';
import { IDS_AVATARS, PROFILS_MAX, SURNOM_MAX, normaliserSurnom, surnomValide } from '../../../partage/enfants.js';
import { AVATARS } from '../data/avatars.js';
import { creerProfil, listerProfils, modifierProfil, supprimerProfil } from '../services/enfants.js';
import Avatar from './Avatar.jsx';

// « Mes enfants » (story #256), espace parent seulement (après le contrôle parental et la connexion du compte) :
// jusqu'à PROFILS_MAX profils, chacun un surnom (1 à 20 caractères) et un avatar choisi parmi les illustrations
// embarquées (dessins SVG de l'application, aucun service externe). Aucune autre information sur l'enfant.

// Avatars : data/avatars.js (communs avec l'écran des avatars de l'espace enfant, story #257).
export { AVATARS };

export const MESSAGE_SURNOM = `Le surnom doit compter de 1 à ${SURNOM_MAX} caractères.`;
export const MESSAGE_LIMITE = `${PROFILS_MAX} profils au plus : supprimez-en un pour en ajouter un autre.`;
export const MESSAGE_SERVEUR_ENFANTS = 'Serveur injoignable pour l’instant : réessayez plus tard.';
export const AIDE_SURNOM = `Un surnom de 1 à ${SURNOM_MAX} caractères suffit : ni nom réel, ni âge, ni photo.`;
export const confirmationSuppression = (surnom) => `Supprimer ${surnom} et toute sa progression ?`;

// 409 = limite de PROFILS_MAX atteinte côté serveur (profil créé ailleurs, story #266) ; 400 = surnom ou avatar refusé.
function messageStatut(statut) {
  if (statut === 409) return MESSAGE_LIMITE;
  if (statut === 400) return MESSAGE_SURNOM;
  return MESSAGE_SERVEUR_ENFANTS;
}

/** Formulaire d'ajout ou de modification : surnom + avatar. `onValider({ surnom, avatarId })` renvoie un statut. */
function FormulaireProfil({ titre, initial, onValider, onAnnuler }) {
  const [surnom, setSurnom] = useState(initial?.surnom ?? '');
  const [avatarId, setAvatarId] = useState(initial?.avatarId ?? IDS_AVATARS[0]);
  const [message, setMessage] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const idSurnom = useId();
  const idAide = useId();

  async function valider(evenement) {
    evenement.preventDefault();
    if (!surnomValide(surnom)) {
      setMessage(MESSAGE_SURNOM);
      return;
    }
    setEnvoi(true);
    const statut = await onValider({ surnom: normaliserSurnom(surnom), avatarId });
    setEnvoi(false);
    if (statut !== 'ok') setMessage(messageStatut(statut));
  }

  return (
    <form className="profil-formulaire" aria-label={titre} onSubmit={valider} noValidate data-testid="formulaire-profil">
      <label htmlFor={idSurnom} className="compte-parent__libelle">
        Surnom
      </label>
      <input
        id={idSurnom}
        className="compte-parent__champ"
        type="text"
        autoComplete="off"
        aria-describedby={idAide}
        aria-invalid={message === MESSAGE_SURNOM}
        value={surnom}
        onChange={(e) => setSurnom(e.target.value)}
      />
      <p id={idAide} className="compte-parent__aide">
        {AIDE_SURNOM}
      </p>
      <div className="profil-formulaire__avatars" role="group" aria-label="Avatar">
        {AVATARS.map((a) => (
          <button
            key={a.id}
            type="button"
            className="bouton-avatar"
            aria-label={a.nom}
            aria-pressed={a.id === avatarId}
            onClick={() => setAvatarId(a.id)}
          >
            <Avatar id={a.id} />
          </button>
        ))}
      </div>
      {message && (
        <p className="compte-parent__message" role="status" data-nature="attention" data-testid="message-profil">
          {message}
        </p>
      )}
      <div className="profil-formulaire__actions">
        <button type="submit" className="bouton-action" disabled={envoi}>
          Enregistrer
        </button>
        <button type="button" className="bouton-action bouton-action--secondaire" onClick={onAnnuler}>
          Annuler
        </button>
      </div>
    </form>
  );
}

/** Liste des profils du compte, ajout, modification (surnom, avatar) et suppression avec confirmation. */
export default function MesEnfants({ onSessionPerdue = () => {}, onProfils = () => {} }) {
  const [etat, setEtat] = useState('chargement');
  const [profils, setProfils] = useState([]);
  // null | { mode: 'ajout' } | { mode: 'modifier', id } | { mode: 'supprimer', id }
  const [action, setAction] = useState(null);
  const [message, setMessage] = useState(null);
  const sessionPerdue = useRef(onSessionPerdue);
  sessionPerdue.current = onSessionPerdue;
  const profilsLus = useRef(onProfils);
  profilsLus.current = onProfils;

  // Liste à jour transmise au mode parent (sélecteur de profil du tableau, story #258).
  useEffect(() => {
    if (etat === 'pret') profilsLus.current(profils);
  }, [etat, profils]);

  useEffect(() => {
    let actif = true;
    listerProfils().then(({ statut, profils: lus }) => {
      if (!actif) return;
      if (statut === 401) return sessionPerdue.current();
      if (lus) {
        setProfils(lus);
        setEtat('pret');
      } else setEtat('indisponible');
    });
    return () => {
      actif = false;
    };
  }, []);

  // Statut d'une requête : 'ok', ou le statut HTTP (401 → retour à l'écran du compte).
  function suite(statut) {
    if (statut === 401) onSessionPerdue();
    return statut;
  }

  async function ajouter({ surnom, avatarId }) {
    const { statut, profil } = await creerProfil(surnom, avatarId);
    if (statut === 409) {
      // Limite atteinte sans que l'écran l'ait vu venir (profil ajouté depuis un autre appareil) : liste relue, la
      // limite est alors expliquée sous « Ajouter un enfant » désactivé ; liste illisible → message de limite au formulaire.
      const { profils: lus } = await listerProfils();
      if (!lus) return statut;
      setProfils(lus);
      setAction(null);
      return 'ok';
    }
    if (!profil) return suite(statut);
    setProfils((liste) => [...liste, profil]);
    setAction(null);
    return 'ok';
  }

  async function modifier(id, champs) {
    const { statut, profil } = await modifierProfil(id, champs);
    if (!profil) return suite(statut);
    setProfils((liste) => liste.map((p) => (p.id === id ? profil : p)));
    setAction(null);
    return 'ok';
  }

  async function supprimer(id) {
    const { statut } = await supprimerProfil(id);
    if (statut === 204 || statut === 404) {
      setProfils((liste) => liste.filter((p) => p.id !== id));
      setAction(null);
      setMessage(null);
      return;
    }
    if (suite(statut) !== 401) setMessage(MESSAGE_SERVEUR_ENFANTS);
  }

  const plein = profils.length >= PROFILS_MAX;

  return (
    <section className="mes-enfants" aria-label="Mes enfants" data-testid="mes-enfants" data-etat={etat} data-profils={profils.length}>
      <h2 className="mes-enfants__titre">Mes enfants</h2>
      {etat === 'chargement' && <p className="compte-parent__aide">Chargement des profils…</p>}
      {etat === 'indisponible' && (
        <p className="compte-parent__message" role="status" data-nature="attention">
          {MESSAGE_SERVEUR_ENFANTS}
        </p>
      )}
      {etat === 'pret' && (
        <>
          {profils.length > 0 && (
            <ul className="mes-enfants__liste" aria-label="Profils des enfants">
              {profils.map((p) => (
                <li key={p.id} className="profil-enfant" data-testid="profil-enfant" data-avatar={p.avatarId}>
                  {action?.mode === 'modifier' && action.id === p.id ? (
                    <FormulaireProfil
                      titre="Modifier le profil"
                      initial={p}
                      onValider={(champs) => modifier(p.id, champs)}
                      onAnnuler={() => setAction(null)}
                    />
                  ) : (
                    <>
                      <div className="profil-enfant__identite">
                        <Avatar id={p.avatarId} />
                        <span className="profil-enfant__surnom" data-testid="surnom-enfant">
                          {p.surnom}
                        </span>
                      </div>
                      {action?.mode === 'supprimer' && action.id === p.id ? (
                        <div className="profil-enfant__confirmation" role="alertdialog" aria-label="Confirmation" data-testid="confirmation-suppression">
                          <p className="profil-enfant__question">{confirmationSuppression(p.surnom)}</p>
                          {message && (
                            <p className="compte-parent__message" role="status" data-nature="attention">
                              {message}
                            </p>
                          )}
                          <div className="profil-formulaire__actions">
                            <button type="button" className="bouton-profil bouton-profil--danger" onClick={() => supprimer(p.id)}>
                              Oui, supprimer
                            </button>
                            <button type="button" className="bouton-profil" onClick={() => setAction(null)}>
                              Annuler
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="profil-enfant__actions">
                          <button
                            type="button"
                            className="bouton-profil"
                            aria-label={`Modifier ${p.surnom}`}
                            onClick={() => setAction({ mode: 'modifier', id: p.id })}
                          >
                            Modifier
                          </button>
                          <button
                            type="button"
                            className="bouton-profil"
                            aria-label={`Supprimer ${p.surnom}`}
                            onClick={() => {
                              setMessage(null);
                              setAction({ mode: 'supprimer', id: p.id });
                            }}
                          >
                            Supprimer
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          {action?.mode === 'ajout' ? (
            <FormulaireProfil titre="Nouveau profil" onValider={ajouter} onAnnuler={() => setAction(null)} />
          ) : (
            <button
              type="button"
              className="bouton-ajouter-enfant"
              disabled={plein}
              onClick={() => setAction({ mode: 'ajout' })}
            >
              Ajouter un enfant
            </button>
          )}
          {plein && (
            <p className="compte-parent__aide" data-testid="limite-profils">
              {MESSAGE_LIMITE}
            </p>
          )}
        </>
      )}
    </section>
  );
}
