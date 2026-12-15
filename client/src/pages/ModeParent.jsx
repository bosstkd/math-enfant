import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ControleParental from '../components/ControleParental.jsx';
import InstallerApplication from '../components/InstallerApplication.jsx';
import MiseAJourApplication from '../components/MiseAJourApplication.jsx';
import ReglageSons from '../components/ReglageSons.jsx';
import TableauParent from '../components/TableauParent.jsx';
import { basculerOperation } from '../logique/reglages.js';
import { progressionLocale, synchroniserProgression } from '../services/progression.js';
import {
  enregistrerOperationsActives,
  enregistrerSons,
  operationsActivesLocales,
  sonsAutorisesLocaux,
  synchroniserReglages,
} from '../services/reglages.js';
import Dessin from '../components/Dessin.jsx';

// Mode parent (route /parent) : contrôle parental, puis progrès, choix des opérations, réglage « Sons » et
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
      {deverrouille ? <Consultation /> : <ControleParental onDeverrouiller={() => setDeverrouille(true)} />}
    </main>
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
