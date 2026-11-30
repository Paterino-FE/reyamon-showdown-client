/**
 * Showdown-Paterino – API-/Login-Server-Konfiguration
 * Liegt auf dem Server unter /opt/showdown/pokemon-showdown-client/config/apiserver.mjs
 * Wird über config/apiserver-example.mjs gelegt (nur Abweichungen).
 *
 * KEINE Secrets hier: DB-Zugang kommt aus /etc/showdown/db.env (EnvironmentFile der systemd-Unit),
 * der private Signatur-Schlüssel aus /etc/showdown/api-private.pem.
 */
import { readFileSync } from 'node:fs';

const env = process.env;
const toID = text => ('' + (text ?? '')).toLowerCase().replace(/[^a-z0-9]+/g, '');

/** Fehler, die der API-Server als `{actionerror: ...}` an den Client zurückgibt. */
class PaterinoActionError extends Error {
	constructor(message) {
		super(message);
		this.name = 'PaterinoActionError'; // Server erkennt Fehler an name.endsWith('ActionError')
	}
}

export default {
	logindb: {
		driver: 'mysql',
		charset: 'utf8mb4',
		database: 'showdown',
		host: env.DB_HOST || '127.0.0.1',
		port: Number(env.DB_PORT) || 3306,
		user: env.DB_USER,
		password: env.DB_PASSWORD,
		prefix: 'ntbb_',
	},
	// null = alles in logindb (MariaDB). Replays/Cloud-Teams haben nur Postgres-Schemas → vorerst ungenutzt.
	replaysdb: null,
	ladderdb: null,
	friendsdb: null,

	routes: {
		root: 'showdown.jugdral.de',
	},

	// Der Showdown-Server läuft auf derselben Maschine.
	mainserverip: '127.0.0.1',
	mainserver: 'showdown',

	// Caddy reicht X-Forwarded-For durch.
	trustedproxies: ['127.0.0.1', '::1'],
	loadprivaterelayips: false,

	cors: [
		[/^https:\/\/showdown\.jugdral\.de$/, ''],
	],

	sysops: [],

	privatekey: readFileSync('/etc/showdown/api-private.pem', 'utf8'),
	challengekeyid: 4, // muss zu loginserverpublickeyid im Showdown-Server passen

	bindaddress: '127.0.0.1',
	port: 8080,

	actions: {
		/** Keine Selbstregistrierung – Accounts legt der Admin an. */
		async register() {
			throw new PaterinoActionError(
				'Registration is disabled. Accounts are created by an admin.'
			);
		},

		/**
		 * Wie das Original (api/src/actions.ts → getassertion), aber ohne Assertions für
		 * NICHT registrierte Namen. Antworten des Originals:
		 *   ';'          → Name registriert, Passwort nötig (Client zeigt Passwortfeld) → durchreichen
		 *   ';;Text'     → Fehler → durchreichen
		 *   'daten;sig'  → gültige Assertion: ok, wenn eingeloggt als dieser User;
		 *                  sonst ist es ein unregistrierter Name → ablehnen
		 * Gäste (`guest`) bleiben erlaubt (nur zuschauen).
		 */
		async getassertion(params) {
			this.verifyCrossDomainRequest();
			const user = await this.getUser();
			params.userid = toID(params.userid) || user.id;
			const challengekeyid = Number(params.challengekeyid) || -1;
			const challenge = params.challenge || params.challstr || '';
			const assertion = await this.session.getAssertion(
				params.userid,
				challengekeyid,
				user,
				challenge,
				this.verifyCrossDomainRequest()
			);
			if (
				!assertion.startsWith(';') &&
				params.userid !== 'guest' &&
				user.loggedIn !== params.userid
			) {
				return ';;This name is not registered. Accounts are created by an admin.';
			}
			return assertion;
		},
	},
};
