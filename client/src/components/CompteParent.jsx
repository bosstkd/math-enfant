import { useId, useState } from 'react';
import { MOT_DE_PASSE_MIN, emailValide, verdictMotDePasse } from '../../../partage/compte.js';
import { changerMotDePasse, creerCompte, demanderReinitialisation, seConnecter, seDeconnecter } from '../services/compte.js';
import { APRES_DECONNEXION } from '../logique/joueurs.js';

// Compte parent (story #255), espace parent seulement : création du compte, connexion, déconnexion, mot de passe
// oublié (story #282 : lien à usage unique reçu par e-mail, puis nouveau mot de passe).
// Aucun service tiers ni lien externe ; le mot de passe n'est gardé qu'en mémoire, le temps du formulaire.

// Messages identiques à ceux de l'API : un e-mail inconnu et un mauvais mot de passe donnent le même.
export const MESSAGE_IDENTIFIANTS = 'E-mail ou mot de passe incorrect';
// Création : neutre, que l'adresse ait déjà un compte ou non.
export const MESSAGE_COMPTE_CREE =
  'Si cette adresse n’avait pas encore de compte, il vient d’être créé : connectez-vous avec cet e-mail et ce mot de passe.';
export const MESSAGE_TROP_DE_TENTATIVES = 'Trop de tentatives : réessayez dans quelques minutes.';
export const MESSAGE_SERVEUR = 'Serveur injoignable pour l’instant : réessayez plus tard.';
export const MESSAGE_EMAIL = 'Adresse e-mail invalide.';
export const MESSAGE_MOT_DE_PASSE_COURT = `Le mot de passe doit compter au moins ${MOT_DE_PASSE_MIN} caractères.`;
export const MESSAGE_MOT_DE_PASSE_LONG = 'Mot de passe trop long (72 octets au plus).';
// Session du compte expirée alors que l'appareil le connaissait (story #259) : les jeux restent sur l'appareil.
export const TITRE_RECONNEXION = 'Reconnexion nécessaire';
export const MESSAGE_RECONNEXION =
  'Les jeux de vos enfants sont gardés sur cet appareil : ils seront envoyés après votre connexion.';
// Mot de passe oublié (story #282) : messages identiques à ceux de l'API.
export const MESSAGE_LIEN_ENVOYE =
  'Si un compte existe pour cette adresse, un e-mail vient de lui être envoyé avec un lien valable 30 minutes.';
export const MESSAGE_LIEN_INVALIDE = 'Lien invalide ou expiré : demandez un nouveau lien.';
export const MESSAGE_MOT_DE_PASSE_CHANGE = 'Mot de passe changé : connectez-vous avec le nouveau mot de passe.';
// Déconnexion volontaire (stories #320 et #328) : message de la décision appliquée `APRES_DECONNEXION`
// (logique/joueurs.js) ; un message par variante, pour que changer la décision change aussi ce qui est annoncé.
export const MESSAGES_DECONNEXION = Object.freeze({
  jeuxSansProfil:
    'Vous êtes déconnecté. Sur cet appareil, les jeux restent ouverts sans profil : leurs progrès y sont gardés, sans être envoyés. À votre prochaine connexion, vous pourrez les ajouter aux progrès d’un enfant ; les jeux déjà faits par vos enfants partiront aussi.',
  modeParent:
    'Vous êtes déconnecté. Sur cet appareil, les jeux demanderont votre connexion. Les jeux déjà faits par vos enfants partiront à votre prochaine connexion.',
});
export const MESSAGE_DECONNEXION = MESSAGES_DECONNEXION[APRES_DECONNEXION];
export const MESSAGE_HORS_CONNEXION_COMPTE =
  'Serveur injoignable : compte non vérifié. Les progrès affichés sont ceux de cet appareil.';

function messageStatut(statut, mode) {
  if (statut === 429) return MESSAGE_TROP_DE_TENTATIVES;
  if (statut === 401 || (statut === 400 && mode === 'connexion')) return MESSAGE_IDENTIFIANTS;
  if (statut === 400) return MESSAGE_EMAIL;
  return MESSAGE_SERVEUR;
}

function erreurMotDePasse(motDePasse) {
  const verdict = verdictMotDePasse(motDePasse);
  if (verdict === 'court') return MESSAGE_MOT_DE_PASSE_COURT;
  if (verdict === 'long') return MESSAGE_MOT_DE_PASSE_LONG;
  return null;
}

function erreurSaisie(email, motDePasse, mode) {
  if (mode === 'oubli') return emailValide(email) ? null : MESSAGE_EMAIL;
  if (!emailValide(email)) return mode === 'creation' ? MESSAGE_EMAIL : MESSAGE_IDENTIFIANTS;
  if (mode === 'connexion') return motDePasse ? null : MESSAGE_IDENTIFIANTS;
  return erreurMotDePasse(motDePasse);
}

const FORMULAIRES = { connexion: 'Connexion', creation: 'Création du compte', oubli: 'Mot de passe oublié' };
const VALIDER = { connexion: 'Se connecter', creation: 'Créer le compte', oubli: 'Recevoir un lien' };

/**
 * Connexion, création du compte ou mot de passe oublié ; `onConnecte(email)` une fois la session ouverte.
 * `messageInitial` : message affiché à l'ouverture (mot de passe changé).
 */
export function EcranCompte({ onConnecte, messageInitial = null }) {
  const [mode, setMode] = useState('connexion');
  const [email, setEmail] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [message, setMessage] = useState(messageInitial);
  const [envoi, setEnvoi] = useState(false);
  const idEmail = useId();
  const idMotDePasse = useId();

  function changerMode(nouveau) {
    setMode(nouveau);
    setMessage(null);
  }

  async function valider(evenement) {
    evenement.preventDefault();
    const erreur = erreurSaisie(email, motDePasse, mode);
    if (erreur) {
      setMessage({ texte: erreur, nature: 'attention' });
      return;
    }
    setEnvoi(true);
    try {
      if (mode === 'oubli') {
        const { statut } = await demanderReinitialisation(email);
        setMessage(
          statut === 200
            ? { texte: MESSAGE_LIEN_ENVOYE, nature: 'information' }
            : { texte: messageStatut(statut, mode), nature: 'attention' },
        );
        return;
      }
      if (mode === 'creation') {
        const { statut } = await creerCompte(email, motDePasse);
        if (statut === 200) {
          // réponse neutre ; formulaire de connexion prérempli (rien n'indique si l'adresse existait déjà)
          setMode('connexion');
          setMessage({ texte: MESSAGE_COMPTE_CREE, nature: 'information' });
        } else {
          setMessage({ texte: messageStatut(statut, mode), nature: 'attention' });
        }
        return;
      }
      const { statut, email: connecte } = await seConnecter(email, motDePasse);
      if (statut === 200) {
        setMotDePasse('');
        onConnecte(connecte);
        return;
      }
      setMessage({ texte: messageStatut(statut, mode), nature: 'attention' });
    } finally {
      setEnvoi(false);
    }
  }

  const creation = mode === 'creation';
  const oubli = mode === 'oubli';
  return (
    <section className="compte-parent" aria-label="Compte parent" data-testid="compte-parent" data-mode={mode}>
      <div className="compte-parent__modes" role="group" aria-label="Choix">
        <button
          type="button"
          className="bouton-compte-mode"
          aria-pressed={mode === 'connexion'}
          onClick={() => changerMode('connexion')}
        >
          Se connecter
        </button>
        <button
          type="button"
          className="bouton-compte-mode"
          aria-pressed={creation}
          onClick={() => changerMode('creation')}
        >
          Créer un compte
        </button>
        <button type="button" className="bouton-compte-mode" aria-pressed={oubli} onClick={() => changerMode('oubli')}>
          Mot de passe oublié
        </button>
      </div>
      <form className="compte-parent__formulaire" onSubmit={valider} aria-label={FORMULAIRES[mode]} noValidate>
        <label htmlFor={idEmail} className="compte-parent__libelle">
          E-mail
        </label>
        <input
          id={idEmail}
          className="compte-parent__champ"
          type="email"
          inputMode="email"
          autoComplete="email"
          maxLength={254}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        {oubli ? (
          <p className="compte-parent__aide">Un lien pour choisir un nouveau mot de passe sera envoyé à cette adresse.</p>
        ) : (
          <>
            <label htmlFor={idMotDePasse} className="compte-parent__libelle">
              Mot de passe
            </label>
            <input
              id={idMotDePasse}
              className="compte-parent__champ"
              type="password"
              autoComplete={creation ? 'new-password' : 'current-password'}
              minLength={creation ? MOT_DE_PASSE_MIN : undefined}
              value={motDePasse}
              onChange={(e) => setMotDePasse(e.target.value)}
            />
          </>
        )}
        {creation && <p className="compte-parent__aide">Au moins {MOT_DE_PASSE_MIN} caractères.</p>}
        {message && (
          <p className="compte-parent__message" role="status" data-nature={message.nature} data-testid="message-compte">
            {message.texte}
          </p>
        )}
        <button type="submit" className="bouton-action" disabled={envoi}>
          {VALIDER[mode]}
        </button>
      </form>
    </section>
  );
}

/**
 * Lien « mot de passe oublié » ouvert (story #282) : choix du nouveau mot de passe avec le jeton du lien.
 * `onTermine(message)` : mot de passe changé (message de réussite) ou abandon (null) → écran de connexion.
 */
export function EcranNouveauMotDePasse({ jeton, onTermine }) {
  const [motDePasse, setMotDePasse] = useState('');
  const [message, setMessage] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const idMotDePasse = useId();

  async function valider(evenement) {
    evenement.preventDefault();
    const erreur = erreurMotDePasse(motDePasse);
    if (erreur) {
      setMessage({ texte: erreur, nature: 'attention' });
      return;
    }
    setEnvoi(true);
    try {
      const { statut } = await changerMotDePasse(jeton, motDePasse);
      if (statut === 200) {
        setMotDePasse('');
        onTermine({ texte: MESSAGE_MOT_DE_PASSE_CHANGE, nature: 'information' });
        return;
      }
      setMessage({
        texte: statut === 400 ? MESSAGE_LIEN_INVALIDE : messageStatut(statut, 'creation'),
        nature: 'attention',
      });
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <section className="compte-parent" aria-label="Compte parent" data-testid="nouveau-mot-de-passe">
      <form className="compte-parent__formulaire" onSubmit={valider} aria-label="Nouveau mot de passe" noValidate>
        <label htmlFor={idMotDePasse} className="compte-parent__libelle">
          Nouveau mot de passe
        </label>
        <input
          id={idMotDePasse}
          className="compte-parent__champ"
          type="password"
          autoComplete="new-password"
          minLength={MOT_DE_PASSE_MIN}
          value={motDePasse}
          onChange={(e) => setMotDePasse(e.target.value)}
        />
        <p className="compte-parent__aide">Au moins {MOT_DE_PASSE_MIN} caractères.</p>
        {message && (
          <p className="compte-parent__message" role="status" data-nature={message.nature} data-testid="message-compte">
            {message.texte}
          </p>
        )}
        <button type="submit" className="bouton-action" disabled={envoi}>
          Changer le mot de passe
        </button>
        <button type="button" className="bouton-compte-mode" onClick={() => onTermine(null)}>
          Annuler
        </button>
      </form>
    </section>
  );
}

/** Compte connecté : adresse et bouton « Se déconnecter » (session invalidée côté serveur). */
export function BarreCompte({ email, onDeconnecte }) {
  const [envoi, setEnvoi] = useState(false);
  const [echec, setEchec] = useState(false);

  // Déconnecté seulement quand le serveur a invalidé la session (204), ou qu'elle n'existait déjà plus (401).
  async function deconnecter() {
    setEnvoi(true);
    const { statut } = await seDeconnecter();
    setEnvoi(false);
    if (statut === 204 || statut === 401) onDeconnecte();
    else setEchec(true);
  }

  return (
    <div className="barre-compte" data-testid="barre-compte">
      <p className="barre-compte__email">
        Compte : <span data-testid="email-compte">{email}</span>
      </p>
      <button type="button" className="bouton-deconnexion" onClick={deconnecter} disabled={envoi}>
        Se déconnecter
      </button>
      {echec && (
        <p className="compte-parent__message" role="status" data-nature="attention">
          {MESSAGE_SERVEUR}
        </p>
      )}
    </div>
  );
}
