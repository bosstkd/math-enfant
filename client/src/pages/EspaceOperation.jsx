import { Navigate, useNavigate, useParams } from 'react-router-dom';
import Exercice from '../components/Exercice.jsx';
import IconeOperation from '../components/IconeOperation.jsx';
import { trouverOperation } from '../data/operations.js';

// Espace d'une opération : série d'exercices à choix de réponse (niveau 1).
export default function EspaceOperation() {
  const { id } = useParams();
  const naviguer = useNavigate();
  const operation = trouverOperation(id);

  if (!operation) return <Navigate to="/" replace />;

  return (
    <main className="page espace-operation" style={{ '--couleur': operation.couleur }}>
      <button type="button" className="bouton-retour" onClick={() => naviguer('/')}>
        <span aria-hidden="true">🏠</span> Accueil
      </button>
      <h1 className="espace-operation__titre">
        <IconeOperation operation={operation} taille={96} />
        <span>{operation.libelle}</span>
      </h1>
      <Exercice key={operation.id} operation={operation} />
    </main>
  );
}
