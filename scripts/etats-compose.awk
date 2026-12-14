# Lecture de « docker compose ps --all --format json » par un vrai analyseur JSON (awk POSIX : mawk, gawk, busybox).
# Entrée : un objet JSON par conteneur (Compose ≥ 2.21, NDJSON) ou un tableau JSON d'objets (versions antérieures),
# espaces et retours à la ligne libres.
# Sortie : une ligne « service<TAB>état<TAB>code<TAB>santé » par conteneur, « - » pour une valeur absente ou vide.
# Seules les clés du PREMIER niveau de chaque objet comptent : la grammaire JSON complète est suivie (chaînes avec
# échappements \" \\ \/ \b \f \n \r \t \uXXXX, nombres, true/false/null, objets et tableaux imbriqués), si bien qu'une
# chaîne contenant « "State":"running" » ou un objet imbriqué (Publishers…) ne peut jamais fausser la lecture.
# JSON invalide : les objets complets déjà lus sont gardés, la lecture s'arrête (code 0 ; les services manquants
# seront signalés « absent » par diagnostic-conteneurs.sh).
# Usage : awk -f scripts/etats-compose.awk < ps.json

{ texte = texte $0 "\n" }

function blancs() {
  while (p <= n && index(" \t\r\n", substr(s, p, 1)) > 0) p++
}

# Chaîne JSON commençant en p (sur le guillemet ouvrant) ; renvoie son contenu déséchappé.
function chaine(   r, c, e) {
  p++
  r = ""
  while (p <= n) {
    c = substr(s, p, 1)
    if (c == "\"") { p++; return r }
    if (c == "\\") {
      e = substr(s, p + 1, 1)
      p += 2
      if (e == "\"" || e == "\\" || e == "/") r = r e
      else if (e == "n" || e == "r" || e == "t" || e == "b" || e == "f") r = r " "
      else if (e == "u" && substr(s, p, 4) ~ /^[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]$/) { r = r "\\u" substr(s, p, 4); p += 4 }
      else { erreur = 1; return r }
      continue
    }
    r = r c
    p++
  }
  erreur = 1
  return r
}

# Nombre ou littéral (true, false, null) commençant en p.
function litteral(   debut, c, r) {
  debut = p
  while (p <= n) {
    c = substr(s, p, 1)
    if (index("+-.0123456789eEtruefalsn", c) == 0) break
    p++
  }
  r = substr(s, debut, p - debut)
  if (r == "null") return ""
  if (r == "true" || r == "false" || r ~ /^-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][-+]?[0-9]+)?$/) return r
  erreur = 1
  return ""
}

# Valeur quelconque ; « scalaire » = 1 si chaîne, nombre ou littéral (seuls retenus au premier niveau).
function valeur(niveau,   c, v) {
  blancs()
  c = substr(s, p, 1)
  if (c == "\"") { v = chaine(); scalaire = 1; return v }
  if (c == "{") { objet(niveau + 1); scalaire = 0; return "" }
  if (c == "[") { tableau(niveau + 1); scalaire = 0; return "" }
  v = litteral()
  scalaire = 1
  return v
}

function tableau(niveau,   c) {
  p++
  blancs()
  if (substr(s, p, 1) == "]") { p++; return }
  while (!erreur) {
    valeur(niveau)
    if (erreur) return
    blancs()
    c = substr(s, p, 1)
    if (c == ",") { p++; continue }
    if (c == "]") { p++; return }
    erreur = 1
  }
}

# Objet commençant en p ; au niveau 1 (conteneur), ses clés scalaires sont rangées dans champ[].
function objet(niveau,   c, cle, v) {
  p++
  if (niveau == 1) split("", champ)
  blancs()
  if (substr(s, p, 1) == "}") { p++; return }
  while (!erreur) {
    blancs()
    if (substr(s, p, 1) != "\"") { erreur = 1; return }
    cle = chaine()
    if (erreur) return
    blancs()
    if (substr(s, p, 1) != ":") { erreur = 1; return }
    p++
    v = valeur(niveau)
    if (erreur) return
    if (niveau == 1 && scalaire) champ[cle] = v
    blancs()
    c = substr(s, p, 1)
    if (c == ",") { p++; continue }
    if (c == "}") { p++; return }
    erreur = 1
  }
}

function lu(cle,   v) {
  if (!(cle in champ)) return "-"
  v = champ[cle]
  gsub(/[\t\r\n]/, " ", v)
  return v == "" ? "-" : v
}

# Objet de premier niveau (conteneur) : lu puis écrit s'il est complet.
function conteneur() {
  objet(1)
  if (!erreur) printf "%s\t%s\t%s\t%s\n", lu("Service"), lu("State"), lu("ExitCode"), lu("Health")
}

END {
  s = texte
  n = length(s)
  p = 1
  erreur = 0
  while (!erreur) {
    blancs()
    if (p > n) break
    c = substr(s, p, 1)
    if (c == "{") { conteneur(); continue }
    if (c != "[") { erreur = 1; break }
    p++
    blancs()
    if (substr(s, p, 1) == "]") { p++; continue }
    while (!erreur) {
      blancs()
      if (substr(s, p, 1) == "{") conteneur(); else valeur(1)
      if (erreur) break
      blancs()
      c = substr(s, p, 1)
      if (c == ",") { p++; continue }
      if (c == "]") { p++; break }
      erreur = 1
    }
  }
}
