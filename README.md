# StreamNova

Responsive React + Vite sports information and authorised-stream player, deployed as a Cloudflare Worker with static assets.

## Local development

Requires Node.js 20.19+ and npm.

```bash
npm install
npm run dev
```

## Production build

```bash
npm run build
npx wrangler deploy
```

## Current features

- Real sports event schedule data from TheSportsDB's public v1 Schedule Day endpoint.
- Sport and date filters, team/competition search, event status, and scores when the provider returns them.
- Match centre panels with event details, venue, officials, broadcast metadata, provider-supplied lineups and statistics, plus league standings where available.
- ESPN event IDs and competition metadata are retained for detail lookups; TheSportsDB event details are requested by event ID.
- Refreshes event information periodically; availability and coverage depend on TheSportsDB.
- Saved events stored in the browser.
- Import a user's own M3U/M3U8 playlist and play compatible HLS streams in the browser; MPEG-DASH streams are also supported.
- Data Saver playback buffer settings.
- Responsive layout and installable web app shell.

## Data limitations

The free TheSportsDB API provides event schedules, but does not provide the Premium two-minute live-score feed or Premium video highlights. StreamNova therefore does not invent live scores, fixtures, TV channels, or highlights. Missing provider data is shown as unavailable.

## Broadcast rights

No broadcast streams or third-party IPTV lists are bundled. A user may connect only streams they own or are authorised to access. Public match schedules do not grant rights to retransmit a sports broadcast. StreamNova must obtain distribution rights from the relevant rights holders before offering official live matches.

## API

- `GET /api/health` — service status.
- `GET /api/events?date=YYYY-MM-DD&sport=All` — real event data for the selected date and sport.
- `GET /api/match?source=espn&id=EVENT_ID&league=LEAGUE_PATH` — provider match details for supported ESPN competitions.
- `GET /api/match?source=tsdb&id=EVENT_ID` — additional event metadata from TheSportsDB.
- `GET /api/standings?league=LEAGUE_PATH` — standings for supported ESPN competitions.
- Supported UI sport filters: Football, Basketball, Tennis, Cricket, Motorsport, Rugby, Athletics. The provider may not return events for every sport/date.

## Deployment

Cloudflare Workers Builds should use the `main` production branch, run `npm run build`, and deploy with `npx wrangler deploy` from the repository root. The match-centre changes are developed on `feature/match-centre`; merge them to `main` after the build verification passes to publish them to the production Worker. The Worker backend is defined in `worker.js` and serves the built Vite assets from `dist/`.
