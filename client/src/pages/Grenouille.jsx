import { Navigate, useNavigate, useParams } from 'react-router-dom';
import Dessin from '../components/Dessin.jsx';
import Etoiles from '../components/Etoiles.jsx';
import Exercice from '../components/Exercice.jsx';
import { LigneNumerique } from '../components/LigneNumerique.jsx';
import PresentationJeu from '../components/PresentationJeu.jsx';
import useNiveauOperation from '../hooks/useNiveauOperation.js';
import {
  clePartieGrenouille,
  consigneGrenouille,
  genererSerieGrenouille,
  jeuGrenouille,
  proposeGrenouille,
  reponseGrenouille,
} from '../logique/grenouille.js';
import { operationActive } from './EspaceOperation.jsx';
import { styleMonde } from '../data/mondes.js';

export const MESSAGE_GRENOUILLE = 'Touche le nombre où elle arrive !';
export const PRESENTATION_GRENOUILLE = 'La grenouille saute sur la ligne des nombres : touche le nombre où elle arrive, puis regarde-la sauter !';
export const LIBELLE_LIGNE = 'Ligne des nombres';

// « La grenouille qui saute » (route /operation/:id/grenouille) : dans les espaces Addition (sauts en avant) et
// Soustraction (sauts en arrière), seulement si le parent a activé l'opération ; sinon retour à l'accueil.
// Même niveau, même progression (notion de l'opération) et même autocollant que l'espace de l'opération.
export default function Grenouille() {
  const { id } = useParams();
  const operation = operationActive(id);
  if (!operation || !proposeGrenouille(operation.id)) return <Navigate to="/" replace />;
  return <JeuGrenouille key={operation.id} operation={operation} />;
}

function JeuGrenouille({ operation }) {
  const naviguer = useNavigate();
  const [niveau, finSerie] = useNiveauOperation(operation.id);
  const { titre, cle } = jeuGrenouille(operation.id);

  return (
    <main className="page grenouille-jeu decor-monde" data-monde={operation.id} style={styleMonde(operation)}>
      <button type="button" className="bouton-retour" onClick={() => naviguer(`/operation/${operation.id}`)}>
        <Dessin nom="fleche-retour" /> {operation.libelle}
      </button>
      <h1 className="grenouille-jeu__titre">
        <Dessin nom="grenouille" /> {titre}
      </h1>
      <Etoiles niveau={niveau} />
      <PresentationJeu jeu={cle} message={PRESENTATION_GRENOUILLE} />
      <Exercice
        operation={operation}
        niveau={niveau}
        onFinSerie={finSerie}
        generer={genererSerieGrenouille}
        Enonce={EnonceGrenouille}
        messageDebut={MESSAGE_GRENOUILLE}
        memoriser={clePartieGrenouille(operation.id)}
      />
    </main>
  );
}

// Énoncé court et illustré, puis la ligne : toucher une graduation = répondre.
function EnonceGrenouille({ exercice, onRepondre }) {
  const consigne = consigneGrenouille(exercice);
  return (
    <div className="grenouille-jeu__enonce" data-testid="enonce-grenouille">
      <p className="grenouille-jeu__consigne" data-testid="consigne-grenouille" data-sens={exercice.sens}>
        <Dessin nom="grenouille" className="grenouille-jeu__icone" />
        <span>
          <span className="grenouille-jeu__phrase">{consigne.depart}</span>{' '}
          <span className="grenouille-jeu__phrase">{consigne.sauts}</span>
        </span>
      </p>
      <LigneNumerique
        fenetre={exercice.fenetre}
        position={exercice.depart}
        libelle={LIBELLE_LIGNE}
        onToucher={(graduation) => onRepondre(reponseGrenouille(exercice, graduation))}
      />
    </div>
  );
}
