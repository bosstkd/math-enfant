import { useState } from 'react';

// État d'un énoncé (argent posé, partage, plateau…) : gardé par <Exercice> (`brouillon` / `onBrouillon`) pour être
// retrouvé après « Réessayer » ; sans <Exercice>, simple état local. `valider` ramène une valeur illisible au départ.
export default function useBrouillon(brouillon, onBrouillon, valider) {
  const [local, setLocal] = useState(null);
  const controle = typeof onBrouillon === 'function';
  return [valider(controle ? brouillon : local), controle ? onBrouillon : setLocal];
}
