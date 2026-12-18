import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Avatar from '../components/Avatar.jsx';
import Dessin from '../components/Dessin.jsx';
import Mascotte from '../components/Mascotte.jsx';
import { chargerEntree } from '../services/entree.js';
import { choisirJoueur, joueurActif, joueursMemorises, marquerEntree } from '../services/joueurs.js';

export const MESSAGE_CHOIX_JOUEUR = 'Touche ton avatar !';
// Chemin de l'application seulement (jamais une autre adresse).
const cheminInterne = (c) => (typeof c === 'string' && /^\/(?!\/)/.test(c) ? c : null);

export const MESSAGE_SANS_JOUEUR = 'Tes parents vont ajouter ton avatar !';

// Écran des avatars (story #257, route /joueurs) : un gros bouton par profil d'enfant du compte connecté (avatar,
// surnom en légende facultative). Toucher un avatar ouvre l'accueil sur ce profil, sans mot de passe ni code.
// Aucun profil : la mascotte et un seul bouton vers le mode parent (toujours protégé par sa question). Ni création,
// ni renommage, ni suppression ici (mode parent seulement). Parent déconnecté → écran de connexion parent.
export default function ChoixJoueur() {
  const naviguer = useNavigate();
  // Écran demandé au lancement (story #268) : retrouvé s'il n'y a aucun avatar à choisir.
  const depuis = useLocation().state?.depuis;
  const [entree, setEntree] = useState(() => {
    const memorises = joueursMemorises();
    return memorises ? { etat: 'choixJoueur', profils: memorises } : { etat: 'enChargement', profils: [] };
  });

  useEffect(() => {
    let actif = true;
    chargerEntree().then((e) => {
      if (!actif) return;
      if (e.etat === 'connexion') naviguer('/parent', { replace: true });
      else if (e.etat === 'entreeLibre') {
        marquerEntree();
        naviguer(cheminInterne(depuis) ?? '/', { replace: true });
      } else setEntree(e);
    });
    return () => {
      actif = false;
    };
  }, [naviguer, depuis]);

  function choisir(profil) {
    choisirJoueur(profil);
    naviguer('/');
  }

  const actif = joueurActif();
  const etat = entree.etat === 'choixJoueur' && entree.profils.length === 0 ? 'sansJoueur' : entree.etat;

  return (
    <main className="page choix-joueur" data-testid="choix-joueur" data-etat={etat}>
      <h1 className="visuellement-cache">Qui joue ?</h1>
      {etat === 'sansJoueur' ? (
        <>
          <Mascotte message={MESSAGE_SANS_JOUEUR} expression="encourageante" />
          <button type="button" className="bouton-parent bouton-parent--seul" onClick={() => naviguer('/parent')}>
            <Dessin nom="cadenas" /> Parents
          </button>
        </>
      ) : (
        <>
          <Mascotte message={MESSAGE_CHOIX_JOUEUR} expression="curieuse" />
          <ul className="choix-joueur__liste" aria-label="Joueurs">
            {entree.profils.map((p) => (
              <li key={p.id} className="choix-joueur__element">
                <button
                  type="button"
                  className="bouton-joueur"
                  aria-label={p.surnom}
                  data-testid="joueur"
                  data-avatar={p.avatarId}
                  data-actif={actif?.id === p.id}
                  onClick={() => choisir(p)}
                >
                  <Avatar id={p.avatarId} grand />
                  <span className="bouton-joueur__surnom">{p.surnom}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
