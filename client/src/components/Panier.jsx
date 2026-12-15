import Dessin from './Dessin.jsx';

// Composants du jeu « Le panier » (sans état : l'état est tenu par l'énoncé, logique/panier.js).
// Tout se fait au toucher : objets, sachets et personnages sont de gros boutons (≥ 64 px).

// Un objet de la réserve : le toucher le prend (aria-pressed) ou le repose.
export function ObjetPanier({ exercice, pris, onToucher }) {
  return (
    <button type="button" className="bouton-part bouton-objet" aria-pressed={pris} aria-label={exercice.nomObjet} onClick={onToucher}>
      <span aria-hidden="true" className="part">
        <Dessin nom={exercice.objet} />
      </span>
    </button>
  );
}

// Objets posés dans un sachet ou donnés à un personnage : toucher en reprend un (retour à la réserve) ;
// vide → emplacement désactivé.
function Contenu({ exercice, nombre, libelle, onReprendre, testid }) {
  return (
    <button type="button" className="partage__recu panier__contenu" data-testid={testid} data-nombre={nombre} aria-label={libelle} disabled={nombre === 0} onClick={onReprendre}>
      {Array.from({ length: nombre }, (_, i) => (
        <span key={i} aria-hidden="true" className="part part--mini">
          <Dessin nom={exercice.objet} />
        </span>
      ))}
    </button>
  );
}

// Un sachet : le toucher y pose les objets pris ; son contenu se touche pour en reprendre un.
export function Sachet({ exercice, numero, nombre, onDeposer, onReprendre }) {
  return (
    <li className="sachet" data-testid="sachet">
      <button type="button" className="bouton-sachet" aria-label={`Sachet ${numero}`} onClick={onDeposer}>
        <Dessin nom="sachet" />
      </button>
      <Contenu
        exercice={exercice}
        nombre={nombre}
        testid="contenu-sachet"
        libelle={`Reprendre un objet du sachet ${numero}`}
        onReprendre={onReprendre}
      />
    </li>
  );
}

// Un personnage (visage d'enfant, sans prénom) : le toucher lui donne les objets pris.
export function Personnage({ exercice, numero, visage, nombre, onDeposer, onReprendre }) {
  return (
    <li className="partage__enfant" data-testid="personnage">
      <button type="button" className="bouton-enfant" aria-label={`Enfant ${numero}`} onClick={onDeposer}>
        <Dessin nom={visage} className="enfant__visage" />
      </button>
      <Contenu
        exercice={exercice}
        nombre={nombre}
        testid="contenu-personnage"
        libelle={`Reprendre un objet à l’enfant ${numero}`}
        onReprendre={onReprendre}
      />
    </li>
  );
}

// Objets dessinés (non touchables) d'un groupe de la correction.
function Objets({ objet, nombre }) {
  return Array.from({ length: nombre }, (_, i) => (
    <span key={i} aria-hidden="true" className="correction-panier__objet">
      <Dessin nom={objet} />
    </span>
  ));
}

// Correction du panier (`explication.panier`), objets à l'appui, calcul écrit :
// - sachets : les N sachets remplis de K objets, puis « K + K + … = ? » (indice) ou « = total » (solution) ;
// - partage : pendant l'indice, tous les objets encore en tas et les enfants les mains vides (le quotient
//   n'apparaît jamais) ; avec la solution, chaque enfant avec sa part et « total ÷ P = chacun ».
export function CorrectionPanier({ exercice, solution = false }) {
  const { objet, resultat } = exercice;
  if (exercice.mode === 'sachets') {
    const addition = Array.from({ length: exercice.sachets }, () => exercice.parSachet).join(' + ');
    const calcul = `${addition} = ${solution ? resultat : '?'}`;
    return (
      <div className="correction-panier" role="img" aria-label={calcul} data-testid="correction-panier" data-mode="sachets">
        <ul className="correction-panier__groupes" aria-hidden="true">
          {Array.from({ length: exercice.sachets }, (_, i) => (
            <li key={i} className="correction-panier__sachet" data-testid="correction-sachet" data-nombre={exercice.parSachet}>
              <Dessin nom="sachet" className="correction-panier__fond" />
              <span className="correction-panier__objets">
                <Objets objet={objet} nombre={exercice.parSachet} />
              </span>
            </li>
          ))}
        </ul>
        <p className="correction-panier__calcul" aria-hidden="true" data-testid="calcul-panier">
          {calcul}
        </p>
      </div>
    );
  }
  const calcul = `${exercice.total} ÷ ${exercice.personnages} = ${solution ? resultat : '?'}`;
  return (
    <div className="correction-panier" role="img" aria-label={calcul} data-testid="correction-panier" data-mode="partage">
      {!solution && (
        <p className="correction-panier__tas" aria-hidden="true" data-testid="correction-tas" data-nombre={exercice.total}>
          <Objets objet={objet} nombre={exercice.total} />
        </p>
      )}
      <ul className="correction-panier__groupes" aria-hidden="true">
        {exercice.visages.map((visage, i) => (
          <li key={i} className="correction-panier__personnage" data-testid="correction-personnage" data-nombre={solution ? resultat : 0}>
            <Dessin nom={visage} className="correction-panier__visage" />
            {solution && (
              <span className="correction-panier__objets">
                <Objets objet={objet} nombre={resultat} />
              </span>
            )}
          </li>
        ))}
      </ul>
      <p className="correction-panier__calcul" aria-hidden="true" data-testid="calcul-panier">
        {calcul}
      </p>
    </div>
  );
}
