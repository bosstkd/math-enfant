import { useNavigate } from 'react-router-dom';
import Mascotte from '../components/Mascotte.jsx';
import IconeOperation from '../components/IconeOperation.jsx';
import { OPERATIONS } from '../data/operations.js';

export const MESSAGE_BIENVENUE = 'Coucou, choisis ton jeu !';

export default function Accueil() {
  const naviguer = useNavigate();

  return (
    <main className="page accueil">
      <h1 className="titre-app">Les Maths en Jouant</h1>
      <Mascotte message={MESSAGE_BIENVENUE} />
      <nav className="grille-operations" aria-label="Choisir une opération">
        {OPERATIONS.map((op) => (
          <button
            key={op.id}
            type="button"
            className="bouton-operation"
            style={{ '--couleur': op.couleur }}
            onClick={() => naviguer(`/operation/${op.id}`)}
          >
            <IconeOperation operation={op} />
            <span className="bouton-operation__libelle">{op.libelle}</span>
          </button>
        ))}
      </nav>
      <button type="button" className="bouton-progres" onClick={() => naviguer('/progression')}>
        <span aria-hidden="true">⭐</span> Mes progrès
      </button>
    </main>
  );
}
