import { avatarDe } from '../data/avatars.js';
import Dessin from './Dessin.jsx';

/** Pastille de l'avatar d'un profil d'enfant (dessin embarqué) : 64 px, `grand` (96 px) ou `petit` (44 px). */
export default function Avatar({ id, grand = false, petit = false }) {
  const a = avatarDe(id);
  return (
    <span
      className={grand ? 'avatar-enfant avatar-enfant--grand' : petit ? 'avatar-enfant avatar-enfant--petit' : 'avatar-enfant'} style={{ background: a.couleur }} data-avatar={a.id}>
      <Dessin nom={a.id} />
    </span>
  );
}
