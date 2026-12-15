import { useEffect, useState } from 'react';
import { abonnerSon, choisirSonEnfant, etatSonLocal } from '../services/preferenceSon.js';
import Dessin from './Dessin.jsx';

// Libellés lus par les lecteurs d'écran (le bouton n'affiche qu'une icône).
export const LIBELLES_SON = { actif: 'Son actif', coupe: 'Son coupé', bloque: 'Son coupé par les parents' };
const DESSIN_SON = { actif: 'son', coupe: 'son-coupe' };
const [ETAT_ACTIF, ETAT_COUPE] = Object.keys(DESSIN_SON);

// Gros bouton son de l'espace enfant (story #232), présent sur tous ses écrans (mise en page EspaceEnfant).
// Toucher : coupe ou remet le son (choix gardé sur l'appareil). Sons coupés par le parent : bouton bloqué
// sur « son coupé », avec un cadenas.
export default function BoutonSon() {
  const [etat, setEtat] = useState(etatSonLocal);

  useEffect(() => {
    const relire = () => setEtat(etatSonLocal());
    relire();
    return abonnerSon(relire);
  }, []);

  const libelle = etat.bloque ? LIBELLES_SON.bloque : etat.actif ? LIBELLES_SON.actif : LIBELLES_SON.coupe;
  const dessin = etat.actif ? DESSIN_SON.actif : DESSIN_SON.coupe;
  return (
    <button
      type="button"
      className="bouton-son"
      data-testid="bouton-son"
      data-etat={etat.actif ? ETAT_ACTIF : ETAT_COUPE}
      data-bloque={etat.bloque}
      aria-pressed={etat.actif}
      aria-label={libelle}
      disabled={etat.bloque}
      onClick={() => choisirSonEnfant(!etat.actif)}
    >
      <Dessin nom={dessin} className="bouton-son__icone" />
      {etat.bloque ? <Dessin nom="cadenas" className="bouton-son__cadenas" /> : null}
    </button>
  );
}
