import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import BandeauArgent from '../components/BandeauArgent.jsx';
import Dessin from '../components/Dessin.jsx';
import Etoiles from '../components/Etoiles.jsx';
import Exercice from '../components/Exercice.jsx';
import PorteMonnaie, { Argent } from '../components/PorteMonnaie.jsx';
import PresentationJeu from '../components/PresentationJeu.jsx';
import { ETALS, trouverEtal } from '../data/marche.js';
import useBrouillon from '../hooks/useBrouillon.js';
import useNiveauOperation from '../hooks/useNiveauOperation.js';
import { plateauValide, totalPlateau } from '../logique/boutique.js';
import { genererSerieJeuMarche, jeuMarche, proposeMarche } from '../logique/marche.js';
import { operationActive } from './EspaceOperation.jsx';
import { styleMonde } from '../data/mondes.js';

export const MESSAGE_MARCHE = 'Paie le panier !';
export const MESSAGE_ETALS = 'Choisis un étal !';
export const PRESENTATION_MARCHE = 'Bienvenue au marché : choisis un étal, puis paie ton panier avec l’argent du jeu !';
export const MESSAGE_MONNAIE = 'Rends la monnaie !';
export const PRESENTATION_MONNAIE = 'Tu tiens un étal : le client paie avec un billet, rends-lui la monnaie avec l’argent du jeu !';

// Jeu de chaque espace : énoncé, message de Pilou et présentation (titre et préfixe de partie : logique/marche.js).
const ECRANS = {
  addition: { Enonce: EnoncePanier, message: MESSAGE_MARCHE, presentation: PRESENTATION_MARCHE },
  soustraction: { Enonce: EnonceMonnaie, message: MESSAGE_MONNAIE, presentation: PRESENTATION_MONNAIE },
};

// Les jeux du marché (route /operation/:id/marche) : « Le marché » dans l'espace Addition, « Rendre la monnaie »
// dans l'espace Soustraction, seulement si le parent a activé l'opération ; sinon retour à l'accueil.
// Même niveau et même progression (notion de l'opération) que l'espace de l'opération.
export default function Marche() {
  const { id } = useParams();
  const operation = operationActive(id);
  if (!operation || !proposeMarche(operation.id)) return <Navigate to="/" replace />;
  return <JeuMarche operation={operation} />;
}

function JeuMarche({ operation }) {
  const naviguer = useNavigate();
  const [niveau, finSerie] = useNiveauOperation(operation.id);
  const [etal, setEtal] = useState(null);
  const { jeu, titre } = jeuMarche(operation.id);
  const ecran = ECRANS[operation.id];

  return (
    <main className="page boutique marche decor-monde" data-monde={operation.id} style={styleMonde(operation)}>
      <button type="button" className="bouton-retour" onClick={() => naviguer(`/operation/${operation.id}`)}>
        <Dessin nom="fleche-retour" /> {operation.libelle}
      </button>
      <div className="boutique__decor" aria-hidden="true">
        <span className="boutique__store" />
        <span className="boutique__vitrine">
          <Dessin nom="etal" />
        </span>
      </div>
      <h1 className="boutique__titre">{titre}</h1>
      <BandeauArgent />
      <Etoiles niveau={niveau} />
      <PresentationJeu jeu={jeu} message={ecran.presentation} />
      {etal ? (
        <>
          <button type="button" className="bouton-etal bouton-etal--choisi" onClick={() => setEtal(null)} data-testid="etal-choisi">
            <Dessin nom={etal.dessin} /> {etal.nom}
          </button>
          <Exercice
            key={etal.id}
            operation={operation}
            niveau={niveau}
            onFinSerie={finSerie}
            generer={(_operation, n, aleatoire) => genererSerieJeuMarche(operation.id, etal.id, n, aleatoire)}
            Enonce={ecran.Enonce}
            messageDebut={ecran.message}
            memoriser={`${jeu}-${etal.id}`}
          />
        </>
      ) : (
        <ChoixEtal onChoisir={(id) => setEtal(trouverEtal(id))} />
      )}
    </main>
  );
}

// Trois étals thématiques à toucher.
function ChoixEtal({ onChoisir }) {
  return (
    <section className="marche__etals" aria-label="Étals">
      <p className="marche__consigne">{MESSAGE_ETALS}</p>
      {ETALS.map((etal) => (
        <button key={etal.id} type="button" className="bouton-etal" data-testid={`etal-${etal.id}`} onClick={() => onChoisir(etal.id)}>
          <Dessin nom={etal.dessin} /> {etal.nom}
        </button>
      ))}
    </section>
  );
}

// Liste des objets achetés, illustrés avec leur prix.
function Articles({ articles, libelle }) {
  return (
    <ul className="boutique__panier" aria-label={libelle}>
      {articles.map((article, i) => (
        <li key={i} className="article" data-testid={`article-${article.id}`}>
          <span className="article__illustration" role="img" aria-label={article.nom}>
            <Dessin nom={article.dessin} />
          </span>
          <span className="article__nom">{article.nom}</span>
          <span className="article__prix" data-testid="prix">
            {article.prix} €
          </span>
        </li>
      ))}
    </ul>
  );
}

// Un panier : 2 ou 3 objets illustrés avec leur prix, porte-monnaie (montant posé affiché) et « Valider ».
// L'argent posé est gardé par <Exercice> (brouillon) : retrouvé après « Réessayer ».
function EnoncePanier({ exercice, onRepondre, brouillon, onBrouillon }) {
  const [valeurs, setValeurs] = useBrouillon(brouillon, onBrouillon, plateauValide);
  return (
    <div className="boutique__enonce" data-testid="enonce-marche">
      <Articles articles={exercice.articles} libelle="Panier" />
      <PorteMonnaie valeurs={valeurs} onChange={setValeurs} montantVisible />
      <button type="button" className="bouton-valider" onClick={() => onRepondre(totalPlateau(valeurs))}>
        Valider
      </button>
    </div>
  );
}

// Rendre la monnaie : le client (visage), son achat (1 à 3 objets et leur prix, total affiché), le billet donné ;
// l'enfant compose la monnaie au toucher (porte-monnaie, somme rendue affichée) puis « Valider ».
// Toute combinaison de la bonne somme est juste (la réponse transmise est la somme posée).
function EnonceMonnaie({ exercice, onRepondre, brouillon, onBrouillon }) {
  const [valeurs, setValeurs] = useBrouillon(brouillon, onBrouillon, plateauValide);
  return (
    <div className="boutique__enonce" data-testid="enonce-monnaie">
      <div className="monnaie__client">
        <Dessin nom={exercice.client} className="monnaie__visage" />
        <Articles articles={exercice.articles} libelle="Achat" />
      </div>
      <p className="monnaie__ligne" data-testid="total-achat">
        Prix : <strong>{exercice.total} €</strong>
      </p>
      <p className="monnaie__ligne monnaie__billet" data-testid="billet-donne">
        Billet : <Argent valeur={exercice.billet} />
      </p>
      <PorteMonnaie valeurs={valeurs} onChange={setValeurs} montantVisible verbe="Tu rends" />
      <button type="button" className="bouton-valider" onClick={() => onRepondre(totalPlateau(valeurs))}>
        Valider
      </button>
    </div>
  );
}
