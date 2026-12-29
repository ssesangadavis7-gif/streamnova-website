# StreamNova shared API foundation

The website and Android client will use the same versioned API. The existing unversioned sports endpoints remain available during migration.

## Planned API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | /api/v1/health | API and database readiness |
| GET | /api/v1/channels | Published channel catalogue |
| GET | /api/v1/competitions | Published competitions |
| GET | /api/v1/fixtures?date=YYYY-MM-DD | Fixtures for a date |
| GET | /api/v1/fixtures/live | Live fixture subset |
| GET | /api/v1/playback/:id | Resolve an authorised playback session |
| GET/POST/DELETE | /api/v1/me/favourites | User favourites |
| /api/v1/admin/* | Admin operations | Protected administration |

## Data model

The first D1 migration creates channels, competitions, fixtures, playback source references, app users and favourites.

Playback records store a provider key and provider asset identifier, not a public stream URL. The playback endpoint must verify the user's entitlement, territory and current rights window before asking an approved provider for a short-lived playback session. A fixture feed or channel listing does not grant broadcast rights.

## Deployment status

This migration is prepared but is not applied yet. Before deploying database-backed routes, create a Cloudflare D1 database named `streamnova-db`, bind it to the Worker as `DB`, and apply the migration. Do not add a made-up database ID to `wrangler.jsonc`.

The current Worker continues to provide the existing `/api/events`, `/api/match`, `/api/standings` and `/api/health` routes until the versioned API is implemented and verified.
