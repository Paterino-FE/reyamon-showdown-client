/* ReyaMon Showdown – Teambuilder: Team-Liste aufräumen (gehört zu theme-teambuilder.css).
 * Wird von patch-client.sh ans Ende von index-old.html gehängt (nach client-teambuilder.js).
 *
 * Hängt sich hinter TeambuilderRoom.updateFolderList/updateTeamList und bearbeitet nur das
 * gerenderte HTML – die Client-Logik (Drag & Drop, Ordner, Suche, Backup) bleibt unverändert:
 *  - Format-IDs ("gen9reyamonreyamonlittlecup2026") → lesbare Namen (BattleFormats)
 *  - Ordnerleiste: "(all)" / "(add format folder)" / "(add folder)" → klare Beschriftungen, Tooltips
 *  - Team-Karte: Kopfzeile "Format · Ordner", Duplizieren/Löschen als Icon-Knöpfe in der Karte
 *  - Speicher-Hinweis (localStorage) + Backup-Knopf als eine kompakte Box
 * Sichtbare Texte: Englisch.
 */
(function () {
	if (!window.TeambuilderRoom || !window.Storage) return;
	var P = window.TeambuilderRoom.prototype;

	function esc(s) { return window.BattleLog ? BattleLog.escapeHTML(String(s)) : String(s).replace(/[&<>"]/g, ''); }

	/* Lesbarer Formatname. known=false, solange die Formatliste vom Server noch fehlt. */
	function formatInfo(id) {
		id = id || '';
		if (!id || /^gen\d$/.test(id)) return { name: 'No format', full: 'No format chosen', known: true, none: true };
		var known = !!(window.BattleFormats && BattleFormats[id]);
		var full = known ? BattleFormats[id].name : id.replace(/^gen(\d)/, '[Gen $1] ');
		var name = full.replace(/^\[Gen \d+\]\s*/, '');
		var gen = (/^\[Gen (\d+)\]/.exec(full) || [])[1];
		var curGen = window.Dex && Dex.gen ? String(Dex.gen) : '9';
		name = name.replace(/^ReyaMon:\s*/, '');                     // Portal-Präfix der eigenen Formate
		return { name: name, full: full, known: known, gen: gen, otherGen: gen && gen !== curGen };
	}

	var retries = 0;
	function retryLater(room) {
		if (retries > 40) return;
		retries++;
		setTimeout(function () {
			if (!room.$el || !room.$el.closest('body').length || room.curTeam) return;
			enhanceFolders(room); enhanceTeams(room);
		}, 750);
	}

	function enhanceFolders(room) {
		var unknown = false;
		room.$('.folderpane .selectFolder').each(function () {
			var v = this.getAttribute('data-value') || '';
			var $el = $(this);
			var icon = $el.children('i').first().prop('outerHTML') || '';
			var label, title;
			if (v === 'all') { label = 'All teams'; icon = '<i class="fa fa-th-large"></i>'; }
			else if (v === '+') { label = 'Format folder'; title = 'Add a folder for a format'; }
			else if (v === '++') { label = 'New folder'; title = 'Add a folder'; }
			else if (v === '/') { label = 'No folder'; title = 'Teams not in any folder'; }
			else if (v.slice(-1) === '/') { label = v.slice(0, -1); }
			else {
				var f = formatInfo(v);
				if (!f.known) unknown = true;
				label = f.none ? 'No format' : f.name;
				title = f.full;
			}
			var plus = $el.children('.plusonefolder').prop('outerHTML') || '';
			$el.html(plus + icon + esc(label)).attr('title', title || label);
		});
		if (unknown) retryLater(room);
	}

	function enhanceTeams(room) {
		var $pane = room.$('.teampane');
		if (!$pane.length) return;
		var unknown = false;

		// Werkzeugleiste
		$pane.children('p').has('button[name="newTop"]').addClass('rm-tb-toolbar');
		$pane.find('#teamSearchBar').attr('placeholder', 'Search teams or Pokémon');

		// Überschrift im Format-Ordner: ID → Name
		var cur = room.curFolder;
		if (cur && cur.slice(-1) !== '/') {
			var fh = formatInfo(cur);
			if (!fh.known) unknown = true;
			$pane.children('h2').first().contents().each(function () {
				if (this.nodeType === 3 && this.nodeValue.indexOf(cur) >= 0) {
					this.nodeValue = this.nodeValue.replace(cur, fh.none ? 'No format' : fh.full.replace(/^\[Gen \d+\]\s*/, ''));
				}
			});
		}

		// Team-Karten
		$pane.find('.teamlist .team[data-value]').each(function () {
			var team = Storage.teams[parseInt(this.getAttribute('data-value'), 10)];
			if (!team) return;
			var f = formatInfo(team.format);
			if (!f.known) unknown = true;
			var meta = '<span class="rm-fmt' + (f.none ? ' rm-nofmt' : '') + '">' +
				(f.otherGen ? '[Gen ' + f.gen + '] ' : '') + esc(f.name) + '</span>';
			if (team.folder) meta += '<span class="rm-folder"><i class="fa fa-folder-o"></i>' + esc(team.folder) + '</span>';
			$(this).children('strong').children('span').first().html(meta);
			this.title = team.name + ' – ' + f.full + (team.folder ? ' (folder: ' + team.folder + ')' : '');
			var $small = $(this).children('small');
			if (!$.trim($small.text()) && !$small.children().length) $small.html('<em>Empty – click to add Pokémon</em>');

			var $li = $(this).parent();
			if (!$li.children('.rm-team-actions').length) {
				var $act = $('<div class="rm-team-actions"></div>');
				$li.children('button[name="duplicate"], button[name="delete"]').appendTo($act);
				$act.find('button[name="delete"]').attr({ title: 'Delete', 'aria-label': 'Delete' });
				$li.append($act);
			}
		});

		// leere Liste
		$pane.find('.teamlist li > p > em').each(function () {
			var t = $(this).text();
			if (/don't have any teams lol/.test(t)) $(this).text('No teams yet – create one with “New Team”.');
			else if (/in this folder lol/.test(t)) $(this).text('No teams in this folder yet.');
			else if (/ teams lol$/.test(t)) $(this).text('No teams for this format yet.');
		});

		// Speicher-Hinweis + Backup → eine Box
		if (!$pane.children('.rm-tb-note').length) {
			var $btns = $pane.children('button[name="backup"], button[name="revealFolder"], button[name="reloadTeamsFolder"]');
			$pane.children('p').filter(function () {
				return $(this).children('code').length || $(this).children('strong').children('code').length;
			}).remove();
			// Cloud teams (reyamon-teamsync.js): an → Status, aus → Hinweis auf den Schalter im Portal
			var sync = window.ReyaTeamSync && ReyaTeamSync.status;
			var on = !!(sync && sync.enabled);
			var when = on && sync.lastSync ? new Date(sync.lastSync).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : '';
			var $note = $('<div class="rm-tb-note' + (on ? ' rm-tb-synced' : '') + '"><i class="fa ' + (on ? 'fa-cloud' : 'fa-exclamation-circle') + '" aria-hidden="true"></i>' +
				'<span class="rm-tb-note-text">' + (on
					? '<strong>Your teams are saved on the site</strong> and synced to every device you sign in on' +
						(sync.error ? ' – <em>last sync failed: ' + esc(sync.error) + '</em>' : when ? ' (last sync ' + esc(when) + ')' : '') + '.'
					: '<strong>Teams are saved in this browser only</strong> (localStorage). ' +
						'Clearing site data or switching browser/device loses them – turn on “Save my teams on the site” or export a backup now and then.') +
				'</span></div>');
			var portal = null;
			try { if (window.top !== window && window.top.ReyaPortalTeamSync) portal = window.top.ReyaPortalTeamSync; } catch (e) {}
			if (portal) {
				$('<button class="button" type="button"><i class="fa fa-cloud"></i> ' + (on ? 'Sync settings' : 'Save on the site') + '</button>')
					.on('click', function () { portal.openSettings(); })
					.appendTo($note);
			}
			$note.append($btns);
			$pane.append($note);
		}

		if (unknown) retryLater(room);
	}

	var origFolders = P.updateFolderList;
	P.updateFolderList = function () {
		var r = origFolders.apply(this, arguments);
		try { enhanceFolders(this); } catch (e) { if (window.console) console.warn('ReyaMon teambuilder', e); }
		return r;
	};
	var origTeams = P.updateTeamList;
	P.updateTeamList = function () {
		var r = origTeams.apply(this, arguments);
		try { enhanceTeams(this); } catch (e) { if (window.console) console.warn('ReyaMon teambuilder', e); }
		return r;
	};

	// Der Client legt den Raum ggf. schon an, bevor dieses Skript läuft (Direktaufruf /teambuilder)
	function enhanceExisting() {
		var room = window.app && app.rooms && app.rooms.teambuilder;
		if (!room) return;
		if (room.curTeam) return;
		try { enhanceFolders(room); enhanceTeams(room); } catch (e) {}
	}
	setTimeout(enhanceExisting, 0);
	if (window.jQuery) jQuery(function () { setTimeout(enhanceExisting, 50); });

	// Team-Editor: Set-Aktionen werden per CSS zu Icon-Knöpfen → Tooltips/Labels ergänzen
	var SET_ACTIONS = { copySet: 'Copy set', importSet: 'Import/Export set', moveSet: 'Move set', deleteSet: 'Delete set' };
	var origRenderSet = P.renderSet;
	if (origRenderSet) P.renderSet = function () {
		var buf = origRenderSet.apply(this, arguments);
		try {
			buf = buf.replace(/<button name="(copySet|importSet|moveSet|deleteSet)">/g, function (m, name) {
				return '<button name="' + name + '" title="' + SET_ACTIONS[name] + '" aria-label="' + SET_ACTIONS[name] + '">';
			});
		} catch (e) {}
		return buf;
	};
})();
