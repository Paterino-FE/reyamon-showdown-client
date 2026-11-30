/* ReyaMon Showdown – kleine Client-Anpassungen (wird von patch-client.sh ans Ende von index-old.html gehängt).
 * - Im Portal eingebettet (iframe, gleiche Origin) → <html class="rm-embedded"> für schlankeres Theme-CSS.
 * - Lobby/Rooms/Staff nicht als Tabs öffnen (Lobby-Funktion wird nicht genutzt).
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
})();
