import { Navigate, useNavigate, useParams } from 'react-router-dom';
import Dessin from '../components/Dessin.jsx';
import Etoiles from '../components/Etoiles.jsx';
import Exercice from '../components/Exercice.jsx';
import { ObjetPanier, Personnage, Sachet } from '../components/Panier.jsx';
import PresentationJeu from '../components/PresentationJeu.jsx';
import useBrouillon from '../hooks/useBrouillon.js';
import useNiveauOperation from '../hooks/useNiveauOperation.js';
import {
  clePartiePanier,
  deposer,
  etatPanierValide,
  genererSeriePanier,
  jeuPanier,
  proposePanier,
  reponsePanier,
  reprendre,
  resteReserve,
  toucherObjet,
} from '../logique/panier.js';
import { operationActive } from './EspaceOperation.jsx';
import { styleMonde } from '../data/mondes.js';

export const MESSAGE_SACHETS = 'Remplis des sachets pareils !';
export const MESSAGE_PARTAGE = 'Partage pour que chacun en ait autant !';
export const PRESENTATION_SACHETS = 'Touche des objets, puis un sachet pour les y mettre : tous les sachets doivent être pareils !';
export const PRESENTATION_PARTAGE = 'Touche des objets, puis un enfant pour les lui donner : chacun doit en avoir autant !';

// Écran de chaque mode : énoncé, message de Pilou et présentation.
const ECRANS = {
  multiplication: { Enonce: EnonceSachets, message: MESSAGE_SACHETS, presentation: PRESENTATION_SACHETS },
  division: { Enonce: EnoncePartage, message: MESSAGE_PARTAGE, presentation: PRESENTATION_PARTAGE },
};

// « Le panier » (route /operation/:id/panier) : mode sachets dans l'espace Multiplication, mode partage dans
// l'espace Division, seulement si le parent a activé l'opération ; sinon retour à l'accueil.
// Même niveau, même progression (notion de l'opération) et même autocollant que l'espace de l'opération.
export default function Panier() {
  const { id } = useParams();
  const operation = operationActive(id);
  if (!operation || !proposePanier(operation.id)) return <Navigate to="/" replace />;
  return <JeuPanier key={operation.id} operation={operation} />;
}

function JeuPanier({ operation }) {
  const naviguer = useNavigate();
  const [niveau, finSerie] = useNiveauOperation(operation.id);
  const { mode, titre } = jeuPanier(operation.id);
  const ecran = ECRANS[operation.id];

  return (
    <main className="page panier decor-monde" data-monde={operation.id} style={styleMonde(operation)}>
      <button type="button" className="bouton-retour" onClick={() => naviguer(`/operation/${operation.id}`)}>
        <Dessin nom="fleche-retour" /> {operation.libelle}
      </button>
      <h1 className="panier__titre">
        <Dessin nom="panier" /> {titre}
      </h1>
      <Etoiles niveau={niveau} />
      <PresentationJeu jeu={`panier-${mode}`} message={ecran.presentation} />
      <Exercice
        operation={operation}
        niveau={niveau}
        onFinSerie={finSerie}
        generer={genererSeriePanier}
        Enonce={ecran.Enonce}
        messageDebut={ecran.message}
        memoriser={clePartiePanier(operation.id)}
      />
    </main>
  );
}

// État de la manipulation (gardé par <Exercice> : retrouvé après « Réessayer »).
function useManipulation(exercice, brouillon, onBrouillon) {
  const [etat, setEtat] = useBrouillon(brouillon, onBrouillon, (b) => etatPanierValide(b, exercice));
  return {
    etat,
    reste: resteReserve(etat, exercice),
    toucher: (i) => setEtat(toucherObjet(etat, exercice, i)),
    deposer: (r) => setEtat(deposer(etat, r)),
    reprendre: (r) => setEtat(reprendre(etat, r)),
  };
}

// Réserve d'objets identiques : toucher un objet le prend (ou le repose).
function Reserve({ exercice, reste, choisis, onToucher }) {
  return (
    <ul className="partage__tas panier__reserve" aria-label="Réserve" data-testid="reserve">
      {Array.from({ length: reste }, (_, i) => (
        <li key={i}>
          <ObjetPanier exercice={exercice} pris={i < choisis} onToucher={() => onToucher(i)} />
        </li>
      ))}
    </ul>
  );
}

function Reponses({ exercice, contenus, onRepondre }) {
  return (
    <div className="exercice__reponses" role="group" aria-label="Réponses">
      {exercice.propositions.map((p) => (
        <button key={p} type="button" className="bouton-reponse" onClick={() => onRepondre(reponsePanier(exercice, contenus, p))}>
          {p}
        </button>
      ))}
    </div>
  );
}

// Mode sachets : « K [objet] dans chaque sachet » ; l'enfant touche des objets puis un sachet pour les y poser,
// puis choisit le total. Juste si les N sachets contiennent chacun K objets et si le total vaut N × K.
function EnonceSachets({ exercice, onRepondre, brouillon, onBrouillon }) {
  const m = useManipulation(exercice, brouillon, onBrouillon);
  return (
    <div className="panier__enonce" data-testid="enonce-sachets">
      <p className="panier__consigne" data-testid="consigne-sachets">
        <strong data-testid="par-sachet">{exercice.parSachet}</strong>
        <Dessin nom={exercice.objet} className="panier__objet-consigne" />
        <span>dans chaque sachet</span>
      </p>
      <Reserve exercice={exercice} reste={m.reste} choisis={m.etat.choisis} onToucher={m.toucher} />
      <ul className="panier__sachets" aria-label="Sachets">
        {m.etat.contenus.map((nombre, i) => (
          <Sachet
            key={i}
            exercice={exercice}
            numero={i + 1}
            nombre={nombre}
            onDeposer={() => m.deposer(i)}
            onReprendre={() => m.reprendre(i)}
          />
        ))}
      </ul>
      <p className="partage__question">Combien en tout ?</p>
      <Reponses exercice={exercice} contenus={m.etat.contenus} onRepondre={onRepondre} />
    </div>
  );
}

// Mode partage : tous les objets à partager entre les enfants ; l'enfant touche des objets puis un enfant pour
// les lui donner, puis choisit combien chacun reçoit. Juste si tout est donné, à parts égales, et la réponse exacte.
function EnoncePartage({ exercice, onRepondre, brouillon, onBrouillon }) {
  const m = useManipulation(exercice, brouillon, onBrouillon);
  return (
    <div className="panier__enonce" data-testid="enonce-partage">
      <Reserve exercice={exercice} reste={m.reste} choisis={m.etat.choisis} onToucher={m.toucher} />
      <ul className="partage__enfants" aria-label="Enfants">
        {m.etat.contenus.map((nombre, i) => (
          <Personnage
            key={i}
            exercice={exercice}
            numero={i + 1}
            visage={exercice.visages[i]}
            nombre={nombre}
            onDeposer={() => m.deposer(i)}
            onReprendre={() => m.reprendre(i)}
          />
        ))}
      </ul>
      <p className="partage__question">Chacun reçoit ?</p>
      <Reponses exercice={exercice} contenus={m.etat.contenus} onRepondre={onRepondre} />
    </div>
  );
}
