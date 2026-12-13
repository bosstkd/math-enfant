import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Mascotte from '../components/Mascotte.jsx';
import IconeOperation from '../components/IconeOperation.jsx';
import { JEU_DIZAINES, OPERATIONS } from '../data/operations.js';
import { proposeDizaines } from '../logique/dizaines.js';
import { operationsActivesLocales, synchroniserReglages } from '../services/reglages.js';

export const MESSAGE_BIENVENUE = 'Coucou, choisis ton jeu !';

export default function Accueil() {
  const naviguer = useNavigate();
  // Seules les opérations choisies par le parent sont proposées (réglages locaux, puis serveur).
  const [actives, setActives] = useState(operationsActivesLocales);

  useEffect(() => {
    let actif = true;
    synchroniserReglages().then((a) => actif && setActives(a));
    return () => {
      actif = false;
    };
  }, []);

  return (
    <main className="page accueil">
      <h1 className="titre-app">Les Maths en Jouant</h1>
      <Mascotte message={MESSAGE_BIENVENUE} />
      <nav className="grille-operations" aria-label="Choisir une opération">
        {OPERATIONS.filter((op) => actives.includes(op.id)).map((op) => (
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
      {proposeDizaines(actives) && (
        <button type="button" className="carte-jeu" style={{ '--couleur': JEU_DIZAINES.couleur }} onClick={() => naviguer('/dizaines')}>
          <span className="carte-jeu__icone" aria-hidden="true">
            🧱
          </span>
          {JEU_DIZAINES.libelle}
        </button>
      )}
      <button type="button" className="bouton-progres" onClick={() => naviguer('/progression')}>
        <span aria-hidden="true">⭐</span> Mes progrès
      </button>
      <button type="button" className="bouton-album" onClick={() => naviguer('/album')}>
        <span aria-hidden="true">📒</span> Mon album
      </button>
      <button type="button" className="bouton-parent" onClick={() => naviguer('/parent')}>
        <span aria-hidden="true">🔒</span> Parents
      </button>
    </main>
  );
}
