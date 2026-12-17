import { IDS_AVATARS } from '../../../partage/enfants.js';
import { trouverAutocollant } from './autocollants.js';

// Avatars des profils d'enfants (stories #256, #257) : dessins de Dessin.jsx ; nom (lecteurs d'écran) et pastille
// repris des autocollants du même animal. Communs au mode parent (« Mes enfants ») et à l'écran des avatars.
export const AVATARS = IDS_AVATARS.map((id) => ({ id, nom: trouverAutocollant(id).nom, couleur: trouverAutocollant(id).couleur }));

/** Avatar d'identifiant `id` (le premier si l'identifiant est inconnu). */
export const avatarDe = (id) => AVATARS.find((a) => a.id === id) ?? AVATARS[0];
