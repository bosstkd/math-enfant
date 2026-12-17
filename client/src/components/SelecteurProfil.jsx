import Avatar from './Avatar.jsx';

// Sélecteur de profil du mode parent (story #258) : un bouton par profil d'enfant du compte (avatar + surnom). Le
// tableau de progression, le choix des opérations et le réglage « Sons » qui suivent concernent le profil choisi.
export default function SelecteurProfil({ profils = [], choisi = null, onChoisir }) {
  return (
    <div className="selecteur-profil" role="group" aria-label="Enfant suivi" data-testid="selecteur-profil">
      {profils.map((p) => (
        <button
          key={p.id}
          type="button"
          className="bouton-selecteur-profil"
          aria-pressed={p.id === choisi}
          data-testid="choix-profil"
          data-profil={p.id}
          data-avatar={p.avatarId}
          onClick={() => onChoisir?.(p.id)}
        >
          <Avatar id={p.avatarId} petit />
          <span className="bouton-selecteur-profil__surnom">{p.surnom}</span>
        </button>
      ))}
    </div>
  );
}
