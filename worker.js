const SPORT_NAMES = {
  Soccer: "Football",
  Football: "Football",
  Basketball: "Basketball",
  Tennis: "Tennis",
  Cricket: "Cricket",
  Motorsport: "Motorsport",
  Rugby: "Rugby",
  Athletics: "Athletics"
};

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

function normaliseEvent(event) {
  const sport = SPORT_NAMES[event.strSport] || event.strSport || "Other";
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
    if (url.pathname !== "/api/events") return env.ASSETS.fetch(request);
    if (request.method !== "GET") return json({ error: "Method not allowed" }, 405, { allow: "GET" });

    const date = url.searchParams.get("date") || new Date().toISOString().slice(0, 10);
    const requestedSport = url.searchParams.get("sport") || "All";
    if (!validDate(date)) return json({ error: "Use a date in YYYY-MM-DD format." }, 400);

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

    // Fetch the day's schedule once, then filter locally. This respects the provider's
    // much smaller free-tier daily request allowance.
    const upstream = new URL("https://www.thesportsdb.com/api/v1/json/123/eventsday.php");
    upstream.searchParams.set("d", date);
    try {
      const response = await fetch(upstream.toString(), {
        headers: { accept: "application/json" },
        cf: { cacheTtl: 300, cacheEverything: true }
      });
      if (!response.ok) return json({ error: "Sports data provider returned an error.", events: [] }, 502);
      const payload = await response.json();
      const rawEvents = Array.isArray(payload.events) ? payload.events : [];
      let events = rawEvents.map(normaliseEvent);
      if (requestedSport !== "All") {
        events = events.filter(event => event.sport.toLowerCase() === requestedSport.toLowerCase());
      }
      events.sort((a,b) => {
        const at = Date.parse(a.timestamp || a.date + "T" + (a.time || "00:00:00") + "Z") || 0;
        const bt = Date.parse(b.timestamp || b.date + "T" + (b.time || "00:00:00") + "Z") || 0;
        return at - bt;
      });
      const sportResults = Object.keys(SPORT_NAMES).filter((name,index,all)=>all.indexOf(name)===index).map(name => ({
        sport: SPORT_NAMES[name],
        available: true,
        eventCount: events.filter(event => event.sport === SPORT_NAMES[name]).length
      }));
      const result = json({
        provider: "TheSportsDB",
        date,
        updatedAt: new Date().toISOString(),
        events,
        sportResults,
        failedSports: []
      });
      await cache.put(cacheKey, result.clone());
      return result;
    } catch {
      return json({ error: "Could not reach the sports data provider.", events: [] }, 502);
    }
  }
};
