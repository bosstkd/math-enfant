import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { SceneBalance } from '../components/Balance.jsx';
import Dessin from '../components/Dessin.jsx';
import Etoiles from '../components/Etoiles.jsx';
import Exercice from '../components/Exercice.jsx';
import PresentationJeu from '../components/PresentationJeu.jsx';
import useBrouillon from '../hooks/useBrouillon.js';
import useNiveauOperation from '../hooks/useNiveauOperation.js';
import {
  ajouterObjet,
  calculATrou,
  clePartieBalance,
  genererSerieBalance,
  jeuBalance,
  peutAjouter,
  peutRetirer,
  proposeBalance,
  quantiteValide,
  reponseBalance,
  retirerObjet,
} from '../logique/balance.js';
import { operationActive } from './EspaceOperation.jsx';
import { styleMonde } from '../data/mondes.js';

export const MESSAGE_BALANCE = 'Mets la balance en équilibre !';
export const PRESENTATION_BALANCE = 'Ajoute ou retire des objets avec les gros boutons, jusqu’à ce que la balance soit bien droite, puis touche « Vérifier » !';
export const CONSIGNES_BALANCE = {
  ajouter: 'Ajoute des pommes à droite !',
  retirer: 'Retire des biscuits à droite !',
};
export const LIBELLE_CONTROLES = 'Plateau de droite';

// « La balance » (route /operation/:id/balance) : dans les espaces Addition (on ajoute) et Soustraction (on retire),
// seulement si le parent a activé l'opération ; sinon retour à l'accueil.
// Même niveau, même progression (notion de l'opération) et même autocollant que l'espace de l'opération.
export default function Balance() {
  const { id } = useParams();
  const operation = operationActive(id);
  if (!operation || !proposeBalance(operation.id)) return <Navigate to="/" replace />;
  return <JeuBalance key={operation.id} operation={operation} />;
}

function JeuBalance({ operation }) {
  const naviguer = useNavigate();
  const [niveau, finSerie] = useNiveauOperation(operation.id);
  const { titre, cle } = jeuBalance(operation.id);

  return (
    <main className="page balance-jeu decor-monde" data-monde={operation.id} style={styleMonde(operation)}>
      <button type="button" className="bouton-retour" onClick={() => naviguer(`/operation/${operation.id}`)}>
        <Dessin nom="fleche-retour" /> {operation.libelle}
      </button>
      <h1 className="balance-jeu__titre">
        <Dessin nom="balance" /> {titre}
      </h1>
      <Etoiles niveau={niveau} />
      <PresentationJeu jeu={cle} message={PRESENTATION_BALANCE} />
      <Exercice
        operation={operation}
        niveau={niveau}
        onFinSerie={finSerie}
        generer={genererSerieBalance}
        Enonce={EnonceBalance}
        messageDebut={MESSAGE_BALANCE}
        memoriser={clePartieBalance(operation.id)}
      />
    </main>
  );
}

// Énoncé : consigne, calcul à trou, balance, boutons « − » / « + » (un objet à la fois) et « Vérifier ».
// La quantité posée est le brouillon : retrouvée après « Réessayer ».
function EnonceBalance({ exercice, onRepondre, brouillon, onBrouillon }) {
  const [quantite, setQuantite] = useBrouillon(brouillon, onBrouillon, (v) => quantiteValide(v, exercice));
  const ajoutes = exercice.action === 'ajouter' ? quantite - exercice.depart : 0;
  return (
    <div className="balance-jeu__enonce" data-testid="enonce-balance">
      <p className="balance-jeu__consigne" data-testid="consigne-balance">
        <Dessin nom={exercice.objet} className="balance-jeu__icone" />
        {CONSIGNES_BALANCE[exercice.action]}
      </p>
      <p className="balance-jeu__calcul" data-testid="calcul-balance">
        {calculATrou(exercice)}
      </p>
      <SceneBalance
        gauche={exercice.fixe}
        droite={quantite}
        ajoutes={ajoutes}
        objet={exercice.objet}
        libelle={`Balance : ${exercice.fixe} à gauche, ${quantite} à droite`}
      />
      <div className="balance-jeu__controles" role="group" aria-label={LIBELLE_CONTROLES}>
        <button
          type="button"
          className="bouton-compteur bouton-balance"
          aria-label="Retirer un objet"
          disabled={!peutRetirer(exercice, quantite)}
          onClick={() => setQuantite(retirerObjet(exercice, quantite))}
        >
          −
        </button>
        <output className="balance-jeu__nombre" data-testid="nombre-droite">
          {quantite}
        </output>
        <button
          type="button"
          className="bouton-compteur bouton-balance"
          aria-label="Ajouter un objet"
          disabled={!peutAjouter(exercice, quantite)}
          onClick={() => setQuantite(ajouterObjet(exercice, quantite))}
        >
          +
        </button>
      </div>
      <button type="button" className="bouton-valider" onClick={() => onRepondre(reponseBalance(exercice, quantite))}>
        Vérifier
      </button>
    </div>
  );
}
