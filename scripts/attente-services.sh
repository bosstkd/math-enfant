# shellcheck shell=bash
# shellcheck disable=SC2154 # dc, SERVICES, DELAI_SANTE, PAUSE_SANTE, sortie et pid_up : fournis par l'appelant.
# Attente de la santé des services Compose et message du service en panne (#207/#208), partagés par
# scripts/demarrer-dev.sh et demarrer-app.sh (à « sourcer », jamais exécuter seul).
# L'appelant définit : dc (docker compose -p <projet> -f <fichier>…), SERVICES (tableau), DELAI_SANTE, PAUSE_SANTE,
# sortie (fichier temporaire recevant la sortie de « up »), pid_up (PID du « up -d » lancé en arrière-plan, ou vide).
# Crochet facultatif : avant_echec_service <service> <cause> (appelé avant la sortie en échec ; peut sortir avec son propre code).

# Premier service non sain : nommé, ses journaux affichés, code 1.
echec_service() {
  echo "ÉCHEC : Le service $1 n'est pas en bonne santé ($2)." >&2
  dc logs --no-color --tail 50 "$1" >&2 || true
  if declare -F avant_echec_service >/dev/null; then avant_echec_service "$1" "$2"; fi
  exit 1
}

# « <santé> <état> » du premier conteneur du service, « absent » s'il n'existe pas.
etat_service() {
  local id
  id=$(dc ps -a -q "$1" 2>/dev/null | head -n 1) || true
  if [ -z "$id" ]; then echo absent; return; fi
  docker inspect --format '{{.State.Health.Status}} {{.State.Status}}' "$id" 2>/dev/null || echo "inconnu inconnu"
}

# Attend que chaque service de SERVICES soit « healthy running » (DELAI_SANTE s au plus, essai toutes les
# PAUSE_SANTE s) ; unhealthy/arrêté/redémarrage → échec immédiat ; « up » en échec ou délai → premier non sain.
attendre_services() {
  local fin=$((SECONDS + DELAI_SANTE)) tous attendu etat_attendu etat service code_up
  while :; do
    tous=1 attendu='' etat_attendu=''
    for service in "${SERVICES[@]}"; do
      etat=$(etat_service "$service")
      case "$etat" in
        "healthy running") ;;
        unhealthy\ * | *\ exited | *\ dead | *\ restarting) echec_service "$service" "santé et état : $etat" ;;
        *) tous=0; [ -n "$attendu" ] || { attendu=$service; etat_attendu=$etat; } ;;
      esac
    done
    [ "$tous" = 1 ] && break
    if [ -n "$pid_up" ] && ! kill -0 "$pid_up" 2>/dev/null; then
      code_up=0
      wait "$pid_up" || code_up=$?
      pid_up=
      if [ "$code_up" != 0 ]; then
        cat "$sortie" >&2
        echec_service "$attendu" "docker compose up a échoué (code $code_up), santé et état : $etat_attendu"
      fi
    fi
    # -le : SECONDS est entier, « -lt » pouvait déclarer le délai dépassé après quelques millisecondes seulement.
    [ "$SECONDS" -le "$fin" ] || echec_service "$attendu" "toujours « $etat_attendu » après $DELAI_SANTE s"
    sleep "$PAUSE_SANTE"
  done
  if [ -n "$pid_up" ]; then wait "$pid_up" 2>/dev/null; pid_up=; fi
}
