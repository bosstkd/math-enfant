import { Navigate, useNavigate, useParams } from 'react-router-dom';
import Exercice from '../components/Exercice.jsx';
import IconeOperation from '../components/IconeOperation.jsx';
import { trouverOperation } from '../data/operations.js';
import Etoiles from '../components/Etoiles.jsx';
import useNiveauOperation from '../hooks/useNiveauOperation.js';
import { proposeBoutique } from '../logique/boutique.js';
import { jeuMarche, proposeMarche } from '../logique/marche.js';
import { jeuPanier, proposePanier } from '../logique/panier.js';
import { jeuGrenouille, proposeGrenouille } from '../logique/grenouille.js';
import { jeuBalance, proposeBalance } from '../logique/balance.js';
import { operationsActivesLocales } from '../services/reglages.js';
import Dessin from '../components/Dessin.jsx';
import { styleMonde } from '../data/mondes.js';

// Opération connue et activée par le parent, sinon null (la page redirige alors vers l'accueil).
export function operationActive(id) {
  const operation = trouverOperation(id);
  return operation && operationsActivesLocales().includes(operation.id) ? operation : null;
}

// Espace d'une opération : série d'exercices au niveau atteint par l'enfant (1 à 3).
// Série quittée avant la fin : reprise au même calcul au retour (`memoriser`, clé `calcul-<opération>`).
export default function EspaceOperation() {
  const { id } = useParams();
  const operation = operationActive(id);
  // Opération inconnue ou désactivée par le parent : retour à l'accueil.
  if (!operation) return <Navigate to="/" replace />;
  return <Espace key={operation.id} operation={operation} />;
}

function Espace({ operation }) {
  const naviguer = useNavigate();
  const [niveau, finSerie] = useNiveauOperation(operation.id);

  return (
    <main className="page espace-operation decor-monde" data-monde={operation.id} style={styleMonde(operation)}>
      <button type="button" className="bouton-retour" onClick={() => naviguer('/')}>
        <Dessin nom="maison" /> Accueil
      </button>
      <h1 className="espace-operation__titre">
        <IconeOperation operation={operation} taille={96} />
        <span>{operation.libelle}</span>
      </h1>
      <Etoiles niveau={niveau} />
      {proposeBoutique(operation.id) && (
        <button type="button" className="carte-jeu" onClick={() => naviguer(`/operation/${operation.id}/boutique`)}>
          <span className="carte-jeu__icone" aria-hidden="true">
            <Dessin nom="boutique" />
          </span>
          Petite boutique
        </button>
      )}
      {proposeMarche(operation.id) && (
        <button type="button" className="carte-jeu" onClick={() => naviguer(`/operation/${operation.id}/marche`)}>
          <span className="carte-jeu__icone" aria-hidden="true">
            <Dessin nom="etal" />
          </span>
          {jeuMarche(operation.id).titre}
        </button>
      )}
      {proposePanier(operation.id) && (
        <button type="button" className="carte-jeu" onClick={() => naviguer(`/operation/${operation.id}/panier`)}>
          <span className="carte-jeu__icone" aria-hidden="true">
            <Dessin nom="panier" />
          </span>
          {jeuPanier(operation.id).titre}
        </button>
      )}
      {proposeGrenouille(operation.id) && (
        <button type="button" className="carte-jeu" onClick={() => naviguer(`/operation/${operation.id}/grenouille`)}>
          <span className="carte-jeu__icone" aria-hidden="true">
            <Dessin nom="grenouille" />
          </span>
          {jeuGrenouille(operation.id).titre}
        </button>
      )}
      {proposeBalance(operation.id) && (
        <button type="button" className="carte-jeu" onClick={() => naviguer(`/operation/${operation.id}/balance`)}>
          <span className="carte-jeu__icone" aria-hidden="true">
            <Dessin nom="balance" />
          </span>
          {jeuBalance(operation.id).titre}
        </button>
      )}
      <Exercice operation={operation} niveau={niveau} onFinSerie={finSerie} memoriser={`calcul-${operation.id}`} />
    </main>
  );
}
