import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Mascotte from '../components/Mascotte.jsx';
import { JEU_DIZAINES, OPERATIONS } from '../data/operations.js';
import { mondeDe } from '../data/mondes.js';
import { proposeDizaines } from '../logique/dizaines.js';
import { operationsActivesLocales, synchroniserReglages } from '../services/reglages.js';
import Dessin from '../components/Dessin.jsx';

export const MESSAGE_BIENVENUE = 'Coucou, choisis ton monde !';

// Accueil = carte d'aventure (story #237) : un monde illustré par opération autorisée par le parent.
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

  const mondes = OPERATIONS.filter((op) => actives.includes(op.id));

  return (
    <main className="page accueil">
      <h1 className="titre-app">Les Maths en Jouant</h1>
      <Mascotte message={MESSAGE_BIENVENUE} />
      <nav className="grille-operations carte-aventure" aria-label="Choisir une opération" data-mondes={mondes.length}>
        {mondes.map((op) => {
          const monde = mondeDe(op.id);
          return (
            <button
              key={op.id}
              type="button"
              className="bouton-operation"
              aria-label={op.libelle}
              data-monde={op.id}
              style={{ '--couleur': op.couleur }}
              onClick={() => naviguer(`/operation/${op.id}`)}
            >
              <img className="monde__image" src={monde.image} alt="" width="160" height="120" />
              <span className="monde__nom">{monde.nom}</span>
              <span className="bouton-operation__libelle">{op.libelle}</span>
            </button>
          );
        })}
      </nav>
      {proposeDizaines(actives) && (
        <button type="button" className="carte-jeu" style={{ '--couleur': JEU_DIZAINES.couleur }} onClick={() => naviguer('/dizaines')}>
          <span className="carte-jeu__icone" aria-hidden="true">
            <Dessin nom="briques" />
          </span>
          {JEU_DIZAINES.libelle}
        </button>
      )}
      <button type="button" className="bouton-progres" onClick={() => naviguer('/progression')}>
        <Dessin nom="etoile" /> Mes progrès
      </button>
      <button type="button" className="bouton-album" onClick={() => naviguer('/album')}>
        <Dessin nom="livre" /> Mon album
      </button>
      <button type="button" className="bouton-parent" onClick={() => naviguer('/parent')}>
        <Dessin nom="cadenas" /> Parents
      </button>
    </main>
  );
}
