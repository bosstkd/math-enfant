import { useEffect, useRef } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { chargerEntree } from '../services/entree.js';
import { entreeFaite, joueurActif, marquerEntree } from '../services/joueurs.js';
import Avatar from './Avatar.jsx';
import BoutonSon from './BoutonSon.jsx';

export const CHEMIN_JOUEURS = '/joueurs';

// Mise en page commune de l'espace enfant (toutes les routes sauf /parent), story #235 : la bande du haut porte le
// bouton son et ne défile jamais ; seul le contenu défile, dans son propre cadre. Le bouton reste à portée pendant
// un jeu long, sans jamais être posé sur un élément de la page (ni position fixe ni collante).
// Story #257 : au lancement (entrée pas encore faite dans cet onglet), parent connecté → écran des avatars, parent
// déconnecté → connexion parent ; serveur injoignable sans profil connu → l'espace s'ouvre tel quel. La bande porte
// aussi « Changer de joueur » (avatar du profil actif) qui ramène à l'écran des avatars.
export default function EspaceEnfant() {
  const { pathname } = useLocation();
  const naviguer = useNavigate();
  const contenu = useRef(null);

  // Nouvel écran : le contenu repart du haut.
  useEffect(() => {
    if (contenu.current) contenu.current.scrollTop = 0;
  }, [pathname]);

  // Entrée au lancement (une fois par onglet).
  useEffect(() => {
    if (pathname === CHEMIN_JOUEURS || entreeFaite()) return undefined;
    let actif = true;
    chargerEntree().then((e) => {
      if (!actif) return;
      if (e.etat === 'connexion') naviguer('/parent', { replace: true });
      else if (e.etat === 'choixJoueur') naviguer(CHEMIN_JOUEURS, { replace: true });
      else marquerEntree();
    });
    return () => {
      actif = false;
    };
  }, [pathname, naviguer]);

  const joueur = pathname === CHEMIN_JOUEURS ? null : joueurActif();

  return (
    <div className="espace-enfant">
      <div className="espace-enfant__bande">
        {joueur && (
          <button
            type="button"
            className="bouton-changer-joueur"
            aria-label="Changer de joueur"
            data-testid="changer-joueur"
            data-avatar={joueur.avatarId}
            onClick={() => naviguer(CHEMIN_JOUEURS)}
          >
            <Avatar id={joueur.avatarId} petit />
          </button>
        )}
        <BoutonSon />
      </div>
      <div className="espace-enfant__contenu" ref={contenu}>
        <Outlet />
      </div>
    </div>
  );
}
