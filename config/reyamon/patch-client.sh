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
# Optional: $1 = Pfad zum Client-Repo (Standard: Server-Checkout)
#           $2 = Ordner mit den Theme-Dateien (Standard: Ordner dieses Skripts;
#                auf dem Server /opt/showdown/tools, lokal infra/client)
THEME_DIR="${2:-${RM_THEME_DIR:-$(cd "$(dirname "$0")" && pwd)}}"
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

# 2b) clean-cookies.php: PS bindet ein PHP-Skript als <script> ein. Ohne PHP liefert der Server den Quelltext
#     → „SyntaxError: Unexpected token '<'“ im Client. Zeile entfernen (Cookies räumt bei uns nichts auf).
if grep -q "clean-cookies.php" "$IDX"; then
	sed -i '/clean-cookies\.php/d' "$IDX"
fi

# 3) Branding: Tab-Titel
if ! grep -q "<title>ReyaMon Showdown" "$IDX"; then
	sed -i "s|<title>Showdown!</title>|<title>ReyaMon Showdown – Battle</title>|" "$IDX"
fi

# 3b) Teambuilder: Werte-Balken bei eigenen Little-Cup-Formaten (ID enthält "littlecup", endet aber
#     nicht auf "lc") auf Level-5-Maßstab rechnen – sonst sind die Balken nur 1–2 px breit.
TBJS=src/oldclient/client-teambuilder.js
if ! grep -q "REYAMON littlecup" "$TBJS"; then
	sed -i "s|var isLC = baseFormat.startsWith('lc') \|\| baseFormat.endsWith('lc');|var isLC = baseFormat.startsWith('lc') \|\| baseFormat.endsWith('lc') \|\| baseFormat.includes('littlecup'); /* REYAMON littlecup */|" "$TBJS"
fi

# 4) ReyaMon-Theme: Dateien nach style/reyamon/ kopieren und (einmalig) in index-old.html einbinden.
#    Reihenfolge: reyamon-theme.css → theme-battle.css → theme-teambuilder.css (+ JS).
#    Fehlende Dateien werden übersprungen; beim nächsten Lauf (wenn vorhanden) nachgetragen.
#    Der Build (node build) cachebustet die URLs; deploy-client.sh liefert style/ mit aus.
mkdir -p style/reyamon
ANCHOR='font-awesome.css?" />'
LAST="$ANCHOR"
for f in reyamon-theme.css theme-battle.css theme-teambuilder.css; do
	[ -f "$THEME_DIR/$f" ] || { echo "  (Theme $f fehlt – übersprungen)"; continue; }
	cp "$THEME_DIR/$f" "style/reyamon/$f"
	TAG="<link rel=\"stylesheet\" href=\"//play.pokemonshowdown.com/style/reyamon/$f?\" />"
	if ! grep -qF "style/reyamon/$f" "$IDX"; then
		# direkt hinter die zuletzt eingefügte Theme-Zeile (bzw. font-awesome) setzen → Reihenfolge bleibt
		awk -v anchor="$LAST" -v tag="$TAG" '{ print } index($0, anchor) && !done { print tag; done = 1 }' "$IDX" > "$IDX.tmp" && mv "$IDX.tmp" "$IDX"
	fi
	LAST="style/reyamon/$f?\" />"
done
for f in reyamon-client.js theme-teambuilder.js reyamon-teamsync.js; do
	[ -f "$THEME_DIR/$f" ] || continue
	cp "$THEME_DIR/$f" "style/reyamon/$f"
	if ! grep -qF "style/reyamon/$f" "$IDX"; then
		TAG="<script src=\"//play.pokemonshowdown.com/style/reyamon/$f?\"></script>"
		# ans Dateiende (index-old.html hat kein </body>; dort stehen alle Client-Skripte)
		printf '%s\n' "$TAG" >> "$IDX"
	fi
done

echo "Prüfung:"
grep -c "style/reyamon/" "$IDX" | sed 's/^/  Theme-Dateien: /'
grep -c "<title>ReyaMon Showdown" "$IDX" | sed 's/^/  Titel:         /'
grep -c "root: Config.clientRoot" "$CJS" | sed 's/^/  Backbone root: /'
grep -c "REYAMON clientRoot" "$CJS" | sed 's/^/  Link-Präfix:   /'
grep -c "REYAMON sameorigin" "$IDX" | sed 's/^/  Frame-Schutz:  /'
grep -c "REYAMON littlecup" "$TBJS" | sed 's/^/  LC-Balken:     /'
