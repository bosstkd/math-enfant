import { useEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import BoutonSon from './BoutonSon.jsx';

// Mise en page commune de l'espace enfant (toutes les routes sauf /parent), story #235 : la bande du haut porte le
// bouton son et ne défile jamais ; seul le contenu défile, dans son propre cadre. Le bouton reste à portée pendant
// un jeu long, sans jamais être posé sur un élément de la page (ni position fixe ni collante).
export default function EspaceEnfant() {
  const { pathname } = useLocation();
  const contenu = useRef(null);

  // Nouvel écran : le contenu repart du haut.
  useEffect(() => {
    if (contenu.current) contenu.current.scrollTop = 0;
  }, [pathname]);

  return (
    <div className="espace-enfant">
      <div className="espace-enfant__bande">
        <BoutonSon />
      </div>
      <div className="espace-enfant__contenu" ref={contenu}>
        <Outlet />
      </div>
    </div>
  );
}
