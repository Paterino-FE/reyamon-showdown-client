/* ReyaMon Showdown – „Cloud teams“: Teambuilder-Teams mit der Seite abgleichen (Opt-in je Spieler).
 * Wird von patch-client.sh ans Ende von index-old.html gehängt (läuft im Kampf-Client /spiel/).
 * Lizenz: wie der Client (AGPL-3.0).
 *
 * Server: /portal-api/me/teams (portal/server/teamsync.mjs) – nur der Besitzer der Sitzung (`sid`-Cookie).
 * Ist der Abgleich für den angemeldeten Account an, gilt:
 *   - Zustand in localStorage `reyamon_teamsync` = { userid, rev, epoch, hash, dirty, at }
 *     (hash = Prüfsumme der Teams beim letzten Abgleich → „lokal geändert“ auch ohne dirty-Flag erkennbar)
 *   - Server neuer & lokal unverändert → Server übernehmen
 *   - lokal geändert & Server unverändert → hochladen (PUT mit baseRev; 409 → neu abgleichen)
 *   - beides geändert (oder anderer epoch nach „Delete cloud copy“) → Vereinigung: gleiche Teams einmal,
 *     gleichnamige mit anderem Inhalt beide behalten, die Server-Fassung heißt dann „<Name> (other device)“
 *   - vor JEDEM Überschreiben der lokalen Teams: Kopie in `reyamon_teams_backup` (+ `_meta`)
 *   - Nutzerwechsel im selben Browser: Teams des vorigen Accounts werden unter `reyamon_teams_of_<userid>`
 *     beiseitegelegt (nie in fremde Cloud hochgeladen) und beim nächsten Login dieses Accounts zurückgeholt.
 *   - Teams ohne bekannten Besitzer (Browser hat noch nie synchronisiert) werden nur nach Rückfrage
 *     (oder beim ausdrücklichen Einschalten im Portal) in die Cloud übernommen.
 * Speichern im Teambuilder → Storage.saveTeams (umhüllt) → dirty + Upload nach ~2 s.
 * Sichtbare Texte: Englisch.
 */
(function () {
	if (!window.Storage || !Storage.packAllTeams || window.ReyaTeamSync) return;

	var API = '/portal-api/me/teams';
	var ST_KEY = 'reyamon_teamsync';
	var BACKUP_KEY = 'reyamon_teams_backup';
	var STASH = 'reyamon_teams_of_';
	var DEBOUNCE = 2000;
	var OTHER = ' (other device)';

	function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
	function lsSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
	function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }
	function hash(s) {
		var h = 5381;
		for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
		return (h >>> 0).toString(36) + ':' + s.length;
	}
	function loadState() { try { return JSON.parse(lsGet(ST_KEY)) || {}; } catch (e) { return {}; } }
	function saveState(st) { lsSet(ST_KEY, JSON.stringify(st)); }

	/* ---------- gepackte Teams (eine Zeile je Team: [teamid[]format]folder/name|team) ---------- */
	function lines(packed) { return (packed || '').split('\n').filter(function (l) { return l.indexOf('|') >= 0; }); }
	function parseLine(line) {
		var pipe = line.indexOf('|');
		var head = line.slice(0, pipe).replace(/^\d+\[/, '');   // teamid (alter Login-Server) ignorieren
		var nameStart = Math.max(head.lastIndexOf('/'), head.indexOf(']')) + 1;
		return { line: head + line.slice(pipe), prefix: head.slice(0, nameStart), name: head.slice(nameStart), body: line.slice(pipe + 1) };
	}
	/** Vereinigung lokal ∪ Server. Ergebnis: lokale Reihenfolge, danach neue Server-Teams. */
	function merge(serverPacked, localPacked) {
		var out = [], seen = {}, byKey = {};
		lines(localPacked).forEach(function (l) {
			var t = parseLine(l);
			if (seen[t.line]) return;
			seen[t.line] = true; byKey[t.prefix + t.name] = true;
			out.push(t.line);
		});
		var added = 0, renamed = 0;
		lines(serverPacked).forEach(function (l) {
			var t = parseLine(l);
			if (seen[t.line]) return;
			var name = t.name;
			if (byKey[t.prefix + name]) {
				var n = 1;
				name = t.name + OTHER;
				while (byKey[t.prefix + name]) { n++; name = t.name + ' (other device ' + n + ')'; }
				renamed++;
			}
			var line = t.prefix + name + '|' + t.body;
			if (seen[line]) return;
			seen[line] = true; byKey[t.prefix + name] = true;
			out.push(line); added++;
		});
		return { packed: out.join('\n'), added: added, renamed: renamed };
	}
	/** Teams aus `packed`, die lokal (inhaltlich) fehlen */
	function missingIn(targetPacked, packed) {
		var have = {};
		lines(targetPacked).forEach(function (l) { have[parseLine(l).line] = true; });
		return lines(packed).filter(function (l) { return !have[parseLine(l).line]; }).length;
	}

	/* ---------- lokale Teams (Client-Storage) ---------- */
	var origSave = Storage.saveTeams;
	function readLocal() { return Storage.teams ? Storage.packAllTeams(Storage.teams) : (lsGet('showdown_teams') || ''); }
	function editing() {
		var r = window.app && app.rooms && app.rooms.teambuilder;
		return !!(r && r.curTeam);
	}
	function backup(packed, why) {
		if (!lines(packed).length) return true;
		var ok = lsSet(BACKUP_KEY, packed);
		lsSet(BACKUP_KEY + '_meta', JSON.stringify({ at: Date.now(), reason: why, userid: loadState().userid || '' }));
		return ok;
	}
	function writeLocal(packed, why) {
		var cur = readLocal();
		if (cur === packed) return;
		backup(cur, why);
		Storage.loadPackedTeams(packed);
		origSave.call(Storage);
		refreshUI();
	}
	function refreshUI() {
		try {
			if (window.app && app.user) app.user.trigger('saveteams');
			var r = window.app && app.rooms && app.rooms.teambuilder;
			if (r && !r.curTeam && r.update) r.update();
		} catch (e) {}
	}

	/* ---------- Server ---------- */
	function api(method, body, query) {
		var opt = { method: method, credentials: 'same-origin', headers: { 'X-Reyamon': '1' } };
		if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
		return fetch(API + (query || ''), opt).then(function (res) {
			return res.json().catch(function () { return {}; }).then(function (data) {
				if (res.ok || res.status === 409) { data.status = res.status; return data; }
				var err = new Error(data.error || ('Server error (' + res.status + ').'));
				err.status = res.status;
				throw err;
			});
		});
	}

	/* ---------- Abgleich ---------- */
	var TS = window.ReyaTeamSync = {
		status: { enabled: false, userid: '', lastSync: 0, error: '', count: 0, size: 0, rev: 0 },
		_busy: null, _again: false, _timer: null, _deferred: null,
		merge: merge,

		/** Rückfrage (Teams ohne bekannten Besitzer). Im Portal eingebettet → Dialog im Portal-Fenster. */
		ask: function (msg) {
			try { if (window.top !== window && window.top.location.origin === location.origin) return window.top.confirm(msg); } catch (e) {}
			return window.confirm(msg);
		},

		/** Abgleich jetzt. opts.claimLocal: lokale Teams ohne Rückfrage übernehmen (ausdrückliches Einschalten). */
		syncNow: function (opts) {
			opts = opts || {};
			if (this._busy) { this._again = true; if (opts.claimLocal) this._claim = true; return this._busy; }
			var self = this;
			this._busy = this._sync(opts).then(function (r) {
				self.status.error = '';
				return r;
			}, function (e) {
				self.status.error = e.message || String(e);
				return { ok: false, error: self.status.error };
			}).then(function (r) {
				self._busy = null;
				if (self._again) { self._again = false; var c = self._claim; self._claim = false; return self.syncNow({ claimLocal: c }); }
				self._emit();
				return r;
			});
			return this._busy;
		},

		_sync: function (opts) {
			var self = this;
			return api('GET').then(function (srv) {
				self.status.userid = srv.userid;
				self.status.enabled = !!srv.enabled;
				self.status.count = srv.count; self.status.size = srv.size; self.status.rev = srv.rev;
				if (!srv.enabled) return { ok: true, action: 'disabled' };
				if (editing()) return self._whileEditing(srv, opts);
				return self._reconcile(srv, opts, 0);
			}, function (e) {
				if (e.status === 401 || e.status === 403) { self.status.enabled = false; self.status.userid = ''; return { ok: true, action: 'signed-out' }; }
				throw e;
			});
		},

		_reconcile: function (srv, opts, attempt) {
			var self = this, me = srv.userid, st = loadState(), local = readLocal();
			var srvData = srv.data || '';
			if (attempt > 3) return Promise.reject(new Error("Couldn't sync – your teams keep changing on another device. Try again."));

			// 1) anderer Account als beim letzten Abgleich → dessen Teams beiseitelegen, eigene zurückholen
			if (st.userid && st.userid !== me) {
				var dirtyOther = !!st.dirty || hash(local) !== st.hash;
				if (lines(local).length && !lsSet(STASH + st.userid, JSON.stringify({ data: local, rev: st.rev, epoch: st.epoch, hash: st.hash, dirty: dirtyOther })) && dirtyOther) {
					return Promise.reject(new Error('Not enough browser storage to switch accounts safely. Download a backup of your teams first.'));
				}
				backup(local, 'account switch from ' + st.userid);
				var mine = null;
				try { mine = JSON.parse(lsGet(STASH + me)); } catch (e) {}
				Storage.loadPackedTeams(mine ? mine.data : '');
				origSave.call(Storage);
				refreshUI();
				lsDel(STASH + me);
				local = readLocal();
				st = mine
					? { userid: me, rev: mine.rev, epoch: mine.epoch, hash: mine.dirty ? '' : hash(local), dirty: !!mine.dirty }
					: { userid: me, rev: -1, epoch: srv.epoch, hash: hash(''), dirty: false };   // → Server übernehmen
				saveState(st);
			}

			// 2) Browser hat noch nie synchronisiert: Teams gehören evtl. jemand anderem → nur mit Zustimmung
			// Einschalten im Portal hinterlegt `reyamon_teamsync_claim` = userid (Zustimmung für die Teams dieses Browsers),
			// damit auch der Abgleich beim späteren Start des Clients nicht mehr nachfragt.
			var claimed = opts.claimLocal || lsGet(ST_KEY + '_claim') === me;
			if (lsGet(ST_KEY + '_claim') === me) lsDel(ST_KEY + '_claim');
			if (!st.userid) {
				var extra = missingIn(srvData, local);
				if (extra && !claimed && !this.ask('This browser has ' + extra + (extra === 1 ? " team that isn't" : " teams that aren't") +
					' in your saved teams on the site yet.\n\nOK: add them to your teams on the site (' + me + ').\n' +
					'Cancel: keep them only in this browser as a backup.')) {
					lsSet(STASH + '_unclaimed', JSON.stringify({ data: local, at: Date.now() }));
					writeLocal(srvData, 'not added to the site');
					saveState({ userid: me, rev: srv.rev, epoch: srv.epoch, hash: hash(readLocal()), dirty: false, at: Date.now() });
					return Promise.resolve(this._status(srv, { ok: true, action: 'downloaded', keptLocal: extra }));
				}
				st = { userid: me, rev: -1, epoch: 0, hash: '', dirty: true };   // → Vereinigung
				saveState(st);
			}

			var localDirty = !!st.dirty || hash(local) !== st.hash;
			var sameEpoch = st.epoch === srv.epoch;
			var serverChanged = !sameEpoch || st.rev !== srv.rev;

			if ((!serverChanged && !localDirty) || (sameEpoch && local === srvData)) return Promise.resolve(this._done(srv, local, 'unchanged'));
			// Server neuer, lokal nichts Eigenes (unverändert, oder alle lokalen Teams sind schon auf dem Server) → übernehmen
			if (serverChanged && (!localDirty && sameEpoch || !missingIn(srvData, local))) {
				writeLocal(srvData, 'downloaded from the site');
				return Promise.resolve(this._done(srv, readLocal(), 'downloaded'));
			}
			var info = {};
			if (serverChanged) {
				var m = merge(srvData, local);
				info = { added: m.added, renamed: m.renamed };
				writeLocal(m.packed, 'merged with the site');
			}
			var upload = readLocal();
			return api('PUT', { data: upload, baseRev: srv.rev, epoch: srv.epoch }).then(function (res) {
				// zwischendurch anderswo gespeichert → mit neuem Serverstand nochmal (lokal gilt weiter als geändert)
				if (res.status === 409) return self._reconcile(res, opts, attempt + 1);
				return self._done(res, upload, serverChanged ? 'merged' : 'uploaded', info);
			});
		},

		/** Teambuilder hat ein Team offen: hochladen geht (Speichern packt den aktuellen Stand), Download/Merge erst danach */
		_whileEditing: function (srv, opts) {
			var self = this, st = loadState(), local = readLocal();
			var sameServer = st.userid === srv.userid && st.rev === srv.rev && st.epoch === srv.epoch;
			if (sameServer && hash(local) === st.hash && !st.dirty) return Promise.resolve({ ok: true, action: 'unchanged' });
			if (sameServer) {
				return api('PUT', { data: local, baseRev: srv.rev, epoch: srv.epoch }).then(function (res) {
					if (res.status === 409) return self._deferLater(opts);
					return self._done(res, local, 'uploaded');
				});
			}
			return this._deferLater(opts);
		},
		_deferLater: function (opts) {
			var self = this;
			if (!this._deferred) {
				this._deferred = setInterval(function () {
					if (editing()) return;
					clearInterval(self._deferred); self._deferred = null;
					self.syncNow(opts);
				}, 3000);
			}
			return { ok: true, action: 'deferred' };
		},

		/** Abgleich fertig: syncedLocal = lokaler Stand, der jetzt dem Server entspricht.
		 *  Wurde inzwischen weiter gespeichert, weicht die Prüfsumme ab → nächster Lauf lädt hoch. */
		_done: function (srv, syncedLocal, action, info) {
			var st = { userid: srv.userid, rev: srv.rev, epoch: srv.epoch, hash: hash(syncedLocal), dirty: false, at: Date.now() };
			saveState(st);
			this.status.lastSync = st.at;
			return this._status(srv, Object.assign({ ok: true, action: action }, info || {}));
		},
		_status: function (srv, r) {
			this.status.rev = srv.rev;
			if (srv.count !== undefined) { this.status.count = srv.count; this.status.size = srv.size; }
			return r;
		},

		/** Teams als Showdown-Export (Text) – für „Download backup“ */
		exportText: function (packed) {
			return Storage.unpackAllTeams(packed || '').map(function (team) {
				return '=== ' + (team.format ? '[' + team.format + (team.capacity === 24 ? '-box] ' : '] ') : '') +
					(team.folder ? team.folder + '/' : '') + team.name + ' ===\n\n' + Storage.exportTeam(team.team) + '\n';
			}).join('');
		},

		_listeners: [],
		onChange: function (fn) { this._listeners.push(fn); },
		_emit: function () {
			var s = this.status;
			this._listeners.forEach(function (fn) { try { fn(s); } catch (e) {} });
			if (this._lastEnabled !== s.enabled) { this._lastEnabled = s.enabled; refreshUI(); }
		},
	};

	/* ---------- Speichern im Client mitbekommen ---------- */
	Storage.saveTeams = function () {
		var r = origSave.apply(this, arguments);
		if (TS.status.enabled) {
			var st = loadState();
			if (st.userid === TS.status.userid) { st.dirty = true; saveState(st); }
			clearTimeout(TS._timer);
			TS._timer = setTimeout(function () { TS.syncNow(); }, DEBOUNCE);
		}
		return r;
	};

	/* ---------- Auslöser ---------- */
	var lastCheck = 0;
	function check(force) {
		if (!force && Date.now() - lastCheck < 30000) return;
		lastCheck = Date.now();
		TS.syncNow();
	}
	function start() {
		if (!window.app || !app.user || !Storage.teams) return setTimeout(start, 500);
		Storage.whenTeamsLoaded(function () { check(true); });
		app.user.on('change:userid', function () { setTimeout(function () { check(true); }, 1500); });
		document.addEventListener('visibilitychange', function () { if (!document.hidden) check(false); });
		window.addEventListener('focus', function () { check(false); });
		// andere Tabs (oder das Portal) haben die Teams in localStorage geändert → neu einlesen
		window.addEventListener('storage', function (e) {
			if (e.key !== 'showdown_teams' || editing()) return;
			try { Storage.loadTeams(); refreshUI(); } catch (err) {}
		});
	}
	start();
})();
