# StreamNova

Responsive React + Vite sports information and authorised-stream player, deployed as a Cloudflare Worker with static assets.

## Local development

Requires Node.js 22.12+ and npm.

```bash
npm install
npm run dev

# Run the automated test suite
npm run test
```

## Production build

```bash
npm run build
npx wrangler deploy
```

## Current features

- Real sports event schedule data from TheSportsDB's public v1 Schedule Day endpoint.
- Sport, date and league filters, team/competition search, event status, and scores when the provider returns them.
- Bounded parallel provider requests and stale-cache fallback when ESPN or TheSportsDB is temporarily unavailable.
- Clear stale-data diagnostics rather than silently presenting cached results as live data.
- Sports data is requested through the Cloudflare Worker API as the single browser-facing gateway.
- Team badge URLs and event thumbnails are normalised and displayed when providers supply them; missing or failed images fall back to team initials.
- Match details view with venue, date, progress, score, source and available team/event imagery.
- Refreshes event information periodically; availability and coverage depend on TheSportsDB.
- Automated unit and Worker API tests run before the production build in GitHub Actions.
- Saved events stored in the browser.
- Highlights browser backed by a configurable authorised media provider; unverified clips and non-HTTPS media URLs are discarded.
- Import a user's own M3U/M3U8 playlist and play compatible HLS and DASH streams in the browser.
- Playback quality selection when HLS/DASH sources expose available quality levels.
- Browser Picture-in-Picture where supported.
- Data Saver playback buffer settings.
- Responsive layout and installable web app shell.

## Data limitations

The free TheSportsDB API provides event schedules, but does not provide the Premium two-minute live-score feed or Premium video highlights. ESPN scoreboard coverage is limited to the configured competitions. StreamNova does not invent live scores, fixtures, TV channels, or highlights. Live sports video and highlights appear only when an authorised media provider has been configured.

## Broadcast rights

No broadcast streams or third-party IPTV lists are bundled. A user may connect only streams they own or are authorised to access. Public match schedules do not grant rights to retransmit a sports broadcast. StreamNova must obtain distribution rights from the relevant rights holders before offering official live matches.

## API

- `GET /api/health` — service status.
- `GET /api/events?date=YYYY-MM-DD&sport=All` — real event data for the selected date and sport.
- `GET /api/highlights` — returns highlights only from a configured provider that explicitly confirms authorisation.
- Supported UI sport filters: Football, Basketball, Tennis, Cricket, Motorsport, Rugby, Athletics. The provider may not return events for every sport/date.

## Authorised highlights provider

To enable Highlights, configure these Worker environment variables in Cloudflare:

- `MEDIA_PROVIDER_URL` — HTTPS endpoint returning a JSON object with `authorized: true`, a `provider` name, and a `highlights` array.
- `MEDIA_PROVIDER_TOKEN` — optional bearer token for the provider.

Each highlight must include `authorized: true`, an HTTPS `videoUrl`, and an HTTPS `thumbnail`, as well as a title. Unverified clips and insecure URLs are discarded. The endpoint is cached briefly and uses a stale response when the provider is temporarily unavailable.

Example response shape:

```json
{
  "authorized": true,
  "provider": "Your Licensed Media Provider",
  "highlights": [
    {
      "id": "clip-123",
      "authorized": true,
      "title": "Match highlights",
      "sport": "Football",
      "league": "Example League",
      "videoUrl": "https://media.example.com/highlights/clip.m3u8",
      "thumbnail": "https://media.example.com/images/clip.jpg"
    }
  ]
}
```

Do not configure a provider unless its contract permits embedding and playback on StreamNova's website.

## Deployment

Cloudflare Workers Builds should use the `main` production branch, run `npm run build`, and deploy with `npx wrangler deploy` from the repository root. The Worker backend is defined in `worker.js` and serves the built Vite assets from `dist/`.
