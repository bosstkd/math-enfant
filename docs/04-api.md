# API

L'API est exposée sous le chemin `/api`. Depuis l'interface, elle est appelée par des chemins relatifs, via le service web qui la relaie.

## GET /api/sante

Indique si l'API fonctionne et si la base de données est joignable.

Réponse `200` :

```json
{ "statut": "ok", "base": "connectee" }
```

Le champ `base` vaut `connectee` ou `indisponible`.

## GET /api/profils/{profilId}/progression

Renvoie la progression d'un profil anonyme (lecture du tableau de progression). `profilId` est un UUID v4 généré par le navigateur. Une opération sans enregistrement est au niveau 1, sans série.

- `niveaux` : niveau atteint par opération (1 à 3).
- `series` : dernière série jouée par opération (`niveau` de la série, `bonnes` = calculs réussis du premier coup sur 5, `le` = date ISO), ou `null`.
- `notions` : état de chaque notion, `acquise` (dernière série ≥ 4 sur 5), `a-revoir` (moins de 4 sur 5) ou `a-decouvrir` (aucune série).

La réponse ne concerne que ce profil : aucun classement, aucune donnée d'autres profils.

Réponse `200` :

```json
{
  "profilId": "3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b",
  "niveaux": { "addition": 2, "soustraction": 1, "multiplication": 1, "division": 3 },
  "series": {
    "addition": { "niveau": 1, "bonnes": 4, "le": "2026-12-13T09:30:00.000Z" },
    "soustraction": null,
    "multiplication": null,
    "division": { "niveau": 3, "bonnes": 2, "le": "2026-12-12T17:05:00.000Z" }
  },
  "notions": { "addition": "acquise", "soustraction": "a-decouvrir", "multiplication": "a-decouvrir", "division": "a-revoir" }
}
```

## PUT /api/profils/{profilId}/progression/{operation}

Enregistre le niveau atteint pour une opération (`addition`, `soustraction`, `multiplication`, `division`) et, facultativement, le bilan de la série qui vient d'être jouée. Le niveau conservé est le plus haut connu : un niveau inférieur à celui déjà enregistré est ignoré. La série fournie remplace la dernière série enregistrée (datée par le serveur).

Corps (`serie` facultatif : `niveau` entier 1–3, `bonnes` entier 0–5) :

```json
{ "niveau": 2, "serie": { "niveau": 1, "bonnes": 4 } }
```

Réponse `200` (niveau conservé) :

```json
{ "profilId": "3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b", "operation": "addition", "niveau": 2 }
```

## Erreurs

| Code | Cas |
| --- | --- |
| `400` | identifiant de profil qui n'est pas un UUID v4, opération inconnue, niveau absent ou différent d'un entier de 1 à 3, `serie` mal formée, corps JSON illisible |
| `404` | route inconnue sous `/api` |
| `500` | erreur interne (sans détail technique) |
| `503` | base de données pas encore connectée (routes de progression) |

Toutes les erreurs ont la forme :

```json
{ "erreur": "Ressource introuvable" }
```
