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

Renvoie le niveau atteint pour chaque opération par un profil anonyme. `profilId` est un UUID v4 généré par le navigateur. Une opération sans enregistrement est au niveau 1.

Réponse `200` :

```json
{
  "profilId": "3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b",
  "niveaux": { "addition": 2, "soustraction": 1, "multiplication": 1, "division": 3 }
}
```

## PUT /api/profils/{profilId}/progression/{operation}

Enregistre le niveau atteint pour une opération (`addition`, `soustraction`, `multiplication`, `division`). Le niveau conservé est le plus haut connu : un niveau inférieur à celui déjà enregistré est ignoré.

Corps :

```json
{ "niveau": 2 }
```

Réponse `200` (niveau conservé) :

```json
{ "profilId": "3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b", "operation": "addition", "niveau": 2 }
```

## Erreurs

| Code | Cas |
| --- | --- |
| `400` | identifiant de profil qui n'est pas un UUID v4, opération inconnue, niveau absent ou différent d'un entier de 1 à 3, corps JSON illisible |
| `404` | route inconnue sous `/api` |
| `500` | erreur interne (sans détail technique) |
| `503` | base de données pas encore connectée (routes de progression) |

Toutes les erreurs ont la forme :

```json
{ "erreur": "Ressource introuvable" }
```
