import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Autocollant from '../components/Autocollant.jsx';
import Mascotte from '../components/Mascotte.jsx';
import { AUTOCOLLANTS } from '../data/autocollants.js';
import { MESSAGE_HORS_CONNEXION, expressionDe } from '../logique/mascotte.js';
import { albumLocal, chargerAlbum } from '../services/album.js';
import Dessin from '../components/Dessin.jsx';

export const MESSAGE_ALBUM = 'Voici ton album !';

// Page « Mon album » (route /album, espace enfant uniquement) : les 24 emplacements, autocollants obtenus
// en couleur, les autres en silhouette. Aucun chiffre (ni total, ni doublons), aucun partage, aucun classement.
// Album local affiché tout de suite, puis complété par le serveur (même profil anonyme que la progression).
// Serveur injoignable : Pilou rassure l'enfant (MESSAGE_HORS_CONNEXION), l'album local reste affiché.
export default function Album() {
  const naviguer = useNavigate();
  const [album, setAlbum] = useState(albumLocal);
  const [horsConnexion, setHorsConnexion] = useState(false);

  useEffect(() => {
    let actif = true;
    chargerAlbum().then((r) => {
      if (!actif) return;
      setAlbum(r.album);
      setHorsConnexion(r.horsConnexion);
    });
    return () => {
      actif = false;
    };
  }, []);

  return (
    <main className="page album">
      <button type="button" className="bouton-retour" onClick={() => naviguer('/')}>
        <Dessin nom="maison" /> Accueil
      </button>
      <h1 className="titre-app">Mon album</h1>
      <Mascotte
        message={horsConnexion ? MESSAGE_HORS_CONNEXION : MESSAGE_ALBUM}
        expression={horsConnexion ? expressionDe('horsConnexion') : 'curieuse'}
      />
      <ul className="album__grille" aria-label="Autocollants">
        {AUTOCOLLANTS.map((a) => {
          const obtenu = (album[a.id] ?? 0) > 0;
          return (
            <li key={a.id} className="album__case" data-testid={`autocollant-${a.id}`} data-etat={obtenu ? 'obtenu' : 'silhouette'}>
              <Autocollant autocollant={a} obtenu={obtenu} />
            </li>
          );
        })}
      </ul>
    </main>
  );
}
