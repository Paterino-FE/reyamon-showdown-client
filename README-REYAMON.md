# ReyaMon Showdown – client fork

This is the source code of the battle client and API server used by **ReyaMon Showdown**,
a private, non-commercial Pokémon Showdown server for a group of friends.

It is a fork of [smogon/pokemon-showdown-client](https://github.com/smogon/pokemon-showdown-client)
and is published here because the client and its API server are licensed under the
**GNU Affero General Public License v3.0** (see `LICENSE`). The battle server itself is the unmodified
[smogon/pokemon-showdown](https://github.com/smogon/pokemon-showdown) (MIT).

## Changes compared to upstream

All changes live on the `reyamon` branch.

- **Client runs under `/spiel/`** instead of `/` (the site's own portal lives on `/`):
  `Config.clientRoot` sets the Backbone router root, and internal room links strip that prefix
  (`play.pokemonshowdown.com/src/oldclient/client.js`).
- **Embedding**: the frame-busting check in `index-old.html` allows being embedded by a page
  of the *same origin* (our portal). Foreign sites still cannot frame the client.
- **Branding**: page title "ReyaMon Showdown – Battle".
- **Configuration** (`config/reyamon/`): client config, routes, server list and the API server
  config. The API server config overrides two actions:
  - `register` – self-registration is disabled; accounts are created by an admin.
  - `getassertion` – unregistered names are rejected (guests may still spectate).

`config/reyamon/patch-client.sh` applies the client changes to a fresh upstream checkout.

## Trademarks

Pokémon and all related names are trademarks of Nintendo, Game Freak and The Pokémon Company.
This project is not affiliated with or endorsed by them.
