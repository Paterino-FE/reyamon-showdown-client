/* ReyaMon Showdown – kleine Client-Anpassungen (wird von patch-client.sh ans Ende von index-old.html gehängt).
 * - Im Portal eingebettet (iframe, gleiche Origin) → <html class="rm-embedded"> für schlankeres Theme-CSS.
 * - Lobby/Rooms/Staff nicht als Tabs öffnen (Lobby-Funktion wird nicht genutzt).
 * - Eingebettet: großes Spielfeld (BattleRoom.updateLayout ersetzt, siehe bigLayout).
 */
(function () {
	var embedded = false;
	try { embedded = window.top !== window.self && window.top.location.origin === location.origin; } catch (e) {}
	if (embedded) document.documentElement.classList.add('rm-embedded');

	function tidy() {
		if (!window.app || !app.rooms) return setTimeout(tidy, 300);
		['rooms', 'lobby', 'staff'].forEach(function (id) {
			if (app.rooms[id] && app.curRoom && app.curRoom.id !== id) app.removeRoom(id, true);
		});
	}
	setTimeout(tidy, 2500);

	/* Teambuilder-Suche für eigene ReyaMon-Formate: Der Client kennt deren Regeln nicht und rät sie aus der Format-ID
	 * (z. B. „gen9reyamon…“ → normales Gen 9 statt National Dex Doubles). Das Portal liefert je Format das Basisformat,
	 * die erlaubten Pokémon und gebannte Items/Attacken/Fähigkeiten (berechnet mit dem echten PS-Validator).
	 * Die Suche läuft dann mit dem Basisformat und wird zusätzlich nach diesen Regeln gefiltert. */
	function teambuilderRules() {
		if (!window.DexSearch || !window.BattlePokemonSearch || !window.BattleItemSearch || !window.BattleMoveSearch || !window.BattleAbilitySearch) {
			return setTimeout(teambuilderRules, 500);
		}
		if (DexSearch.prototype.__rmRules) return;
		DexSearch.prototype.__rmRules = true;
		var RULES = {};
		function load() {
			fetch('/portal-api/formats/client-rules', { credentials: 'same-origin' })
				.then(function (r) { return r.ok ? r.json() : null; })
				.then(function (j) { if (j && typeof j === 'object' && !j.error) { RULES = j; applyLevels(); } })
				.catch(function () {});
		}
		/* Festes Level (Regel „Adjust Level“, z. B. Little Cup = 5): neue Pokémon bekommen es, das Feld ist gesperrt,
		 * bestehende Sets werden beim Anzeigen angepasst (sonst stimmen die angezeigten Werte nicht). */
		function levelOf(format) { var r = RULES[String(format || '').split('@@@')[0]]; return r && r.level ? r.level : 0; }
		function applyLevels() {
			if (!window.BattleFormats) return;
			for (var id in RULES) if (RULES[id].level && BattleFormats[id]) BattleFormats[id].teambuilderLevel = RULES[id].level;
		}
		setInterval(applyLevels, 3000);
		function patchTeambuilder() {
			if (!window.TeambuilderRoom) return setTimeout(patchTeambuilder, 500);
			var T = TeambuilderRoom.prototype;
			if (T.__rmLevel) return;
			T.__rmLevel = true;
			function enforce(room) {
				var L = room.curTeam && levelOf(room.curTeam.format);
				if (!L) return false;
				var changed = false;
				(room.curSetList || []).forEach(function (set) { if (set && set.species && set.level !== L) { set.level = L; changed = true; } });
				return changed;
			}
			['updateSetView', 'updateTeamView'].forEach(function (fn) {
				var orig = T[fn];
				if (!orig) return;
				T[fn] = function () {
					if (enforce(this) && typeof this.save === 'function') try { this.curTeam.team = Storage.packTeam(this.curSetList); this.save(); } catch (e) {}
					return orig.apply(this, arguments);
				};
			});
			var origDetails = T.updateDetailsForm;
			if (origDetails) T.updateDetailsForm = function () {
				var r = origDetails.apply(this, arguments);
				var L = this.curTeam && levelOf(this.curTeam.format);
				if (L) {
					var inp = this.$chart && this.$chart.find('input[name=level]');
					if (inp && inp.length) inp.val(L).prop('disabled', true).attr('title', 'Set by the format (level ' + L + ')');
				}
				return r;
			};
		}
		patchTeambuilder();
		load();
		setInterval(load, 10 * 60 * 1000);
		window.ReyaMonFormatRules = function () { return RULES; };

		var origGet = DexSearch.prototype.getTypedSearch;
		DexSearch.prototype.getTypedSearch = function (searchType, format, set) {
			var fid = String(format || '').split('@@@')[0];
			var r = RULES[fid];
			var ts = origGet.call(this, searchType, r && r.base ? r.base : format, set);
			if (ts && r) ts.__rm = r;
			return ts;
		};
		function setOf(r, key) { return r['_' + key] || (r['_' + key] = new Set(r[key] || [])); }
		function patch(C, kind, key) {
			var orig = C.prototype.getBaseResults;
			C.prototype.getBaseResults = function () {
				var res = orig.apply(this, arguments), r = this.__rm;
				if (!r || !Array.isArray(res)) return res;
				if (kind !== 'pokemon') {
					var banned = setOf(r, key);
					return res.filter(function (row) { return !(row[0] === kind && banned.has(row[1])); });
				}
				var allow = setOf(r, 'species'), seen = new Set(), out = [];
				res.forEach(function (row) {
					if (row[0] !== 'pokemon') { out.push(row); return; }
					if (allow.has(row[1]) && !seen.has(row[1])) { seen.add(row[1]); out.push(row); }
				});
				// erlaubte Pokémon, die in der Basis-Tabelle fehlen, unten anhängen
				var missing = (r.species || []).filter(function (id) {
					var sp = window.BattlePokedex && BattlePokedex[id];
					if (!sp || seen.has(id)) return false;
					var base = sp.baseSpecies && BattlePokedex[toID(sp.baseSpecies)];
					return !(base && base.cosmeticFormes && base.cosmeticFormes.indexOf(sp.name) >= 0);   // Farb-/Mantel-Formen nicht extra
				});
				if (missing.length) {
					missing.sort(function (a, b) { return String(BattlePokedex[a].name).localeCompare(String(BattlePokedex[b].name)); });
					out.push(['header', 'Also allowed']);
					missing.forEach(function (id) { out.push(['pokemon', id]); });
				}
				// leere Überschriften entfernen
				return out.filter(function (row, i) { return row[0] !== 'header' || (out[i + 1] && out[i + 1][0] !== 'header'); });
			};
		}
		patch(BattlePokemonSearch, 'pokemon');
		patch(BattleItemSearch, 'item', 'items');
		patch(BattleMoveSearch, 'move', 'moves');
		patch(BattleAbilitySearch, 'ability', 'abilities');
	}
	teambuilderRules();

	/* Eingebettet: keine Chaträume (Staff, Lobby …). PS tritt Admins automatisch „Staff“ bei; der alte Client zeigt
	 * Chaträume bei breitem Fenster als zweite Spalte neben dem Kampf. Erlaubt bleiben Kämpfe, Serien-Übersichten
	 * (game-…) und Seiten (view-…). */
	function blockChatRooms() {
		if (!window.app || !app.receive) return setTimeout(blockChatRooms, 100);
		if (app.__rmNoChat) return;
		app.__rmNoChat = true;
		var orig = app.receive;
		app.receive = function (data) {
			var m = /^>([^\n]+)\n\|init\|chat/.exec(String(data));
			if (m) {
				var id = m[1].trim();
				if (!/^(game-|view-|battle-)/.test(id)) {
					try { app.send('/leave ' + id); } catch (e) {}
					if (app.rooms[id]) try { app.removeRoom(id, true); } catch (e) {}
					return;
				}
			}
			return orig.apply(this, arguments);
		};
		// schon offene Chaträume schließen
		for (var id in app.rooms) {
			var r = app.rooms[id];
			if (id && r && r.type === 'chat' && !/^(game-|view-|battle-)/.test(id)) { try { app.send('/leave ' + id); app.removeRoom(id, true); } catch (e) {} }
		}
	}
	if (embedded) blockChatRooms();

	/* Großes Spielfeld (nur eingebettet im Portal): PS zeichnet die Bühne fest mit 640×360 und skaliert nur
	 * nach unten; der Rest der Breite geht ans Log. Hier: Bühne bis 2× vergrößern, Log als feste Spalte
	 * (320–440 px) rechts, Steuerung unter der Bühne in Bühnenbreite. Unter 900 px Breite → PS-Standard. */
	function bigLayout() {
		if (!window.BattleRoom || !BattleRoom.prototype.updateLayout) return setTimeout(bigLayout, 300);
		var P = BattleRoom.prototype, orig = P.updateLayout;
		if (P.__rmBig) return;
		P.__rmBig = true;
		var CONTROLS_MIN = 230;    // Platz für „What will … do?“, Attacken, Wechsel
		P.updateLayout = function () {
			var W = this.$el.width(), H = this.$el.height();
			var parts = [this.$battle, this.$foeHint, this.$controls, this.$el.find('.battle-log'), this.$el.find('.battle-log-add'), this.$el.find('.ally-pokemon'), this.$el.find('.battle-userlist')];
			if (!W || W < 900 || this.battle.hardcoreMode) {
				if (this.__rmScaled) {
					this.__rmScaled = false;
					parts.forEach(function ($x) { if ($x) $x.css({ left: '', width: '', top: '', transform: '' }); });
				}
				return orig.apply(this, arguments);
			}
			var logW = Math.max(320, Math.min(440, Math.round(W * 0.28)));
			var scale = Math.min((W - logW) / 640, (H - CONTROLS_MIN) / 360, 2);
			if (!(scale > 1)) scale = 1;
			var bw = Math.round(640 * scale), bh = Math.round(360 * scale);
			this.battle.messageShownTime = 1;
			this.$el.removeClass('small-layout tiny-layout showing-chat');
			this.$battle.css('transform', 'scale(' + scale + ')');
			this.$foeHint.css('transform', 'scale(' + scale + ')');
			// Steuerung (Attacken/Wechsel) mitwachsen lassen, wenn unter der Bühne Platz ist
			var availH = H - bh - 20, ctl = this.$controls[0];
			this.$controls.css({ transform: 'none', width: bw });
			var natural = Math.max(ctl ? ctl.scrollHeight : 0, 160);
			var z = Math.max(1, Math.min(scale, 1.7, availH / natural));
			this.$controls.css({ top: bh + 10, left: 0, width: Math.floor(bw / z), transform: z > 1.01 ? 'scale(' + z + ')' : 'none', transformOrigin: 'top left' });
			this.$el.find('.ally-pokemon').css({ top: Math.round(280 * scale), width: bw });
			this.$el.find('.battle-log, .battle-log-add').css({ left: bw });
			this.$el.find('.battle-userlist').css({ left: bw + 1 });
			this.__rmScaled = true;
			if (this.$chat) this.$chatFrame.scrollTop(this.$chat.height());
		};
		// bestehende Kampfräume sofort neu anordnen, danach bei jeder Größenänderung
		var relayout = function () {
			if (!window.app || !app.rooms) return;
			for (var id in app.rooms) { var r = app.rooms[id]; if (r && r.updateLayout && r.$battle) try { r.updateLayout(); } catch (e) {} }
		};
		// nach jedem Neuzeichnen der Steuerung Größe neu berechnen (Teamvorschau, Zielwahl im Doppel … sind unterschiedlich hoch)
		var origCtl = P.updateControls;
		if (origCtl) P.updateControls = function () {
			var r = origCtl.apply(this, arguments);
			if (this.__rmScaled) try { this.updateLayout(); } catch (e) {}
			return r;
		};
		relayout();
		var t = 0;
		window.addEventListener('resize', function () { clearTimeout(t); t = setTimeout(relayout, 60); });
	}
	if (embedded) bigLayout();
})();
