const SPORTS = {
  Football: "Soccer",
  Basketball: "Basketball",
  Tennis: "Tennis",
  Cricket: "Cricket",
  Motorsport: "Motorsport",
  Rugby: "Rugby",
  Athletics: "Athletics"
};

const API = "https://www.thesportsdb.com/api/v1/json/123/eventsday.php";

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=60",
      "x-content-type-options": "nosniff",
      ...extraHeaders
    }
  });
}

function validDate(value) {
  return /^\\d{4}-\\d{2}-\\d{2}$/.test(value || "");
}

function normaliseEvent(event, sport) {
  return {
    id: event.idEvent || "",
    sport,
    eventName: event.strEvent || "",
    league: event.strLeague || "",
    homeTeam: event.strHomeTeam || "",
    awayTeam: event.strAwayTeam || "",
    homeScore: event.intHomeScore ?? null,
    awayScore: event.intAwayScore ?? null,
    status: event.strStatus || "",
    progress: event.strProgress || "",
    date: event.dateEvent || "",
    time: event.strTime || "",
    timestamp: event.strTimestamp || "",
    venue: event.strVenue || "",
    country: event.strCountry || "",
    thumbnail: event.strEventThumb || event.strThumb || "",
    season: event.strSeason || ""
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return json({ ok: true, service: "StreamNova sports data", provider: "TheSportsDB" });
    }

    if (url.pathname !== "/api/events") {
      return env.ASSETS.fetch(request);
    }

    if (request.method !== "GET") {
      return json({ error: "Method not allowed" }, 405, { allow: "GET" });
    }

    const date = url.searchParams.get("date") || new Date().toISOString().slice(0, 10);
    const requestedSport = url.searchParams.get("sport") || "All";
    if (!validDate(date)) return json({ error: "Use a date in YYYY-MM-DD format." }, 400);

    const selected = requestedSport === "All"
      ? Object.entries(SPORTS)
      : Object.entries(SPORTS).filter(([name]) => name === requestedSport);

    if (!selected.length) return json({ error: "That sport is not supported." }, 400);

    // Use an edge cache so repeated page visits do not repeatedly call the upstream API.
    const cacheKeyUrl = new URL("/__streamnova_cache/events", url.origin);
    cacheKeyUrl.searchParams.set("date", date);
    cacheKeyUrl.searchParams.set("sport", requestedSport);
    const cacheKey = new Request(cacheKeyUrl.toString(), { method: "GET" });
    const cache = caches.default;
    const cached = await cache.match(cacheKey);
    if (cached) {
      const headers = new Headers(cached.headers);
      headers.set("x-streamnova-cache", "HIT");
      return new Response(cached.body, { status: cached.status, headers });
    }

    const results = await Promise.all(selected.map(async ([name, apiSport]) => {
      const upstream = new URL(API);
      upstream.searchParams.set("d", date);
      upstream.searchParams.set("s", apiSport);
      try {
        const response = await fetch(upstream.toString(), {
          headers: { accept: "application/json" },
          cf: { cacheTtl: 60, cacheEverything: true }
        });
        if (!response.ok) {
          return { sport: name, ok: false, events: [], error: "Sports data provider returned an error." };
        }
        const payload = await response.json();
        const rows = Array.isArray(payload.events) ? payload.events : [];
        return { sport: name, ok: true, events: rows.map(event => normaliseEvent(event, name)) };
      } catch {
        return { sport: name, ok: false, events: [], error: "Could not reach the sports data provider." };
      }
    }));

    const events = results.flatMap(result => result.events);
    const failedSports = results.filter(result => !result.ok).map(result => result.sport);
    if (!results.some(result => result.ok)) {
      return json({
        provider: "TheSportsDB",
        date,
        events: [],
        error: "The sports data provider is temporarily unavailable."
      }, 502);
    }

    events.sort((a, b) => {
      const aTime = Date.parse(a.timestamp || a.date + "T" + (a.time || "00:00:00") + "Z") || 0;
      const bTime = Date.parse(b.timestamp || b.date + "T" + (b.time || "00:00:00") + "Z") || 0;
      return aTime - bTime;
    });

    const response = json({
      provider: "TheSportsDB",
      date,
      updatedAt: new Date().toISOString(),
      events,
      sportResults: results.map(result => ({
        sport: result.sport,
        available: result.ok,
        eventCount: result.events.length
      })),
      failedSports
    });
    await cache.put(cacheKey, response.clone());
    return response;
  }
};
