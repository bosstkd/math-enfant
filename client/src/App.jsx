import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import EspaceEnfant from './components/EspaceEnfant.jsx';
import Accueil from './pages/Accueil.jsx';
import Album from './pages/Album.jsx';
import ChoixJoueur from './pages/ChoixJoueur.jsx';
import Boutique from './pages/Boutique.jsx';
import Dizaines from './pages/Dizaines.jsx';
import EspaceOperation from './pages/EspaceOperation.jsx';
import Marche from './pages/Marche.jsx';
import Panier from './pages/Panier.jsx';
import Grenouille from './pages/Grenouille.jsx';
import Balance from './pages/Balance.jsx';
import ModeParent from './pages/ModeParent.jsx';
import Progression from './pages/Progression.jsx';
import { demarrerRenvoiAutomatique, relancerEnvois } from './services/renvoi.js';
import { demarrerSons } from './services/sons.js';

export default function App() {
  const { pathname } = useLocation();

  // Envois en attente relancés au retour du réseau / de l'application, et à chaque écran.
  useEffect(() => demarrerRenvoiAutomatique(), []);
  // Sons de l'espace enfant : débloqués au premier toucher, « clic » des boutons (services/sons.js).
  useEffect(() => demarrerSons(), []);
  useEffect(() => {
    relancerEnvois();
  }, [pathname]);

  return (
    <Routes>
      {/* Espace enfant : mise en page commune (bouton son, changer de joueur) et entrée au lancement (story #257). */}
      <Route element={<EspaceEnfant />}>
        <Route path="/" element={<Accueil />} />
        <Route path="/operation/:id" element={<EspaceOperation />} />
        <Route path="/operation/:id/boutique" element={<Boutique />} />
        <Route path="/operation/:id/marche" element={<Marche />} />
        <Route path="/operation/:id/panier" element={<Panier />} />
        <Route path="/operation/:id/grenouille" element={<Grenouille />} />
        <Route path="/operation/:id/balance" element={<Balance />} />
        <Route path="/dizaines" element={<Dizaines />} />
        <Route path="/progression" element={<Progression />} />
        <Route path="/album" element={<Album />} />
        <Route path="/joueurs" element={<ChoixJoueur />} />
      </Route>
      <Route path="/parent" element={<ModeParent />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
