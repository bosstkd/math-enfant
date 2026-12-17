import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BarreCompte, EcranCompte, MESSAGE_HORS_CONNEXION_COMPTE } from '../components/CompteParent.jsx';
import ControleParental from '../components/ControleParental.jsx';
import MesEnfants from '../components/MesEnfants.jsx';
import InstallerApplication from '../components/InstallerApplication.jsx';
import MiseAJourApplication from '../components/MiseAJourApplication.jsx';
import ReglageSons from '../components/ReglageSons.jsx';
import TableauParent from '../components/TableauParent.jsx';
import { basculerOperation } from '../logique/reglages.js';
import { lireSession } from '../services/compte.js';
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
// puis progrès, choix des opérations, réglage « Sons » et
// installation de l'application (seul endroit où elle est proposée, story #245) et mise à jour vers une nouvelle
// version déjà téléchargée (story #247, seul endroit où elle est proposée).
// Le déverrouillage n'est gardé qu'en mémoire : la question est reposée à chaque visite.
export default function ModeParent() {
  const naviguer = useNavigate();
  const [deverrouille, setDeverrouille] = useState(false);

  return (
    <main className="page mode-parent" data-sans-son="">
      <button type="button" className="bouton-retour" onClick={() => naviguer('/')}>
        <Dessin nom="maison" /> Accueil
      </button>
      <h1 className="titre-app">Espace parent</h1>
      {deverrouille ? <EspaceCompte /> : <ControleParental onDeverrouiller={() => setDeverrouille(true)} />}
    </main>
  );
}

// Compte parent exigé en plus du contrôle parental : sans session, écran de connexion / création. Serveur injoignable
// (hors connexion, application installée) : consultation des données de cet appareil, signalée ; l'API, elle,
// reste fermée sans session (rien n'est lu ni envoyé tant que le compte n'est pas connecté).
function EspaceCompte() {
  const [session, setSession] = useState({ etat: 'verification' });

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
  if (session.etat === 'deconnecte') return <EcranCompte onConnecte={(email) => setSession({ etat: 'connecte', email })} />;
  return (
    <>
      {session.etat === 'connecte' ? (
        <>
          <BarreCompte email={session.email} onDeconnecte={() => setSession({ etat: 'deconnecte' })} />
          <MesEnfants onSessionPerdue={() => setSession({ etat: 'deconnecte' })} />
        </>
      ) : (
        <p className="compte-parent__hors-connexion" data-testid="compte-hors-connexion">
          {MESSAGE_HORS_CONNEXION_COMPTE}
        </p>
      )}
      <Consultation />
    </>
  );
}

function Consultation() {
  const [progression, setProgression] = useState(progressionLocale);
  const [actives, setActives] = useState(operationsActivesLocales);
  const [sons, setSons] = useState(sonsAutorisesLocaux);

  useEffect(() => {
    let actif = true;
    synchroniserProgression().then((p) => actif && setProgression(p));
    synchroniserReglages().then((a) => {
      if (!actif) return;
      setActives(a);
      setSons(sonsAutorisesLocaux());
    });
    return () => {
      actif = false;
    };
  }, []);

  function basculer(id) {
    const nouvelles = basculerOperation(actives, id);
    setActives(nouvelles);
    enregistrerOperationsActives(nouvelles);
  }

  function changerSons(valeur) {
    setSons(valeur);
    enregistrerSons(valeur);
  }

  return (
    <section className="consultation-parent" aria-label="Progrès et réglages">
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
