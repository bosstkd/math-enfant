import { useEffect, useState } from 'react';
import Mascotte from './Mascotte.jsx';
import { marquerPresentationVue, presentationVue } from '../services/presentations.js';
import Dessin from './Dessin.jsx';

// Présentation d'un jeu par Pilou (une phrase + geste animé « presente ») à la première ouverture,
// fermée par « C'est parti ! ». Ensuite, le bouton « Présentation » permet de la revoir à tout moment.
export default function PresentationJeu({ jeu, message }) {
  const [ouverte, setOuverte] = useState(() => !presentationVue(jeu));

  useEffect(() => {
    marquerPresentationVue(jeu);
  }, [jeu]);

  if (!ouverte) {
    return (
      <button type="button" className="bouton-presentation" onClick={() => setOuverte(true)}>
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
