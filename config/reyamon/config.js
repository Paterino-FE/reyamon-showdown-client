/**
 * Showdown-Paterino – Client-Konfiguration
 * Liegt auf dem Server unter /opt/showdown/pokemon-showdown-client/config/config.js
 * Der Build (`node build`) hängt automatisch einen Block mit Config.version/Config.routes an
 * (aus config/routes.json) – diese Datei hier ist die Vorlage ohne diesen Block.
 */
/** @type {import('../play.pokemonshowdown.com/src/client-main').PSConfig} */
var Config = Config || {};

/* version */ Config.version = "0";

Config.bannedHosts = [];

// Links auf diese Domains öffnen ohne Warnung
Config.whitelist = [
	'wikipedia.org',
	'pokemonshowdown.com',
	'smogon.com',
	'bulbagarden.net',
	'jugdral.de',
];

Config.defaultserver = {
	id: 'showdown',
	host: 'showdown.jugdral.de',
	port: 443,
	httpport: 80,
	altport: 80,
	registered: true,
};

// ReyaMon: Client läuft unter /spiel/ (Portal liegt auf /). Siehe infra/client/patch-client.sh
Config.clientRoot = '/spiel/';

Config.roomsFirstOpenScript = function () {
};

Config.customcolors = {};
