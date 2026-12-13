import Dessin from './Dessin.jsx';

// Un autocollant de l'album : pastille de couleur + dessin SVG (<Dessin>). `obtenu` faux → silhouette grise
// (emplacement à remplir), sans nom ni chiffre. `grand` : version agrandie (écran de gain).
export default function Autocollant({ autocollant, obtenu = true, grand = false }) {
  const classes = ['autocollant', obtenu ? 'autocollant--obtenu' : 'autocollant--silhouette', grand ? 'autocollant--grand' : '']
    .filter(Boolean)
    .join(' ');
  return (
    <span
      className={classes}
      style={obtenu ? { '--couleur': autocollant.couleur } : undefined}
      role="img"
      aria-label={obtenu ? autocollant.nom : 'Autocollant à trouver'}
      data-autocollant={autocollant.id}
    >
      <span className="autocollant__dessin" aria-hidden="true">
        <Dessin nom={autocollant.dessin} />
      </span>
    </span>
  );
}
