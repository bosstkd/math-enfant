import { Outlet } from 'react-router-dom';
import BoutonSon from './BoutonSon.jsx';

// Mise en page commune de l'espace enfant (toutes les routes sauf /parent) : bouton son toujours visible.
export default function EspaceEnfant() {
  return (
    <div className="espace-enfant">
      <BoutonSon />
      <Outlet />
    </div>
  );
}
