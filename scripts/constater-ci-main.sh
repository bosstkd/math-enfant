#!/usr/bin/env bash
# Constate sur GitHub Actions que les jobs requis du workflow « CI » (défaut : « tests » et « secrets ») sont au vert
# pour le sommet de main. Lancé automatiquement après chaque run de CI sur main (workflow « constat-ci.yml »),
# et à titre informatif par devpilot-verify.sh. Lecture seule : API REST GitHub (dépôt public lisible sans jeton).
# Usage : ./scripts/constater-ci-main.sh [propriétaire/dépôt] [branche]   (défaut : remote origin, main)
# Variables (facultatives) :
#   SHA_ATTENDU      commit à constater (défaut : sommet de la branche lu sur GitHub) ;
#   JOBS_REQUIS      noms des jobs exigés au vert, séparés par des espaces (défaut : « tests secrets ») ;
#   GH_TOKEN / GITHUB_TOKEN  jeton de lecture (passé à curl par l'entrée standard, jamais en argument ni affiché) ;
#   FICHIER_CONSTAT  fichier Markdown où écrire le constat (aussi ajouté à GITHUB_STEP_SUMMARY en CI) ;
#   API_GITHUB       adresse de l'API (défaut https://api.github.com).
# Job requis rouge : ses annotations d'échec (« ::error:: » émises par les scripts : tests en échec, service en panne…)
# sont relues et affichées comme causes — lisibles sans jeton, contrairement aux journaux complets des jobs.
# Codes : 0 = jobs requis verts ; 1 = un job requis rouge, annulé ou absent ; 2 = pas encore constatable
#         (aucun run de CI pour ce commit, ou run en cours) ; 3 = API GitHub injoignable ou réponse illisible.
set -euo pipefail

depot=${1:-}
branche=${2:-main}
api_github=${API_GITHUB:-https://api.github.com}
read -r -a jobs_requis <<<"${JOBS_REQUIS:-tests secrets}"
jeton=${GH_TOKEN:-${GITHUB_TOKEN:-}}

if [ -z "$depot" ]; then
  origine=$(git remote get-url origin 2>/dev/null || true)
  depot=$(sed -E 's#^(https://([^/@]*@)?github\.com/|git@github\.com:|ssh://git@github\.com/)##; s#\.git$##; s#/$##' <<<"$origine")
fi
if ! [[ "$depot" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]]; then
  echo "Dépôt GitHub non reconnu : « $depot » (attendu : propriétaire/dépôt)." >&2
  exit 3
fi

annoncer() { # niveau (error|warning|notice), message
  if [ "${GITHUB_ACTIONS:-}" = true ]; then echo "::$1 title=CI de $branche::$2"; fi
}

api() { # chemin relatif de l'API → JSON sur la sortie
  local entete=""
  [ -n "$jeton" ] && entete="header = \"Authorization: Bearer $jeton\""
  printf '%s\n' "$entete" | curl -fsSL --retry 2 -m 30 -K - -H "Accept: application/vnd.github+json" "$api_github/$1"
}

# Lecture JSON par Node (déjà requis par le projet) : expression JS appliquée à l'objet `j` lu sur l'entrée standard.
json() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);const r=('"$1"');process.stdout.write(String(r??""))})'; }

injoignable() {
  echo "API GitHub injoignable ou réponse illisible ($1) : CI de $depot@$branche non constatée." >&2
  annoncer warning "API GitHub injoignable ($1)"
  exit 3
}

sha=${SHA_ATTENDU:-}
if [ -z "$sha" ]; then
  sha=$(api "repos/$depot/branches/$branche" | json 'j.commit.sha') || injoignable "branche $branche"
fi
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || injoignable "commit « $sha »"
court=${sha:0:7}

# Dernier run du workflow CI déclenché par un envoi (push) de ce commit sur la branche.
run=$(api "repos/$depot/actions/workflows/ci.yml/runs?branch=$branche&head_sha=$sha&event=push&per_page=20" \
  | json 'JSON.stringify((j.workflow_runs||[]).filter(r=>r.head_sha==="'"$sha"'").sort((a,b)=>b.run_attempt-a.run_attempt||b.id-a.id)[0]||null)') \
  || injoignable "runs de CI"
if [ "$run" = null ]; then
  echo "Pas encore constatable : aucun run de CI pour $depot@$branche ($court) — commit non encore poussé, ou run en file." >&2
  annoncer warning "aucun run de CI pour $court"
  exit 2
fi
id=$(json 'j.id' <<<"$run")
numero=$(json 'j.run_number' <<<"$run")
lien=$(json 'j.html_url' <<<"$run")

# Jobs du run (dernière tentative) : « nom<TAB>statut<TAB>conclusion » par ligne.
jobs=$(api "repos/$depot/actions/runs/$id/jobs?filter=latest&per_page=100" \
  | json '(j.jobs||[]).map(x=>[x.name,x.status,x.conclusion||"-",x.id].join("\t")).join("\n")') || injoignable "jobs du run $id"

# Causes d'un job en échec : ses annotations de niveau « failure », hors message générique du runner (10 au plus).
causes_job() { # identifiant du job
  api "repos/$depot/check-runs/$1/annotations?per_page=50" 2>/dev/null \
    | json '(Array.isArray(j)?j:[]).filter(a=>a.annotation_level==="failure"&&!/^Process completed with exit code/.test(a.message)).slice(0,10).map(a=>((a.title?a.title+" : ":"")+a.message).split("\n").slice(0,4).join(" / ")).join("\n")' \
    || true
}

code=0
lignes=()
causes=()
for nom in "${jobs_requis[@]}"; do
  ligne=$(awk -F '\t' -v n="$nom" '$1 == n { print; exit }' <<<"$jobs")
  if [ -z "$ligne" ]; then
    etat="absent"
    code=1
  else
    statut=$(cut -f2 <<<"$ligne")
    conclusion=$(cut -f3 <<<"$ligne")
    if [ "$statut" != completed ]; then
      etat="en cours ($statut)"
      [ "$code" = 0 ] && code=2
    else
      etat=$conclusion
      [ "$conclusion" = success ] || code=1
      if [ "$conclusion" = failure ]; then
        while IFS= read -r cause || [ -n "$cause" ]; do
          [ -n "$cause" ] && causes+=("$nom : $cause")
        done < <(causes_job "$(cut -f4 <<<"$ligne")")
      fi
    fi
  fi
  lignes+=("$nom : $etat")
done

for l in "${lignes[@]}"; do echo "  $l"; done
for c in ${causes[@]+"${causes[@]}"}; do echo "    cause — $c"; done
case "$code" in
  0) resume="OK : CI verte constatée sur $branche ($court, run n°$numero) : ${jobs_requis[*]} au vert. $lien" ;;
  1) resume="ÉCHEC : CI rouge sur $branche ($court, run n°$numero) : $(printf '%s ; ' "${lignes[@]}" | sed 's/ ; $//'). $lien" ;;
  2) resume="Pas encore constatable : run n°$numero en cours sur $branche ($court). $lien" ;;
esac

if [ -n "${FICHIER_CONSTAT:-}${GITHUB_STEP_SUMMARY:-}" ]; then
  rapport=$(
    echo "## Constat de la CI sur $branche"
    echo
    echo "Commit \`$sha\`, run n°$numero : $lien"
    echo
    echo "| Job | État |"
    echo "| --- | --- |"
    for l in "${lignes[@]}"; do echo "| ${l%% : *} | ${l#* : } |"; done
    echo
    if [ ${#causes[@]} -gt 0 ]; then
      echo "Causes relevées (annotations des jobs en échec) :"
      echo
      for c in "${causes[@]}"; do echo "- $c"; done
      echo
    fi
    echo "$resume"
  )
  [ -n "${FICHIER_CONSTAT:-}" ] && printf '%s\n' "$rapport" >"$FICHIER_CONSTAT"
  [ -n "${GITHUB_STEP_SUMMARY:-}" ] && printf '%s\n' "$rapport" >>"$GITHUB_STEP_SUMMARY"
fi

if [ "$code" = 0 ]; then
  echo "$resume"
  annoncer notice "$resume"
else
  echo "$resume" >&2
  if [ "$code" = 1 ]; then annoncer error "$resume"; else annoncer warning "$resume"; fi
fi
exit "$code"
