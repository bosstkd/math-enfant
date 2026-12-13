import { useId, useState } from 'react';
import { genererQuestion, reponseCorrecte } from '../logique/controleParental.js';

export const MESSAGE_AUTRE_QUESTION = 'Ce n’est pas le bon résultat : voici une autre question.';

// Écran de contrôle parental : une addition écrite en toutes lettres, à résoudre en chiffres.
// Aucune limite de temps ni d'essais ; une nouvelle question est tirée après chaque réponse inexacte.
export default function ControleParental({ onDeverrouiller, aleatoire = Math.random }) {
  const [question, setQuestion] = useState(() => genererQuestion(aleatoire));
  const [saisie, setSaisie] = useState('');
  const [autre, setAutre] = useState(false);
  const idChamp = useId();

  function valider(evenement) {
    evenement.preventDefault();
    if (reponseCorrecte(question, saisie)) {
      onDeverrouiller();
      return;
    }
    setQuestion(genererQuestion(aleatoire));
    setSaisie('');
    setAutre(true);
  }

  return (
    <form className="controle-parental" onSubmit={valider} aria-label="Contrôle parental">
      <p className="controle-parental__consigne">Pour entrer, répondez en chiffres :</p>
      <p className="controle-parental__question" data-testid="question-controle">
        {question.enonce}
      </p>
      <label htmlFor={idChamp} className="controle-parental__libelle">
        Réponse
      </label>
      <input
        id={idChamp}
        className="controle-parental__champ"
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        maxLength={3}
        value={saisie}
        onChange={(e) => setSaisie(e.target.value)}
      />
      {autre && (
        <p className="controle-parental__message" role="status">
          {MESSAGE_AUTRE_QUESTION}
        </p>
      )}
      <button type="submit" className="bouton-action">
        Valider
      </button>
    </form>
  );
}
