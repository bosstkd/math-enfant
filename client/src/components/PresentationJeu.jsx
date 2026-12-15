import { useEffect, useState } from 'react';
import Mascotte from './Mascotte.jsx';
import { marquerPresentationVue, presentationVue } from '../services/presentations.js';
import Dessin from './Dessin.jsx';
import { jouerSon } from '../services/sons.js';

// Présentation d'un jeu par Pilou (une phrase + geste animé « presente ») à la première ouverture,
// fermée par « C'est parti ! ». Ensuite, le bouton « Présentation » permet de la revoir à tout moment.
export default function PresentationJeu({ jeu, message }) {
  const [ouverte, setOuverte] = useState(() => !presentationVue(jeu));

  useEffect(() => {
    marquerPresentationVue(jeu);
  }, [jeu]);

  // Pilou revient présenter le jeu : son de la mascotte + geste animé « presente ».
  function rouvrir() {
    jouerSon('mascotte');
    setOuverte(true);
  }

  if (!ouverte) {
    return (
      <button type="button" className="bouton-presentation" onClick={rouvrir}>
        <Dessin nom="hibou" /> Présentation
      </button>
    );
  }
  return (
    <section className="presentation" aria-label="Présentation du jeu" data-testid="presentation">
      <Mascotte message={message} humeur="presente" />
      <button type="button" className="bouton-action" onClick={() => setOuverte(false)}>
        C’est parti !
      </button>
    </section>
  );
}
