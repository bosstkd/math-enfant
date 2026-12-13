# CLAUDE.md — Les Maths en Jouant

Application web éducative (maths, enfants 6–10 ans), entièrement en français (code, UI, docs).

## Architecture
- `client/` : React 19 + Vite 8 + React Router 7 (SPA). Tests Vitest + Testing Library (jsdom).
  - `src/data/operations.js` : liste des 4 opérations (`id`, `libelle`, `symbole`, `couleur`) — source unique.
  - `src/pages/` : `Accueil.jsx` (boutons des opérations **actives** (`operationsActivesLocales()` puis `synchroniserReglages()`) + mascotte + « Mes progrès » → `/progression` + bouton discret « Parents » → `/parent`), `ModeParent.jsx` (route `/parent` : `<ControleParental>` tant que non déverrouillé — état en mémoire, reposé à chaque visite — puis `<TableauParent>` + bascule des opérations → `enregistrerOperationsActives`), `Progression.jsx` (route `/progression` : `progressionLocale()` puis `synchroniserProgression()` → `<TableauProgression>`), `EspaceOperation.jsx` (route `/operation/:id` ; opération inconnue ou désactivée → `/` ; composant interne `Espace` keyé par opération ; niveau = `niveauLocal` puis `synchroniserNiveaux()` (max) ; étoiles `<Etoiles>` `role=img` « Niveau n sur 3 » ; `onFinSerie` → `enregistrerNiveau(op, niveau, {niveau: niveauSerie, bonnes})`).
  - `src/logique/generateur.js` : générateur pur (`genererExercice`, `genererSerie`, `NIVEAUX[niveau][operation]`, hasard injectable `aleatoire`). Niveaux 1/2/3 : + résultat 0–20/10–30/20–50 ; − premier nombre 0–20/10–30/20–50 ; × tables 1–5/2–7/6–10 (× 1..10) ; ÷ exacte diviseur 1–5/2–7/6–10, quotient 1–10. 3 propositions distinctes ≥ 0, une seule correcte.
  - `src/logique/controleParental.js` : `nombreEnLettres(0–99)`, `genererQuestion(aleatoire)` (« Combien font <a> plus <b> ? » en lettres, a 21–69, b 12–29), `reponseCorrecte`. `src/logique/reglages.js` : `operationsActivesValides` (vide/illisible → toutes, ordre canonique), `basculerOperation`, `peutDesactiver` (≥ 1 active).
  - `src/components/` : `ControleParental.jsx` (formulaire question + champ numérique « Réponse » + « Valider » ; inexact → nouvelle question), `TableauParent.jsx` (`li[data-testid=parent-<op>]` : niveau « n sur 3 », taux `tauxReussite`, case « Proposée à l’enfant » désactivée pour la dernière active), `Etoiles.jsx` (niveau en 3 étoiles), `TableauProgression.jsx` (props `niveaux`, `series` ; une `li` `data-testid=progres-<op>` par opération : icône, nom, étoiles, étiquette `.notion[data-etat]` ; aucun score/classement), `Mascotte.jsx` (hibou « Pilou » SVG + bulle), `IconeOperation.jsx`, `Exercice.jsx` (série de 5, 3 boutons, progression en points, « Rejouer » ; après chaque réponse affiche `<Feedback>` ; « Réessayer » = même calcul, « Suivant » = calcul suivant ; callback `onReponse({exercice, reponse, correcte})` à chaque essai ; bilan = calculs réussis au 1er essai → `onFinSerie({niveau, issue, bonnes, niveauSerie})` ; écran de fin `MESSAGES_FIN[issue]` + bouton `BOUTONS_FIN[issue]` ; série suivante au niveau en vigueur, sans remonter le composant), `Feedback.jsx` (message de Pilou ; si réponse à revoir : `<Illustration>` d'objets à compter + phrase + boutons Réessayer/Suivant ; jamais de score d'erreurs).
  - `src/logique/feedback.js` : `MESSAGES_BRAVO`, `MESSAGES_ENCOURAGEMENT`, `choisirMessage(correcte, aleatoire)`, `expliquer(exercice)` → `{ phrase, solution, objet, signe, groupes: [{nombre, enleves}] }` (+ : 2 groupes ; − : 1 groupe dont `enleves` barrés ; × : a groupes de b ; ÷ : b groupes de quotient).
  - `src/logique/progression.js` : `NIVEAU_MIN/MAX` (1/3), `bilanSerie(niveau, bonnes)` → `{niveau, issue}` (≥4 : `monte`/`sommet` ; 3 : `continue` ; ≤2 : `rejouer`) ; jamais de rétrogradation ; `niveauValide`. Notions : `etatNotion(serie)` → `acquise` (dernière série ≥ 4/5) / `a-revoir` / `a-decouvrir` (jamais jouée) ; `LIBELLES_NOTION` ; `serieValide`, `serieLaPlusRecente` ; mode parent : `totauxValides`, `tauxReussite` (% entier ou null), `totauxLesPlusAvances`.
  - `src/services/progression.js` : profil anonyme UUID v4 (`localStorage` `maths-en-jouant.profil`), niveaux (`maths-en-jouant.niveaux`), dernière série (`maths-en-jouant.series` : `{niveau, bonnes, le}`), cumul (`maths-en-jouant.totaux` : `{bonnes, exercices}`, +5 par série), `synchroniserProgression()` (GET API ; niveau max, série la plus récente, cumul le plus avancé ; repli local) → `{niveaux, series, totaux}`, `synchroniserNiveaux()`, `enregistrerNiveau(op, n, serie?)` (local + PUT `{niveau, serie}`). URL = `import.meta.env.BASE_URL + 'api/...'` ; exporte `lire`/`ecrire`/`BASE_API_PROFILS` réutilisés par `src/services/reglages.js` (`maths-en-jouant.reglages` `{operationsActives, le}`, `operationsActivesLocales()`, `synchroniserReglages()` (le plus récent l'emporte), `enregistrerOperationsActives(liste)` local + PUT).
  - `src/styles.css` : styles globaux, mobile d'abord (360 px min), gros boutons ≥ 64 px.
  - `test/` : tests (`setup.js` : `fetch` simulé hors ligne par défaut + `localStorage` vidé après chaque test ; `rendu.jsx` = helper MemoryRouter + App ; `motsNegatifs.js` = regex des mots interdits, à appliquer à tout nouveau texte affiché à l'enfant).
  - `Dockerfile` (build Node → nginx:8080) + `nginx.conf` (SPA + relais `/api/` → `api:3000`).
- `server/` : Node 22 + Express 5 + driver MongoDB 7. `src/app.js` (fabrique `creerApp`, testable sans base),
  `src/db.js` (connexion), `src/index.js` (démarrage). Routes sous `/api` : `GET /api/sante`, `GET /api/profils/:profilId/progression` → `{profilId, niveaux, series, notions, totaux}`, `PUT /api/profils/:profilId/progression/:operation` `{niveau, serie?: {niveau, bonnes}}` (400 si invalide, 503 sans base), `GET|PUT /api/profils/:profilId/reglages` `{operationsActives}` (≥ 1, connues, sans doublon ; défaut toutes, `le` null). `src/progression.js` : validation + `creerDepotMongo(db)` (collection `progressions`, index unique `{profilId, operation}`, `$max` + upsert, `$set derniereSerie {niveau, bonnes, le}`, `$inc totaux.bonnes/exercices` ; `progressionParOperation` calcule `notions` à la lecture via `etatNotion`, règle dupliquée côté client) + `creerDepotMemoire()` (tests) ; les deux dépôts portent aussi `lireReglages`/`enregistrerReglages` (collection `reglages`, index unique `profilId`). `src/reglages.js` : validation + `reglagesDepuis`. Dépôt injecté via `creerApp({ obtenirDepot })`.
- Compose : `docker-compose.yml` (local, port 8080 publié), `docker-compose.devpilot.yml` (services `web`, `api`, `mongo`, volume nommé).
- CI : `.github/workflows/ci.yml` (npm ci + vitest pour client et server, build client).

## Conventions
- Noms en français (composants, fonctions, ids d'opérations dans les URLs).
- Espace enfant : aucun lien externe (seul l'espace parent `/parent`, derrière la question de contrôle, contient un champ — numérique), aucun champ de saisie de données personnelles, pas de pub, pas de chrono (aucun `setTimeout`/`setInterval` dans les exercices, testé).
- Logique métier pure dans `src/logique/` (testée en environnement node), composants React minces.
- Règles CSS testées par `test/styles.test.js` : un sélecteur par règle (pas de liste `a, b {`) pour qu'elles soient retrouvables.
- Vocabulaire bienveillant : aucun mot négatif (« faux », « nul », « raté », « erreur », « non »…) dans les textes enfant (testé par `test/feedback.test.js`).
- Peu de texte : libellés d'1–2 mots, messages de mascotte d'une phrase.
- Préfixe d'URL : argument de build `BASE_HREF` → `base` Vite → `basename` du routeur. L'API est appelée en chemins relatifs (`api/...` relatif à la base, jamais d'URL absolue).
- jsdom ne calcule pas la mise en page : les contraintes de taille sont testées sur les règles CSS (`test/styles.test.js`).

## Décisions
- Règle de niveau appliquée côté client (logique pure) ; le serveur valide (entier 1–3) et ne laisse jamais baisser (`$max`).
- Notion = opération ; état d'après la dernière série jouée dans l'opération (quel que soit son niveau). Jamais jouée → « À découvrir » (pas « À revoir »). Fusion serveur/local de la série : la plus récente (`le`, horloges client/serveur).
- `localStorage` = source immédiate / hors ligne ; l'API sert de sauvegarde serveur (future vue parent). Perte du `localStorage` = nouveau profil.

- Contrôle parental = barrière anti-enfant côté interface, pas une authentification : l'API réglages n'est pas protégée.
- Taux de bonnes réponses (parent) = réussis du 1er coup / calculs joués, cumulé sur toutes les séries.
- Opération désactivée : masquée à l'accueil et URL redirigée ; ses progrès restent visibles (Mes progrès, parent).

## Commandes
- Tout vérifier : `./devpilot-verify.sh`
- Client : `cd client && npm ci && npm test && npm run build` ; dev : `npm run dev` (proxy `/api` → localhost:3000).
- Serveur : `cd server && npm ci && npm test` ; `MONGODB_URI=... npm start`.

## Docs
`docs/` (README, guide utilisateur, installation, architecture, API) — à maintenir à chaque story.
