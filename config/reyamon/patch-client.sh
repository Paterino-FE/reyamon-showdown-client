#!/usr/bin/env bash
# ReyaMon Showdown – eigene Anpassungen am Showdown-Client (klassischer Client, src/oldclient).
# Idempotent: kann nach jedem `git pull` erneut laufen. Danach: deploy-client.sh
#
# 1) Client läuft unter /spiel/ statt / (Portal liegt auf /):
#    - Backbone-Router bekommt root = Config.clientRoot
#    - interne Links (/spiel/battle-…) → Raum-ID ohne Präfix
# 2) Frame-Schutz: Einbetten nur noch im eigenen Portal (gleiche Origin) erlaubt.
#
# Lizenz: Client ist AGPL-3.0 → geänderter Quelltext muss für Nutzer erreichbar sein.
set -euo pipefail
# Optional: Pfad zum Client-Repo (Standard: Server-Checkout)
cd "${1:-/opt/showdown/pokemon-showdown-client}/play.pokemonshowdown.com"

CJS=src/oldclient/client.js
IDX=index-old.html

# 1a) Backbone root
if ! grep -q "root: Config.clientRoot" "$CJS"; then
	sed -i "s|Backbone.history.start({ pushState: !Config.testclient });|Backbone.history.start({ pushState: !Config.testclient, root: Config.clientRoot \|\| '/' });|" "$CJS"
	sed -i "s|Backbone.history.start({ pushState: useHistory });|Backbone.history.start({ pushState: useHistory, root: Config.clientRoot \|\| '/' });|" "$CJS"
fi

# 1b) Link-Abfang: Präfix /spiel/ entfernen
if ! grep -q "REYAMON clientRoot" "$CJS"; then
	sed -i "s|var target = this.pathname.substr(1);|var target = this.pathname.substr(1); /* REYAMON clientRoot */ var reyaRoot = (Config.clientRoot \|\| '/').slice(1); if (reyaRoot \&\& target.indexOf(reyaRoot) === 0) target = target.slice(reyaRoot.length);|" "$CJS"
fi

# 2) Frame-Schutz: gleiche Origin erlauben
if ! grep -q "REYAMON sameorigin" "$IDX"; then
	sed -i "s|if (self === top) {|if (self === top \|\| (function () { try { return top.location.origin === location.origin; } catch (e) { return false; } })()) { /* REYAMON sameorigin */|" "$IDX"
fi

# 3) Branding: Tab-Titel
if ! grep -q "<title>ReyaMon Showdown" "$IDX"; then
	sed -i "s|<title>Showdown!</title>|<title>ReyaMon Showdown – Battle</title>|" "$IDX"
fi

echo "Prüfung:"
grep -c "<title>ReyaMon Showdown" "$IDX" | sed 's/^/  Titel:         /'
grep -c "root: Config.clientRoot" "$CJS" | sed 's/^/  Backbone root: /'
grep -c "REYAMON clientRoot" "$CJS" | sed 's/^/  Link-Präfix:   /'
grep -c "REYAMON sameorigin" "$IDX" | sed 's/^/  Frame-Schutz:  /'
