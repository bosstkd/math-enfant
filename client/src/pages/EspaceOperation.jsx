import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import Exercice from '../components/Exercice.jsx';
import IconeOperation from '../components/IconeOperation.jsx';
import { trouverOperation } from '../data/operations.js';
import Etoiles from '../components/Etoiles.jsx';
import { enregistrerNiveau, niveauLocal, synchroniserNiveaux } from '../services/progression.js';
import { operationsActivesLocales } from '../services/reglages.js';

// Espace d'une opération : série d'exercices au niveau atteint par l'enfant (1 à 3).
export default function EspaceOperation() {
  const { id } = useParams();
  const operation = trouverOperation(id);
  // Opération inconnue ou désactivée par le parent : retour à l'accueil.
  if (!operation || !operationsActivesLocales().includes(operation.id)) return <Navigate to="/" replace />;
  return <Espace key={operation.id} operation={operation} />;
}

function Espace({ operation }) {
  const naviguer = useNavigate();
  // Niveau gardé dans le navigateur : affiché tout de suite, puis complété par le serveur.
  const [niveau, setNiveau] = useState(() => niveauLocal(operation.id));

  useEffect(() => {
    let actif = true;
    synchroniserNiveaux().then((niveaux) => {
      if (actif) setNiveau((n) => Math.max(n, niveaux[operation.id]));
    });
    return () => {
      actif = false;
    };
  }, [operation.id]);

  function finSerie(bilan) {
    setNiveau((n) => Math.max(n, bilan.niveau));
    enregistrerNiveau(operation.id, bilan.niveau, { niveau: bilan.niveauSerie, bonnes: bilan.bonnes });
  }

  return (
    <main className="page espace-operation" style={{ '--couleur': operation.couleur }}>
      <button type="button" className="bouton-retour" onClick={() => naviguer('/')}>
        <span aria-hidden="true">🏠</span> Accueil
      </button>
      <h1 className="espace-operation__titre">
        <IconeOperation operation={operation} taille={96} />
        <span>{operation.libelle}</span>
      </h1>
      <Etoiles niveau={niveau} />
      <Exercice operation={operation} niveau={niveau} onFinSerie={finSerie} />
    </main>
  );
}
