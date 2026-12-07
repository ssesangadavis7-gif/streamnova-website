const SPORT_NAMES = {
  Soccer: "Football", Football: "Football", Basketball: "Basketball",
  Tennis: "Tennis", Cricket: "Cricket", Motorsport: "Motorsport",
  Rugby: "Rugby", Athletics: "Athletics"
};

// Public ESPN scoreboard feeds. These endpoints are undocumented and may change.
const ESPN_FEEDS = [
  { sport: "Football", league: "English Premier League", path: "soccer/eng.1" },
  { sport: "Football", league: "La Liga", path: "soccer/esp.1" },
  { sport: "Football", league: "Bundesliga", path: "soccer/ger.1" },
  { sport: "Football", league: "Serie A", path: "soccer/ita.1" },
  { sport: "Football", league: "Ligue 1", path: "soccer/fra.1" },
  { sport: "Football", league: "UEFA Champions League", path: "soccer/uefa.champions" },
  { sport: "Football", league: "Major League Soccer", path: "soccer/usa.1" },
  { sport: "Basketball", league: "NBA", path: "basketball/nba" },
  { sport: "Basketball", league: "WNBA", path: "basketball/wnba" },
  { sport: "Tennis", league: "ATP Tour", path: "tennis/atp" },
  { sport: "Tennis", league: "WTA Tour", path: "tennis/wta" },
  { sport: "Cricket", league: "Indian Premier League", path: "cricket/ipl" },
  { sport: "Cricket", league: "ICC T20", path: "cricket/icc.t20" },
  { sport: "Motorsport", league: "Formula 1", path: "racing/f1" },
  { sport: "Motorsport", league: "IndyCar", path: "racing/irl" },
  { sport: "Motorsport", league: "NASCAR Cup", path: "racing/nascar-premier" },
  { sport: "Rugby", league: "Rugby World Cup", path: "rugby/164205" },
  { sport: "Rugby", league: "Six Nations", path: "rugby/180659" }
];

function safeImageUrl(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "https:" ? parsed.href : "";
  } catch {
    return "";
  }
}

function teamLogo(team) {
  const preferred = team?.logos?.find(item =>
    Array.isArray(item.rel) && (item.rel.includes("default") || item.rel.includes("crest"))
  )?.href;
  return safeImageUrl(team?.logo || preferred || team?.logos?.[0]?.href || "");
}

async function settleWithConcurrency(items, concurrency, mapper) {
  const results = new Array(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(Array.from({ length: workerCount }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      try {
        results[index] = { status: "fulfilled", value: await mapper(items[index], index) };
      } catch (reason) {
        results[index] = { status: "rejected", reason };
      }
    }
  }));
  return results;
}

export function safeMediaItem(item, providerName) {
  if (!item || item.authorized !== true) return null;
  const rawVideoUrl = safeImageUrl(item.videoUrl || item.url || "");
  const videoUrl = rawVideoUrl.startsWith("https://") ? rawVideoUrl : "";
  const thumbnail = safeImageUrl(item.thumbnail || item.image || "");
  if (!videoUrl || !thumbnail) return null;
  return {
    id: String(item.id || item.videoId || ""),
    title: String(item.title || item.name || "Sports highlight").slice(0, 180),
    sport: String(item.sport || "").slice(0, 60),
    league: String(item.league || "").slice(0, 120),
    eventName: String(item.eventName || "").slice(0, 180),
    thumbnail,
    videoUrl,
    provider: String(item.provider || providerName || "Authorised media provider").slice(0, 100),
    publishedAt: String(item.publishedAt || ""),
    authorized: true
  };
}

export async function loadHighlights(env, cache, origin) {
  const configuredUrl = String(env?.MEDIA_PROVIDER_URL || "").trim();
  if (!configuredUrl) {
    return {
      configured: false,
      provider: "",
      highlights: [],
      message: "No authorised highlights provider has been configured yet."
    };
  }

  let endpoint;
  try {
    endpoint = new URL(configuredUrl);
  } catch {
    throw new Error("MEDIA_PROVIDER_URL must be a valid HTTPS URL.");
  }
  if (endpoint.protocol !== "https:") throw new Error("MEDIA_PROVIDER_URL must use HTTPS.");

  const cacheKey = origin + "/__streamnova_cache/highlights?provider=" + encodeURIComponent(endpoint.href);
  const cached = await cachedJSON(cache, cacheKey, 300, async () => {
    const headers = { accept: "application/json" };
    if (env.MEDIA_PROVIDER_TOKEN) headers.authorization = "Bearer " + env.MEDIA_PROVIDER_TOKEN;
    const response = await fetch(endpoint.toString(), {
      headers,
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error("Highlights provider returned HTTP " + response.status);
    const payload = await response.json();
    if (!payload || payload.authorized !== true || !Array.isArray(payload.highlights)) {
      throw new Error("Highlights provider response did not confirm authorised media.");
    }
    const providerName = String(payload.provider || "Authorised media provider");
    return {
      configured: true,
      provider: providerName,
      highlights: payload.highlights.map(item => safeMediaItem(item, providerName)).filter(Boolean),
      message: ""
    };
  }, 1800);
  return { ...cached.value, stale: cached.stale, updatedAt: new Date().toISOString() };
}

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "x-content-type-options": "nosniff",
      "cache-control": "no-store",
      ...extraHeaders
    }
  });
}

export function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function normaliseTheSportsDB(event) {
  return {
    id: event.idEvent ? "tsdb-" + event.idEvent : "",
    sport: SPORT_NAMES[event.strSport] || event.strSport || "Other",
    eventName: event.strEvent || "",
    league: event.strLeague || "",
    homeTeam: event.strHomeTeam || "",
    awayTeam: event.strAwayTeam || "",
    homeTeamLogo: safeImageUrl(event.strHomeTeamBadge || event.strHomeTeamLogo || ""),
    awayTeamLogo: safeImageUrl(event.strAwayTeamBadge || event.strAwayTeamLogo || ""),
    homeScore: event.intHomeScore ?? null,
    awayScore: event.intAwayScore ?? null,
    status: event.strStatus || (event.intHomeScore != null ? "Result available" : "Scheduled"),
    progress: event.strProgress || "",
    date: event.dateEvent || "",
    time: event.strTime || "",
    timestamp: event.strTimestamp || "",
    venue: event.strVenue || "",
    country: event.strCountry || "",
    thumbnail: safeImageUrl(event.strEventThumb || event.strThumb || ""),
    season: event.strSeason || "",
    dataSource: "TheSportsDB"
  };
}

export function collectESPNCompetitions(payload) {
  const matches = [];
  for (const event of payload?.events || []) {
    let found = false;
    for (const competition of event.competitions || []) {
      matches.push({ event, competition });
      found = true;
    }
    for (const group of event.groupings || []) {
      for (const competition of group.competitions || []) {
        matches.push({ event, competition });
        found = true;
      }
    }
    if (!found && Array.isArray(event.competitors)) {
      matches.push({ event, competition: event });
    }
  }
  return matches;
}

function competitorName(item) {
  return item?.team?.displayName ||
    item?.athlete?.displayName ||
    item?.displayName ||
    item?.name ||
    item?.participant?.displayName ||
    "";
}

export function normaliseESPNMatch(item, feed) {
  const event = item.event;
  const competition = item.competition;
  const competitors = Array.isArray(competition.competitors) ? competition.competitors : [];
  const home = competitors.find(team => team.homeAway === "home") || competitors[0] || null;
  const away = competitors.find(team => team.homeAway === "away") || competitors[1] || null;
  const matchDate = competition.date || event.date || "";
  const statusObject = competition.status || event.status || {};
  const statusType = statusObject.type || {};
  const state = statusType.state || "";
  const isLive = state === "in" || /live|in progress/i.test(statusType.detail || statusType.description || "");
  const status = isLive
    ? "Live"
    : statusType.detail || statusType.description || statusType.shortDetail || (state === "post" ? "Final" : "Scheduled");
  const period = statusObject.period ? "Period " + statusObject.period : "";
  const clock = statusObject.displayClock || "";
  const progress = [period, clock].filter(Boolean).join(" · ");
  const venue = competition.venue || event.venue || {};
  const eventId = competition.id || event.id || (feed.path + "-" + matchDate + "-" + (event.name || ""));

  return {
    id: "espn-" + eventId,
    sport: feed.sport,
    eventName: competition.name || competition.shortName || event.name || event.shortName || feed.league,
    league: event.league?.name || competition.league?.name || feed.league,
    homeTeam: competitorName(home),
    awayTeam: competitorName(away),
    homeTeamLogo: teamLogo(home?.team || home),
    awayTeamLogo: teamLogo(away?.team || away),
    homeScore: home?.score ?? null,
    awayScore: away?.score ?? null,
    status,
    progress,
    date: matchDate ? matchDate.slice(0, 10) : "",
    time: matchDate && matchDate.includes("T") ? matchDate.slice(11, 19) : "",
    timestamp: matchDate,
    venue: venue.fullName || venue.name || "",
    country: venue.address?.country || "",
    thumbnail: "",
    season: event.season?.name || "",
    dataSource: "ESPN",
    isLive
  };
}

async function readCacheJSON(cache, request) {
  const response = await cache.match(request);
  if (!response) return null;
  try {
    return await response.json();
  } catch {
    await cache.delete(request);
    return null;
  }
}

export async function cachedJSON(cache, key, maxAgeSeconds, loader, staleMaxAgeSeconds = 86400) {
  const cacheRequest = new Request(key);
  const staleRequest = new Request(key + (key.includes("?") ? "&" : "?") + "__sn_stale=1");
  const saved = await readCacheJSON(cache, cacheRequest);
  if (saved !== null) return { value: saved, hit: true, stale: false };

  const stale = await readCacheJSON(cache, staleRequest);
  try {
    const value = await loader();
    const payload = JSON.stringify(value);
    await Promise.all([
      cache.put(cacheRequest, new Response(payload, {
        headers: {
          "content-type": "application/json; charset=utf-8",
          "cache-control": "public, max-age=" + maxAgeSeconds
        }
      })),
      cache.put(staleRequest, new Response(payload, {
        headers: {
          "content-type": "application/json; charset=utf-8",
          "cache-control": "public, max-age=" + staleMaxAgeSeconds
        }
      }))
    ]);
    return { value, hit: false, stale: false };
  } catch (error) {
    if (stale !== null) return { value: stale, hit: false, stale: true, staleError: error?.message || "Provider unavailable" };
    throw error;
  }
}

function normaliseTeamKey(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function eventKey(event) {
  const teams = [event.homeTeam, event.awayTeam]
    .map(normaliseTeamKey)
    .filter(Boolean)
    .sort();
  const identity = teams.length
    ? teams.join("|")
    : String(event.eventName || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return event.sport + "|" + event.date + "|" + identity;
}

export function mergeEvents(scheduleEvents, scoreboardEvents) {
  const byKey = new Map();
  for (const event of scheduleEvents) byKey.set(eventKey(event), event);
  for (const event of scoreboardEvents) {
    const key = eventKey(event);
    const previous = byKey.get(key);
    if (!previous) {
      byKey.set(key, event);
      continue;
    }

    const reversed =
      normaliseTeamKey(previous.homeTeam) &&
      normaliseTeamKey(previous.awayTeam) &&
      normaliseTeamKey(previous.homeTeam) === normaliseTeamKey(event.awayTeam) &&
      normaliseTeamKey(previous.awayTeam) === normaliseTeamKey(event.homeTeam);

    byKey.set(key, reversed ? {
      ...previous,
      ...event,
      homeTeam: previous.homeTeam,
      awayTeam: previous.awayTeam,
      homeScore: event.awayScore ?? previous.homeScore ?? null,
      awayScore: event.homeScore ?? previous.awayScore ?? null,
      homeTeamLogo: event.awayTeamLogo || previous.homeTeamLogo || "",
      awayTeamLogo: event.homeTeamLogo || previous.awayTeamLogo || "",
      thumbnail: event.thumbnail || previous.thumbnail || ""
    } : {
      ...previous,
      ...event,
      homeTeamLogo: event.homeTeamLogo || previous.homeTeamLogo || "",
      awayTeamLogo: event.awayTeamLogo || previous.awayTeamLogo || "",
      thumbnail: event.thumbnail || previous.thumbnail || ""
    });
  }
  return [...byKey.values()];
}

async function fetchTheSportsDB(date, cache, origin) {
  const key = origin + "/__streamnova_cache/tsdb?date=" + encodeURIComponent(date);
  return cachedJSON(cache, key, 21600, async () => {
    const upstream = new URL("https://www.thesportsdb.com/api/v1/json/123/eventsday.php");
    upstream.searchParams.set("d", date);
    const response = await fetch(upstream.toString(), {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error("TheSportsDB returned HTTP " + response.status);
    const payload = await response.json();
    if (payload?.Message) throw new Error("TheSportsDB: " + payload.Message);
    if (!payload || !("events" in payload)) throw new Error("TheSportsDB returned an unexpected response.");
    return Array.isArray(payload.events) ? payload.events.map(normaliseTheSportsDB) : [];
  }, 86400);
}

async function fetchESPNFeed(feed, date) {
  const upstream = new URL("https://site.api.espn.com/apis/site/v2/sports/" + feed.path + "/scoreboard");
  upstream.searchParams.set("dates", date.replaceAll("-", ""));
  upstream.searchParams.set("limit", "100");
  const response = await fetch(upstream.toString(), {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error("HTTP " + response.status);
  const payload = await response.json();
  if (!payload || payload.error || !Array.isArray(payload.events)) {
    throw new Error(payload?.error?.message || "ESPN returned an unexpected scoreboard response");
  }
  return collectESPNCompetitions(payload).map(item => normaliseESPNMatch(item, feed));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return json({
        ok: true,
        service: "StreamNova sports data",
        providers: ["ESPN public scoreboards", "TheSportsDB schedules"],
        liveScoreFeeds: ESPN_FEEDS.length,
        highlightsProviderConfigured: Boolean(env?.MEDIA_PROVIDER_URL)
      });
    }

    if (url.pathname === "/api/highlights") {
      if (request.method !== "GET") return json({ error: "Method not allowed" }, 405, { allow: "GET" });
      try {
        const result = await loadHighlights(env, caches.default, url.origin);
        return json(result, 200, {
          "cache-control": "no-store",
          "x-streamnova-stale-data": result.stale ? "true" : "false"
        });
      } catch (error) {
        return json({
          configured: Boolean(env?.MEDIA_PROVIDER_URL),
          provider: "",
          highlights: [],
          error: error?.message || "Highlights are temporarily unavailable."
        }, 502);
      }
    }

    if (url.pathname !== "/api/events") return env.ASSETS.fetch(request);
    if (request.method !== "GET") return json({ error: "Method not allowed" }, 405, { allow: "GET" });

    const date = url.searchParams.get("date") || new Date().toISOString().slice(0, 10);
    const requestedSport = url.searchParams.get("sport") || "All";
    const allowedSports = ["All", "Football", "Basketball", "Tennis", "Cricket", "Motorsport", "Rugby", "Athletics"];

    if (!validDate(date)) return json({ error: "Use a real date in YYYY-MM-DD format." }, 400);
    if (!allowedSports.includes(requestedSport)) return json({ error: "Unsupported sport filter." }, 400);

    const cache = caches.default;
    const feeds = ESPN_FEEDS.filter(feed => requestedSport === "All" || feed.sport === requestedSport);
    const scoreboardKey = url.origin + "/__streamnova_cache/espn?date=" +
      encodeURIComponent(date) + "&sport=" + encodeURIComponent(requestedSport);
    const scoreboardCacheAge = date >= new Date().toISOString().slice(0, 10) ? 30 : 900;
    const scoreboardStaleAge = date >= new Date().toISOString().slice(0, 10) ? 600 : 604800;

    try {
      const results = await Promise.allSettled([
        fetchTheSportsDB(date, cache, url.origin),
        cachedJSON(cache, scoreboardKey, scoreboardCacheAge, async () => {
          const feedResults = await settleWithConcurrency(feeds, 4, feed => fetchESPNFeed(feed, date));
          const events = [];
          const failedSources = [];
          const feedDiagnostics = [];
          feedResults.forEach((result, index) => {
            if (result.status === "fulfilled") {
              events.push(...result.value);
              feedDiagnostics.push({ league: feeds[index].league, status: "ok", eventCount: result.value.length });
            } else {
              const message = result.reason?.message || "unavailable";
              failedSources.push(feeds[index].league + ": " + message);
              feedDiagnostics.push({ league: feeds[index].league, status: "error", eventCount: 0, error: message });
            }
          });
          const successfulFeeds = feedResults.filter(result => result.status === "fulfilled").length;
          if (successfulFeeds === 0) throw new Error("All ESPN scoreboard feeds failed.");
          return {
            events,
            failedSources,
            feedDiagnostics,
            successfulFeeds
          };
        }, scoreboardStaleAge)
      ]);

      const scheduleResult = results[0];
      const scoreboardResult = results[1];
      const scheduleEvents = scheduleResult.status === "fulfilled" ? scheduleResult.value.value : [];
      const scoreboard = scoreboardResult.status === "fulfilled" ? scoreboardResult.value.value : {
        events: [], failedSources: feeds.map(feed => feed.league + ": unavailable"), feedDiagnostics: feeds.map(feed => ({ league: feed.league, status: "error", eventCount: 0, error: "Feed unavailable" })), successfulFeeds: 0
      };

      if (scheduleResult.status === "rejected" && scoreboard.successfulFeeds === 0) {
        throw new Error("Sports providers are temporarily unavailable. Please try again.");
      }

      let events = mergeEvents(scheduleEvents, scoreboard.events || []);
      if (requestedSport !== "All") {
        events = events.filter(event => event.sport.toLowerCase() === requestedSport.toLowerCase());
      }
      events.sort((a, b) => {
        const aTime = Date.parse(a.timestamp || (a.date + "T" + (a.time || "00:00:00") + "Z")) || 0;
        const bTime = Date.parse(b.timestamp || (b.date + "T" + (b.time || "00:00:00") + "Z")) || 0;
        return aTime - bTime;
      });

      const liveCount = events.filter(event =>
        event.isLive || /live|in progress|1st half|2nd half|quarter|period/i.test((event.status || "") + " " + (event.progress || ""))
      ).length;
      const providers = [];
      if (scoreboard.successfulFeeds > 0) providers.push("ESPN");
      if (scheduleResult.status === "fulfilled") providers.push("TheSportsDB");

      return json({
        provider: providers.join(" + ") || "Sports data providers",
        date,
        updatedAt: new Date().toISOString(),
        events,
        liveCount,
        sportResults: [...new Set(events.map(event => event.sport))].map(name => ({
          sport: name,
          available: true,
          eventCount: events.filter(event => event.sport === name).length
        })),
        failedSources: [
          ...(scheduleResult.status === "rejected" ? ["TheSportsDB schedules: " + (scheduleResult.reason?.message || "unavailable")] : []),
          ...(scoreboard.failedSources || [])
        ],
        staleData: Boolean(
          (scheduleResult.status === "fulfilled" && scheduleResult.value.stale) ||
          (scoreboardResult.status === "fulfilled" && scoreboardResult.value.stale)
        ),
        diagnostics: {
          theSportsDB: scheduleResult.status === "fulfilled"
            ? { status: scheduleResult.value.stale ? "stale" : "ok", eventCount: scheduleEvents.length }
            : { status: "error", eventCount: 0, error: scheduleResult.reason?.message || "unavailable" },
          espn: scoreboard.feedDiagnostics || [],
          successfulFeeds: scoreboard.successfulFeeds || 0,
          requestedFeeds: feeds.length,
          espnCache: scoreboardResult.status === "fulfilled"
            ? (scoreboardResult.value.stale ? "stale" : scoreboardResult.value.hit ? "hit" : "miss")
            : "unavailable",
          theSportsDBCache: scheduleResult.status === "fulfilled"
            ? (scheduleResult.value.stale ? "stale" : scheduleResult.value.hit ? "hit" : "miss")
            : "unavailable"
        },
        coverageNote: "Live scores are available only for competitions covered by the ESPN scoreboard feeds. TheSportsDB supplies additional fixtures and results."
      }, 200, {
        "cache-control": "no-store",
        "x-streamnova-scoreboard-cache": scoreboardResult.status === "fulfilled" && scoreboardResult.value.hit ? "HIT" : "MISS",
        "x-streamnova-stale-data": (scheduleResult.status === "fulfilled" && scheduleResult.value.stale) ||
          (scoreboardResult.status === "fulfilled" && scoreboardResult.value.stale) ? "true" : "false"
      });
    } catch (error) {
      return json({ error: error?.message || "Could not load sports data.", events: [] }, 502);
    }
  }
};
