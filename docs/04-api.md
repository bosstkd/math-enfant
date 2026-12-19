# API

L'API est exposée sous le chemin `/api`. Depuis l'interface, elle est appelée par des chemins relatifs, via le service web qui la relaie.

Le service worker de l'application ne met jamais l'API en cache (stratégie « réseau seul ») : chaque réponse vient du serveur. Hors connexion, l'appel échoue ; l'interface garde alors les données dans le navigateur et les renvoie au retour du réseau.

## Accès

**Compte parent** : toutes les routes, sauf `GET /api/sante`, `POST /api/compte` (création), `POST /api/session` (connexion) et les deux routes du mot de passe oublié (`POST /api/compte/reinitialisation`, `POST /api/compte/mot-de-passe`), exigent une **session** du compte parent (cookie `lmej_session`, voir « Compte parent ») : sans session valide (absente, falsifiée, expirée ou fermée par la déconnexion) → `401` `{ "erreur": "Connexion au compte parent requise" }`. Le navigateur garde alors ses envois en attente et les renvoie une fois le parent connecté.

Les données de jeu (progression, niveaux et états des notions, album, opérations choisies, réglage « Sons ») appartiennent à un **profil d'enfant du compte** (voir « Profils d'enfants ») : `profilId` est l'identifiant renvoyé par `POST /api/profils`.

- Toute route `/api/profils/{profilId}/…` (progression, réglages, album) exige la session **et** un profil de ce compte : sans session → `401` ; profil d'un autre compte, ou inexistant → `403` `{ "erreur": "Ce profil n’appartient pas à votre compte" }` (lecture, écriture et suppression refusées, rien n'est lu ni écrit) ; identifiant illisible → `400`.
- Deux profils du même compte ont des données entièrement séparées.
- Plus de clé de profil anonyme : l'en-tête `X-Cle-Parent` des versions précédentes est ignoré.

| Route | Accès |
| --- | --- |
| `GET /api/sante` | ouvert |
| `POST /api/compte` | ouvert |
| `POST /api/session` | ouvert |
| `POST /api/compte/reinitialisation` | ouvert |
| `POST /api/compte/mot-de-passe` | ouvert |
| `GET /api/session` | session |
| `DELETE /api/session` | session |
| `GET /api/profils` | session |
| `POST /api/profils` | session |
| `PATCH /api/profils/{profilId}` | session |
| `DELETE /api/profils/{profilId}` | session |
| `GET /api/profils/{profilId}/progression` | session+profil |
| `PUT /api/profils/{profilId}/progression/{operation}` | session+profil |
| `GET /api/profils/{profilId}/reglages` | session+profil |
| `PUT /api/profils/{profilId}/reglages` | session+profil |
| `GET /api/profils/{profilId}/album` | session+profil |
| `PUT /api/profils/{profilId}/album/{autocollant}` | session+profil |
| `POST /api/profils/{profilId}/rattachement` | session+profil |

Ce tableau est la copie de `server/src/acces.js` (vérifiée par les tests) : toute nouvelle route doit y être classée. Garde-fous communs : identifiants validés (UUID v4, autocollant et notion connus), corps limité à 10 Ko, renvois dédoublonnés (numéro de série ou identifiant), niveau recalculé par le serveur (jamais de baisse), limites de requêtes (ci-dessous).

## Compte parent

Aucun service tiers d'authentification. Les règles de l'e-mail et du mot de passe sont communes à l'interface et à l'API (`partage/compte.js`).

### POST /api/compte

Crée un compte. Corps : `{ "email": "parent@exemple.fr", "motDePasse": "…" }`.

- `email` : forme `nom@domaine.ext`, 254 caractères au plus, **enregistré en minuscules** (espaces retirés).
- `motDePasse` : **au moins 8 caractères** (7 → `400`), 72 octets au plus (limite de bcrypt). Seul son hachage **bcrypt (coût 12)** est enregistré ; il n'apparaît jamais en clair, ni dans la base ni dans les journaux.
- Réponse `200` `{ "message": "Si cette adresse n’avait pas encore de compte, il vient d’être créé : connectez-vous avec cet e-mail et ce mot de passe." }` **dans tous les cas**, que l'adresse soit nouvelle ou déjà utilisée (le compte existant n'est pas modifié) : la réponse ne confirme jamais l'existence d'un compte.

### POST /api/compte/reinitialisation

Mot de passe oublié : demande d'un lien par e-mail. Corps : `{ "email": "parent@exemple.fr" }`.

- Réponse `200` `{ "message": "Si un compte existe pour cette adresse, un e-mail vient de lui être envoyé avec un lien valable 30 minutes." }` **dans tous les cas** (adresse inconnue comprise) : l'existence d'un compte n'est jamais confirmée ; l'e-mail part après la réponse (même durée de réponse).
- Si le compte existe : jeton aléatoire de 256 bits ; seule son empreinte SHA-256 est enregistrée (collection `reinitialisations`, `{ compteId, email, creeLe, expire }`, index TTL : effacé à l'expiration, **30 minutes**). Une nouvelle demande annule le lien précédent ; **au plus un e-mail par minute** et par compte (demandes plus rapprochées : même réponse, rien n'est envoyé).
- E-mail en texte seul, envoyé par le serveur SMTP de l'exploitant (`SMTP_URL`, expéditeur `EMAIL_EXPEDITEUR`) ; lien `<URL_APPLICATION>parent?reinitialisation=<jeton>` (adresse publique configurée, jamais déduite de la requête). Sans `SMTP_URL`, rien ne part : le message est écrit dans le journal de l'API (développement).
- Adresse invalide : `400` ; base indisponible : `503`. Limite par adresse IP commune aux routes du compte.

### POST /api/compte/mot-de-passe

Nouveau mot de passe avec le lien reçu. Corps : `{ "jeton": "…", "motDePasse": "…" }`.

- Lien valable : `200` `{ "message": "Mot de passe changé : connectez-vous avec le nouveau mot de passe." }` ; nouveau hachage bcrypt enregistré, **toutes les sessions du compte fermées** (chaque appareil se reconnecte), lien supprimé (un seul usage).
- Lien inconnu, déjà utilisé, remplacé ou expiré, ou jeton illisible : `400` `{ "erreur": "Lien invalide ou expiré : demandez un nouveau lien." }`.
- Mot de passe de moins de 8 caractères ou de plus de 72 octets : `400` (mêmes règles qu'à la création).

### POST /api/session

Connexion. Corps : `{ "email": "…", "motDePasse": "…" }`.

- Réussie : `200` `{ "email": "parent@exemple.fr", "compteId": "…" }` (`compteId` : identifiant opaque du compte, gardé par le navigateur avec chaque série en attente pour ne jamais l'envoyer sous un autre compte) et en-tête `Set-Cookie: lmej_session=<identifiant>.<signature>; Path=/; Max-Age=2592000; HttpOnly; SameSite=Strict` (+ `Secure` dès que l'application est servie en HTTPS : `X-Forwarded-Proto: https` transmis par nginx depuis un relais HTTPS). La session (30 jours) est enregistrée côté serveur (collection `sessions`, index TTL) ; le cookie porte un identifiant aléatoire de 256 bits signé par HMAC-SHA256 avec `SESSION_SECRET`, la base n'en garde que l'empreinte SHA-256.
- E-mail inconnu **ou** mauvais mot de passe : `401` `{ "erreur": "E-mail ou mot de passe incorrect" }`, exactement identique (même durée de calcul : un hachage factice est comparé si l'e-mail est inconnu).
- Après **5 échecs en 15 minutes** pour un même couple e-mail + adresse IP : toute tentative (même juste) reçoit `429` `{ "erreur": "Trop de tentatives : réessayez plus tard" }` avec `Retry-After`. Compteur dans MongoDB (collection `tentatives`, clé = empreinte de l'e-mail et de l'adresse IP, index TTL) : il survit au redémarrage de l'API et repart 15 minutes après le premier échec ; une connexion réussie le remet à zéro.
- Corps sans `email` ou `motDePasse` texte : `400`.

### GET /api/session

Session en cours : `200` `{ "email": "parent@exemple.fr", "compteId": "…" }` ; sans session valide : `401`.

### DELETE /api/session

Déconnexion : la session est supprimée côté serveur et le cookie effacé (`Max-Age=0`) ; réponse `204`. L'ancien cookie, réutilisé ensuite, reçoit `401` sur toutes les routes.

## Profils d'enfants

Profils des enfants du compte connecté (gérés depuis « Mes enfants » du mode parent). Un profil = un **surnom** et un **avatar**, rien d'autre (ni nom réel, ni âge, ni photo ; tout autre champ envoyé est ignoré). Règles communes à l'interface et à l'API (`partage/enfants.js`) :

- `surnom` : de **1 à 20 caractères** (comptés un à un, accents compris), espaces de début et de fin retirés avant le contrôle et l'enregistrement, sans caractère de contrôle ; sinon `400` `{ "erreur": "Surnom invalide : de 1 à 20 caractères" }`.
- `avatarId` : un des avatars embarqués dans l'application (dessins SVG, aucun service externe) : `chat`, `chien`, `lapin`, `panda`, `renard`, `tortue`, `dauphin`, `licorne` ; sinon `400` `{ "erreur": "Avatar inconnu" }`.
- **6 profils au plus par compte** : le 7e reçoit `409` `{ "erreur": "Nombre maximal de profils atteint (6)", "code": "limite-profils" }` (limite garantie par la base même pour des créations simultanées).
- Sans session : `401` sur chaque route. Profil d'un autre compte : `403` `{ "erreur": "Ce profil appartient à un autre compte" }`. Profil inexistant : `404`. Identifiant illisible (pas un UUID v4) : `400`.

### GET /api/profils

`200` `{ "profils": [{ "id": "…", "surnom": "Lou", "avatarId": "chat" }], "max": 6 }` : profils du compte, du plus ancien au plus récent.

### POST /api/profils

Corps `{ "surnom": "Lou", "avatarId": "chat" }` → `201` `{ "id": "<UUID v4>", "surnom": "Lou", "avatarId": "chat" }`.

### PATCH /api/profils/{profilId}

Corps `{ "surnom"?: "…", "avatarId"?: "…" }` (au moins l'un des deux, sinon `400`) → `200` profil modifié.

### DELETE /api/profils/{profilId}

`204` : le profil **et toutes ses données** sont effacés de la base : progression (niveaux, séries, totaux, donc états des notions) dans `progressions`, album dans `albums`, réglages (opérations choisies, sons) dans `reglages`, puis le profil lui-même. Seuls les compteurs techniques de limites de requêtes (`limites`, sans donnée de jeu) s'effacent d'eux-mêmes à la fin de leur fenêtre.

## Limites de requêtes

Toutes les routes `/api/profils/…`, `/api/compte` et `/api/session` sont limitées par adresse IP ; les routes de profil aussi par profil (`server/src/limiteur.js`, fenêtre fixe alignée sur l'horloge) ; les compteurs sont tenus par MongoDB (collection `limites`) :

| Limite | Portée | Maximum |
| --- | --- | --- |
| `ip` | toutes les routes de profil, par adresse IP | 600 requêtes par minute |
| `profil` | toutes les routes d'un même profil (lectures comprises) | 120 requêtes par minute |
| `progression` | `PUT …/progression/{operation}`, par profil | 60 séries par 10 minutes |
| `album` | `PUT …/album/{autocollant}`, par profil | 30 autocollants par 10 minutes |

Au-delà : `429` `{ "erreur": "Trop de requêtes : réessayez plus tard" }` avec l'en-tête `Retry-After` (secondes). Le navigateur traite `429` comme un échec passager : l'envoi reste en file et repart plus tard, rien n'est perdu ni visible pour l'enfant. Un usage normal (une série de 5 calculs prend bien plus de 20 secondes) reste loin de ces limites. L'adresse IP retenue derrière nginx est la première adresse publique de `X-Forwarded-For` (relais du réseau privé de confiance). `GET /api/sante` n'est pas limitée. Les compteurs sont communs à toutes les instances de l'API branchées sur la même base (la limite ne se multiplie pas avec leur nombre) et survivent à leur redémarrage ; tant que la base n'est pas connectée (ou si elle échoue), chaque instance compte en mémoire, avec une part de la limite : maximum divisé par le nombre d'instances déclaré dans `INSTANCES_API` (défaut 1, arrondi vers le bas, au moins 1), si bien que le total de toutes les instances reste sous la limite commune pendant la coupure. Aucune requête n'est refusée faute de base.

## GET /api/sante

Indique si l'API fonctionne et si la base de données est joignable.

Réponse `200` :

```json
{ "statut": "ok", "base": "connectee" }
```

Le champ `base` vaut `connectee` ou `indisponible`. Ce point d'accès sert aussi au contrôle de santé du conteneur `api` (`node src/verifierSante.js`) : le service est déclaré prêt quand `statut` vaut `ok` et, si `MONGODB_URI` est défini, quand `base` vaut `connectee`.

## GET /api/profils/{profilId}/progression

Renvoie la progression d'un profil d'enfant du compte connecté (lecture du tableau de progression ; voir « Accès »). Une opération sans enregistrement est au niveau 1, sans série.

Les clés de `niveaux`, `series` et `totaux` sont les **notions** : les quatre opérations et `dizaines` (jeu « Dizaines et unités »). Ces listes (notions, opérations, identifiants des autocollants) sont définies une seule fois dans `partage/referentiel.js`, commun à l'interface et à l'API.

- `niveaux` : niveau atteint par notion (1 à 3).
- `series` : dernière série jouée par opération (`niveau` de la série, `bonnes` = calculs réussis du premier coup sur 5, `le` = date ISO où la série a été **jouée** (horloge du navigateur, même si elle a été envoyée en retard ; date de réception si absente ou dans le futur), indicative : le client ne la compare jamais à son horloge, il choisit la série d'après `totaux` et ses envois en attente), ou `null`.
- `totaux` : cumul de toutes les séries par opération, `{ bonnes, exercices }` (`bonnes` = calculs réussis du premier coup ; 5 calculs par série) ; sert au taux de bonnes réponses de l'espace parent.
L'état des notions (« Acquis », « À revoir », « À découvrir ») n'est pas renvoyé : l'interface le déduit de `series` (règle unique côté client).

La réponse ne concerne que ce profil : aucun classement, aucune donnée d'autres profils.

Réponse `200` :

```json
{
  "profilId": "3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b",
  "niveaux": { "addition": 2, "soustraction": 1, "multiplication": 1, "division": 3, "dizaines": 1 },
  "series": {
    "addition": { "niveau": 1, "bonnes": 4, "le": "2026-12-13T09:30:00.000Z" },
    "soustraction": null,
    "multiplication": null,
    "division": { "niveau": 3, "bonnes": 2, "le": "2026-12-12T17:05:00.000Z" },
    "dizaines": null
  },
  "totaux": {
    "addition": { "bonnes": 9, "exercices": 10 },
    "soustraction": { "bonnes": 0, "exercices": 0 },
    "multiplication": { "bonnes": 0, "exercices": 0 },
    "division": { "bonnes": 2, "exercices": 5 },
    "dizaines": { "bonnes": 0, "exercices": 0 }
  }
}
```

## PUT /api/profils/{profilId}/progression/{operation}

Enregistre le niveau atteint pour une notion (`addition`, `soustraction`, `multiplication`, `division` ou `dizaines`) et, facultativement, le bilan de la série qui vient d'être jouée. Le serveur **recalcule la règle de passage** : le niveau n'est relevé que si la série fournie compte au moins 4 bonnes réponses sur 5 et a été jouée au niveau déjà enregistré (pas au-dessus) ; il passe alors au niveau suivant (3 au plus), sans dépasser le `niveau` envoyé. Sans série, ou avec une série insuffisante, le niveau enregistré est conservé (réponse `200`, pas d'erreur). Un niveau ne baisse jamais. Profil d'enfant du compte obligatoire (voir « Accès »). La série fournie remplace la dernière série enregistrée et s'ajoute au cumul `totaux` (+ `bonnes`, + 5 calculs, + `cumul` éventuel). Pour un envoi regroupé (file du navigateur compactée), les séries réussies regroupées (`niveauxReussis`) sont rejouées dans l'ordre croissant avant la série elle-même : chacune justifie sa propre montée (par exemple 1 → 2 puis 2 → 3 en un seul envoi), toujours plafonnée par `niveau`.

Corps — `serie` facultatif :

- `niveau` entier 1–3, `bonnes` entier 0–5 ;
- `numero` (facultatif) : entier ≥ 1, croissant pour le profil (compteur du navigateur) ;
- `le` (facultatif) : date ISO où la série a été jouée ; une date dans le futur (plus de 5 minutes d'avance) est remplacée par la date de réception ;
- `cumul` (facultatif) : `{ bonnes, exercices }` de séries plus anciennes regroupées dans cet envoi quand la file du navigateur est pleine (`exercices` multiple de 5, 500 000 au plus, `bonnes` ≤ `exercices`) ;
- `niveauxReussis` (facultatif) : niveaux (entiers 1 à 3, 3 valeurs au plus) auxquels une série regroupée dans cet envoi a été réussie (≥ 4/5) ; ordre et doublons sans importance ;
- `id` (facultatif, anciens navigateurs) : UUID v4.

```json
{ "niveau": 2, "serie": { "niveau": 1, "bonnes": 4, "numero": 17, "le": "2026-12-13T09:30:00.000Z" } }
```

Anti-doublon : le serveur garde, par opération, le plus grand `numero` reçu ; une série renvoyée (même numéro ou plus petit, par exemple après une réponse perdue) n'est **jamais comptée deux fois**, quel que soit le nombre de séries reçues entre-temps (aucune limite). Seul son niveau est pris en compte (selon la même règle). Sans `numero`, l'`id` sert d'anti-doublon (100 derniers identifiants gardés par opération).

Réponse `200` (niveau conservé) :

```json
{ "profilId": "3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b", "operation": "addition", "niveau": 2 }
```

## GET /api/profils/{profilId}/reglages

Renvoie les opérations proposées à l'enfant et le réglage « Sons » (`sons` : `false` = le parent a coupé tous les sons de l'espace enfant) (réglages de l'espace parent). Sans réglage enregistré, toutes les opérations sont actives, les sons autorisés (`sons: true`), `version` vaut `0` et `le` vaut `null`. `version` est un compteur incrémenté par le serveur à chaque enregistrement : c'est lui (et non la date `le`, donnée à titre indicatif) qui sert à la synchronisation. Réglages propres à ce profil d'enfant (voir « Accès »).

Réponse `200` :

```json
{
  "profilId": "3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b",
  "operationsActives": ["addition", "division"],
  "sons": true,
  "version": 3,
  "le": "2026-12-13T09:30:00.000Z"
}
```

## PUT /api/profils/{profilId}/reglages

Enregistre les opérations actives et, si `sons` est présent, le réglage « Sons » (booléen ; autre valeur → `400` ; absent → réglage inchangé). La liste doit contenir **au moins une** des quatre opérations (`dizaines` n'en est pas une), sans doublon ; elle est renvoyée dans l'ordre addition, soustraction, multiplication, division, avec la nouvelle `version` et la date d'enregistrement (`le`).

Seul le profil visé est modifié : les autres enfants du compte gardent leurs réglages (voir « Accès »).

Corps :

```json
{ "operationsActives": ["division", "addition"], "sons": false }
```

Réponse `200` : même forme que la lecture.

## GET /api/profils/{profilId}/album

Album d'autocollants du profil d'enfant (espace enfant ; voir « Accès »). Autocollants absents = pas encore obtenus.

```json
{ "profilId": "3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b", "autocollants": { "soleil": 1, "licorne": 2 } }
```

Identifiants possibles (24) : `soleil`, `arc-en-ciel`, `etoile`, `lune`, `fusee`, `planete`, `chat`, `chien`, `lapin`, `panda`, `renard`, `tortue`, `papillon`, `coccinelle`, `poisson`, `dauphin`, `licorne`, `dinosaure`, `fleur`, `arbre`, `fraise`, `gateau`, `ballon`, `couronne`.

## PUT /api/profils/{profilId}/album/{autocollant}

Ajoute un exemplaire de l'autocollant gagné en fin de série (choisi par le navigateur, sans aucun score). Corps :

```json
{ "id": "6a1f0c2e-8b3d-4f5a-9c7e-1d2b3a4c5e6f" }
```

`id` (UUID v4, créé par le navigateur) identifie l'attribution : renvoyée deux fois, elle n'est **comptée qu'une fois** (100 derniers identifiants gardés). Réponse `200` : l'album complet, même forme que la lecture.

## POST /api/profils/{profilId}/rattachement

Rattache au profil d'enfant `profilId` (du compte connecté) les **anciens progrès d'un appareil** : progression, album et réglages rangés, avant les comptes, sous le profil anonyme de cet appareil et restés sous leur ancien identifiant (conflit de la migration ci-dessous). Appelée par l'espace parent de l'ancien appareil, qui garde l'identifiant et la clé de ce profil anonyme.

Corps : `{ "ancienProfil": "<UUID>", "cle": "<64 caractères hexadécimaux>" }`.

- Preuve : la clé de l'appareil. Elle est acceptée si l'identifiant en est dérivé (SHA-256 de `maths-en-jouant/profil:` + clé, au format UUID v4, règle de l'ancien client) ou si son empreinte SHA-256 est celle enregistrée par l'ancien serveur dans les réglages de l'ancien profil (`empreinteCleParent`, même après la migration : `profilIdOrigine`). L'identifiant seul ne suffit jamais.
- Fusion sans écrasement : par notion, niveau le plus haut, totaux additionnés, dernière série la plus récente (date de jeu) ; album : exemplaires additionnés ; réglages du profil gardés (ceux de l'ancien profil seulement s'il n'en a pas). Chaque ancien document est retiré atomiquement avant d'être fusionné : deux demandes simultanées ne comptent rien deux fois.
- Réponses : `200` `{ "profilId", "bilan": { "progressions": n, "albums": n, "reglages": n } }` ; `400` `{ "code": "invalide" }` (identifiant ou clé illisible) ; `403` `{ "code": "preuve-refusee" }` (ou profil hors du compte) ; `404` `{ "code": "aucune-donnee" }` (rien à rattacher, déjà fait ou rattaché par la migration) ; `409` `{ "code": "profil-actuel" }` (identifiant d'un profil d'enfant actuel, jamais touché) ; chaque réponse d'erreur porte aussi `erreur`.
- Sans clé (appareil d'une très ancienne version, ou stockage vidé) : aucune route ne rattache. L'espace parent affiche le code de l'ancien profil ; l'exploitant rattache depuis le serveur (`node src/anciensProgres.js`, voir « Anciens progrès d'un appareil sans clé » dans [02-installation.md](02-installation.md)).

## Erreurs

| Code | Cas |
| --- | --- |
| `400` | e-mail invalide ou mot de passe de moins de 8 caractères (création de compte), identifiant de profil qui n'est pas un UUID v4, opération inconnue, niveau absent ou différent d'un entier de 1 à 3, `serie` mal formée (`id` qui n'est pas un UUID v4, `numero`, `le`, `cumul` ou `niveauxReussis` illisibles), `operationsActives` vide, inconnue ou en double, autocollant inconnu ou `id` d'attribution qui n'est pas un UUID v4, corps JSON illisible |
| `401` | session du compte parent absente, falsifiée, expirée ou fermée (toutes les routes sauf santé, création de compte et connexion) ; connexion refusée (« E-mail ou mot de passe incorrect ») |
| `403` | profil d'enfant d'un autre compte, ou inexistant, sur une route de données (progression, réglages, album) ; profil d'un autre compte sur `PATCH`/`DELETE /api/profils/{profilId}` |
| `404` | route inconnue sous `/api` |
| `409` | 7e profil d'enfant refusé (`code` `limite-profils` : 6 profils au plus par compte) |
| `429` | trop de requêtes (voir « Limites de requêtes ») ou 5 connexions manquées en 15 minutes (même e-mail et même adresse IP) ; en-tête `Retry-After` |
| `500` | erreur interne (sans détail technique) |
| `503` | base de données pas encore connectée (compte, session, progression, réglages, album) |

Toutes les erreurs ont la forme :

```json
{ "erreur": "Ressource introuvable" }
```

## Migration des données sans profil

Les données enregistrées avant les profils d'enfants (identifiant de profil anonyme) sont rattachées **une seule fois** au **premier profil créé par le premier compte** de l'installation (`server/src/migration.js`) : collections `progressions`, `albums`, `reglages` ; chaque document déplacé garde son ancien identifiant dans `profilIdOrigine`. Rien n'est effacé : le nombre de documents est identique avant et après. Si plusieurs anciens profils ont la même notion (ou un album, des réglages), le plus récent est rattaché, les autres restent sous leur ancien identifiant : le parent les rattache ensuite depuis l'ancien appareil (voir « POST /api/profils/{profilId}/rattachement »). Un marqueur (collection `migrations`, `_id` `donnees-sans-profil`) rend la migration sans effet si elle est rejouée.

Elle se lance d'elle-même au démarrage de l'API et après chaque création de profil (tant qu'aucun profil n'existe, elle attend). Lancement manuel : `node src/migrer.js` (dans le conteneur `api`) ; codes de sortie 0 (faite ou déjà faite), 2 (en attente d'un premier profil), 1 (échec).
