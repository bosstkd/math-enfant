import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  BarreCompte,
  EcranCompte,
  EcranNouveauMotDePasse,
  MESSAGE_DECONNEXION,
  MESSAGE_HORS_CONNEXION_COMPTE,
  MESSAGE_RECONNEXION,
  TITRE_RECONNEXION,
} from '../components/CompteParent.jsx';
import AnciensProgres from '../components/AnciensProgres.jsx';
import JeuxSansProfil from '../components/JeuxSansProfil.jsx';
import ControleParental from '../components/ControleParental.jsx';
import MesEnfants from '../components/MesEnfants.jsx';
import InstallerApplication from '../components/InstallerApplication.jsx';
import MiseAJourApplication from '../components/MiseAJourApplication.jsx';
import ReglageSons from '../components/ReglageSons.jsx';
import SelecteurProfil from '../components/SelecteurProfil.jsx';
import TableauParent from '../components/TableauParent.jsx';
import { profilSuivi } from '../logique/joueurs.js';
import { basculerOperation } from '../logique/reglages.js';
import { lireSession } from '../services/compte.js';
import { reconnexionNecessaire } from '../services/compteAppareil.js';
import { joueurActif, joueursMemorises, memoriserJoueurs } from '../services/joueurs.js';
import { progressionLocale, synchroniserProgression } from '../services/progression.js';
import {
  enregistrerOperationsActives,
  enregistrerSons,
  operationsActivesLocales,
  sonsAutorisesLocaux,
  synchroniserReglages,
} from '../services/reglages.js';
import Dessin from '../components/Dessin.jsx';

// Mode parent (route /parent) : contrôle parental, puis compte parent (connexion ou création, story #255 ; session
// gardée par un cookie httpOnly), puis « Mes enfants » (profils du compte, story #256 ; compte connecté seulement),
// puis jeux faits sans profil sur l'appareil à ajouter à un enfant (story #328),
// puis progrès, choix des opérations et réglage « Sons » du profil d'enfant choisi (sélecteur d'avatars, story #258),
// puis
// installation de l'application (seul endroit où elle est proposée, story #245) et mise à jour vers une nouvelle
// version déjà téléchargée (story #247, seul endroit où elle est proposée).
// Le déverrouillage n'est gardé qu'en mémoire : la question est reposée à chaque visite.
// Lien « mot de passe oublié » reçu par e-mail (story #282) : /parent?reinitialisation=<jeton> → après la question de
// contrôle, choix du nouveau mot de passe ; le jeton est retiré de l'adresse dès qu'il a servi (ou abandonné).
export default function ModeParent() {
  const naviguer = useNavigate();
  const [deverrouille, setDeverrouille] = useState(false);
  const [parametres, setParametres] = useSearchParams();
  const jeton = parametres.get('reinitialisation');
  const [messageCompte, setMessageCompte] = useState(null);

  function reinitialisationTerminee(message) {
    setMessageCompte(message);
    setParametres({}, { replace: true });
  }

  let contenu = <ControleParental onDeverrouiller={() => setDeverrouille(true)} />;
  if (deverrouille && jeton) contenu = <EcranNouveauMotDePasse jeton={jeton} onTermine={reinitialisationTerminee} />;
  else if (deverrouille) contenu = <EspaceCompte messageCompte={messageCompte} />;

  return (
    <main className="page mode-parent" data-sans-son="">
      <button type="button" className="bouton-retour" onClick={() => naviguer('/')}>
        <Dessin nom="maison" /> Accueil
      </button>
      <h1 className="titre-app">Espace parent</h1>
      {contenu}
    </main>
  );
}

// Compte parent exigé en plus du contrôle parental : sans session, écran de connexion / création. Serveur injoignable
// (hors connexion, application installée) : consultation des données de cet appareil, signalée ; l'API, elle,
// reste fermée sans session (rien n'est lu ni envoyé tant que le compte n'est pas connecté).
function EspaceCompte({ messageCompte = null }) {
  const [session, setSession] = useState({ etat: 'verification' });
  // Profils du compte : ceux connus sur l'appareil, puis la liste lue par « Mes enfants » (gardée pour l'appareil).
  const [profils, setProfils] = useState(() => joueursMemorises() ?? []);
  // Anciens progrès rattachés (story #298) ou jeux de l'appareil ajoutés (story #328) : la consultation est remontée
  // pour relire les progrès.
  const [lecture, setLecture] = useState(0);

  function profilsLus(liste) {
    setProfils(liste);
    memoriserJoueurs(liste);
  }

  useEffect(() => {
    let actif = true;
    lireSession().then((s) => actif && setSession(s));
    return () => {
      actif = false;
    };
  }, []);

  if (session.etat === 'verification') {
    return (
      <p className="compte-parent__verification" data-testid="verification-compte">
        Vérification du compte…
      </p>
    );
  }
  if (session.etat === 'deconnecte') {
    return (
      <>
        {session.reconnexion && (
          <div className="compte-parent__reconnexion" role="status" data-testid="reconnexion-necessaire">
            <p>
              <strong>{TITRE_RECONNEXION}</strong>
            </p>
            <p>{MESSAGE_RECONNEXION}</p>
          </div>
        )}
        <EcranCompte
          messageInitial={session.apresDeconnexion ? { texte: MESSAGE_DECONNEXION, nature: 'information' } : messageCompte}
          onConnecte={(email) => setSession({ etat: 'connecte', email })}
        />
      </>
    );
  }
  return (
    <>
      {session.etat === 'connecte' ? (
        <>
          <BarreCompte email={session.email} onDeconnecte={() => setSession({ etat: 'deconnecte', apresDeconnexion: true })} />
          <MesEnfants
            onSessionPerdue={() => setSession({ etat: 'deconnecte', reconnexion: reconnexionNecessaire() })}
            onProfils={profilsLus}
          />
          <AnciensProgres
            profils={profils}
            onRattaches={() => setLecture((n) => n + 1)}
            onSessionPerdue={() => setSession({ etat: 'deconnecte', reconnexion: reconnexionNecessaire() })}
          />
          <JeuxSansProfil profils={profils} onAjoutes={() => setLecture((n) => n + 1)} />
        </>
      ) : (
        <p className="compte-parent__hors-connexion" data-testid="compte-hors-connexion">
          {MESSAGE_HORS_CONNEXION_COMPTE}
        </p>
      )}
      <Consultation key={lecture} profils={profils} />
    </>
  );
}

// Progrès et réglages du profil d'enfant choisi (story #258). Aucun profil sur le compte : données de cet appareil.
export const AIDE_SELECTEUR = 'Touchez l’avatar d’un enfant pour voir ses progrès et régler ses jeux.';

function Consultation({ profils = [] }) {
  const [choisi, setChoisi] = useState(null);
  const profil = profilSuivi(profils, choisi, joueurActif()?.id);
  const [progression, setProgression] = useState(() => progressionLocale(profil));
  const [actives, setActives] = useState(() => operationsActivesLocales(profil));
  const [sons, setSons] = useState(() => sonsAutorisesLocaux(profil));

  useEffect(() => {
    let actif = true;
    setProgression(progressionLocale(profil));
    setActives(operationsActivesLocales(profil));
    setSons(sonsAutorisesLocaux(profil));
    synchroniserProgression(profil).then((p) => actif && setProgression(p));
    synchroniserReglages(profil).then((a) => {
      if (!actif) return;
      setActives(a);
      setSons(sonsAutorisesLocaux(profil));
    });
    return () => {
      actif = false;
    };
  }, [profil]);

  function basculer(id) {
    const nouvelles = basculerOperation(actives, id);
    setActives(nouvelles);
    enregistrerOperationsActives(nouvelles, profil);
  }

  function changerSons(valeur) {
    setSons(valeur);
    enregistrerSons(valeur, profil);
  }

  return (
    <section className="consultation-parent" aria-label="Progrès et réglages" data-profil={profil ?? ''}>
      {profils.length > 0 && (
        <>
          <p className="consultation-parent__profil">{AIDE_SELECTEUR}</p>
          <SelecteurProfil profils={profils} choisi={profil} onChoisir={setChoisi} />
        </>
      )}
      <p className="consultation-parent__aide">
        Décochez une opération pour ne plus la proposer à votre enfant (au moins une reste proposée).
      </p>
      <TableauParent
        niveaux={progression.niveaux}
        totaux={progression.totaux}
        actives={actives}
        onBasculer={basculer}
      />
      <ReglageSons sons={sons} onChanger={changerSons} />
      <MiseAJourApplication />
      <InstallerApplication />
    </section>
  );
}
