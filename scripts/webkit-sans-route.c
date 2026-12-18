/*
 * Story #299 — hôte sans route par défaut, comme le conteneur des tests (réseau Docker « internal: true ») :
 * le moniteur réseau netlink de GLib y annonce le réseau indisponible, donc WebKit (Linux) garde navigator.onLine
 * à faux et n'émet jamais « online ». Chargée par LD_PRELOAD (scripts/reproduire-webkit-sans-route.mjs), cette
 * bibliothèque reproduit cette réponse pour le seul moniteur netlink ; les autres (ex. « base », imposé par
 * RESEAU_NAVIGATEURS de client/playwright.config.js) gardent leur réponse réelle.
 */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <string.h>

typedef int gboolean;
extern const char *g_type_name_from_instance(void *instance);

gboolean g_network_monitor_get_network_available(void *moniteur) {
  const char *type = g_type_name_from_instance(moniteur);
  if (type && strstr(type, "Netlink")) return 0;
  gboolean (*reel)(void *) = (gboolean (*)(void *))dlsym(RTLD_NEXT, "g_network_monitor_get_network_available");
  return reel ? reel(moniteur) : 1;
}
