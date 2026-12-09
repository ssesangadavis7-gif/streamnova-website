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

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function normaliseTheSportsDB(event) {
  return {
    id: event.idEvent ? "tsdb-" + event.idEvent : "",
    sport: SPORT_NAMES[event.strSport] || event.strSport || "Other",
    eventName: event.strEvent || "",
    league: event.strLeague || "",
    homeTeam: event.strHomeTeam || "",
    awayTeam: event.strAwayTeam || "",
    homeScore: event.intHomeScore ?? null,
    awayScore: event.intAwayScore ?? null,
    status: event.strStatus || (event.intHomeScore != null ? "Result available" : "Scheduled"),
    progress: event.strProgress || "",
    date: event.dateEvent || "",
    time: event.strTime || "",
    timestamp: event.strTimestamp || "",
    venue: event.strVenue || "",
    country: event.strCountry || "",
    thumbnail: event.strEventThumb || event.strThumb || "",
    season: event.strSeason || "",
    dataSource: "TheSportsDB",
    providerEventId: event.idEvent ? String(event.idEvent) : "",
    providerLeagueId: event.idLeague ? String(event.idLeague) : "",
    providerEventId: event.idEvent ? String(event.idEvent) : ""
  };
}


function splitLineup(value) {
  return String(value || "").split(/[,;|]/).map(item => item.trim()).filter(Boolean);
}

function normaliseESPNDetail(payload) {
  const gameInfo = payload?.gameInfo || {};
  const teams = (Array.isArray(payload?.boxscore?.teams) ? payload.boxscore.teams : []).map(item => ({
    name: item?.team?.displayName || item?.team?.name || "Team",
    statistics: (Array.isArray(item?.statistics) ? item.statistics : []).map(stat => ({
      label: stat?.label || stat?.name || "Stat",
      value: stat?.displayValue ?? stat?.value ?? "—"
    }))
  }));
  const playerGroups = (Array.isArray(payload?.rosters) ? payload.rosters : []).map(group => ({
    team: group?.team?.displayName || group?.team?.name || "Team",
    players: (Array.isArray(group?.roster) ? group.roster : []).map(player => ({
      name: player?.athlete?.displayName || player?.displayName || "Player",
      position: player?.position?.abbreviation || player?.athlete?.position?.abbreviation || "",
      jersey: player?.jersey || player?.athlete?.jersey || "",
      starter: Boolean(player?.starter)
    }))
  })).filter(group => group.players.length);
  const broadcastsRaw = Array.isArray(payload?.broadcasts) ? payload.broadcasts
    : Array.isArray(payload?.broadcasts?.items) ? payload.broadcasts.items : [];
  const broadcasts = broadcastsRaw.map(item =>
    typeof item === "string" ? item : item?.names?.join(", ") || item?.name || ""
  ).filter(Boolean);
  const officials = (Array.isArray(gameInfo?.officials) ? gameInfo.officials : [])
    .map(item => item?.fullName || item?.displayName || "").filter(Boolean);
  const scoringPlays = (Array.isArray(payload?.scoringPlays) ? payload.scoringPlays : []).map(play => ({
    text: play?.text || play?.shortText || play?.type?.text || "",
    time: play?.clock?.displayValue || play?.time || "",
    team: play?.team?.displayName || "",
    score: play?.homeScore != null && play?.awayScore != null
      ? String(play.homeScore) + " – " + String(play.awayScore) : ""
  })).filter(play => play.text);
  return {
    provider: "ESPN",
    gameInfo: {
      venue: gameInfo?.venue?.fullName || gameInfo?.venue?.name || "",
      city: gameInfo?.venue?.address?.city || "",
      country: gameInfo?.venue?.address?.country || "",
      attendance: gameInfo?.attendance ?? null,
      referee: officials.join(", ")
    },
    teams,
    playerGroups,
    broadcasts,
    scoringPlays
  };
}

function getProviderArray(payload, keys) {
  for (const key of keys) {
    if (Array.isArray(payload?.[key])) return payload[key];
  }
  return [];
}

function normaliseTheSportsDBDetail(event, lineupPayload, timelinePayload, statsPayload, tvPayload) {
  const lineup = getProviderArray(lineupPayload, ["lineup", "lineups"]);
  const groups = new Map();
  for (const player of lineup) {
    const teamName = player?.strTeam || (String(player?.strHome || "").toLowerCase() === "yes" ? event?.strHomeTeam : event?.strAwayTeam) || "Team";
    if (!groups.has(teamName)) groups.set(teamName, []);
    groups.get(teamName).push({
      name: player?.strPlayer || "Player",
      position: player?.strPosition || "",
      jersey: player?.intSquadNumber ?? "",
      starter: !/yes|true|1/i.test(String(player?.strSubstitute || ""))
    });
  }
  const playerGroups = [...groups.entries()].map(([team, players]) => ({ team, players }));

  const rawStats = getProviderArray(statsPayload, ["eventstats", "statistics", "stats"]);
  const homeStats = [];
  const awayStats = [];
  for (const stat of rawStats) {
    const label = stat?.strStat || stat?.strStatistic || "Statistic";
    if (stat?.intHome !== undefined && stat?.intHome !== null) homeStats.push({ label, value: stat.intHome });
    if (stat?.intAway !== undefined && stat?.intAway !== null) awayStats.push({ label, value: stat.intAway });
  }
  const teams = [];
  if (homeStats.length) teams.push({ name: event?.strHomeTeam || "Home", statistics: homeStats });
  if (awayStats.length) teams.push({ name: event?.strAwayTeam || "Away", statistics: awayStats });

  const rawTimeline = getProviderArray(timelinePayload, ["timeline", "events"]);
  const scoringPlays = rawTimeline.map(item => ({
    text: [item?.strTimeline, item?.strTimelineDetail, item?.strPlayer, item?.strAssist].filter(Boolean).join(" · "),
    time: [item?.intTime ? item.intTime + "'" : "", item?.strPeriod || ""].filter(Boolean).join(" "),
    team: item?.strTeam || "",
    score: ""
  })).filter(item => item.text);

  const rawTV = getProviderArray(tvPayload, ["tvs", "tv", "channels"]);
  const broadcasts = rawTV.map(item => item?.strChannel || item?.strName || "").filter(Boolean);

  return {
    provider: "TheSportsDB",
    gameInfo: {
      venue: event?.strVenue || "",
      city: event?.strCity || "",
      country: event?.strCountry || "",
      attendance: event?.intSpectators || null,
      referee: event?.strOfficial || ""
    },
    teams,
    playerGroups,
    broadcasts,
    scoringPlays
  };
}

function normaliseTheSportsDBStandings(payload) {
  const table = getProviderArray(payload, ["table", "standings"]);
  const entries = table.map(row => ({
    team: row?.strTeam || row?.strTeamName || "Team",
    stats: [
      { name: "played", value: row?.intPlayed ?? "—" },
      { name: "wins", value: row?.intWin ?? "—" },
      { name: "losses", value: row?.intLoss ?? "—" },
      { name: "draws", value: row?.intDraw ?? "—" },
      { name: "goalsfor", value: row?.intGoalsFor ?? "—" },
      { name: "goalsagainst", value: row?.intGoalsAgainst ?? "—" },
      { name: "goaldifference", value: row?.intGoalDifference ?? "—" },
      { name: "points", value: row?.intPoints ?? "—" }
    ]
  }));
  return { provider: "TheSportsDB", groups: entries.length ? [{ name: "League table", entries }] : [] };
}

function normaliseStandings(payload) {
  const groups = (Array.isArray(payload?.children) && payload.children.length
    ? payload.children
    : [{ name: payload?.name || "League", standings: payload?.standings || payload }])
    .map(group => ({
      name: group?.name || group?.abbreviation || "Standings",
      entries: (group?.standings?.entries || group?.entries || []).map(entry => ({
        team: entry?.team?.displayName || entry?.team?.name || "Team",
        stats: (Array.isArray(entry?.stats) ? entry.stats : []).map(stat => ({
          name: String(stat?.name || stat?.abbreviation || "").toLowerCase(),
          label: stat?.shortDisplayName || stat?.displayName || stat?.name || "",
          value: stat?.displayValue ?? stat?.value ?? "—"
        }))
      }))
    })).filter(group => group.entries.length);
  return { provider: "ESPN", groups };
}

function collectESPNCompetitions(payload) {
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

function normaliseESPNMatch(item, feed) {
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
    providerEventId: String(event.id || competition.id || ""),
    providerLeaguePath: feed.path,
    isLive
  };
}

async function cachedJSON(cache, key, maxAgeSeconds, loader) {
  const cacheRequest = new Request(key);
  const saved = await cache.match(cacheRequest);
  if (saved) {
    try {
      return { value: await saved.json(), hit: true };
    } catch {
      await cache.delete(cacheRequest);
    }
  }
  const value = await loader();
  await cache.put(cacheRequest, new Response(JSON.stringify(value), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=" + maxAgeSeconds
    }
  }));
  return { value, hit: false };
}

function eventKey(event) {
  const teams = [event.homeTeam, event.awayTeam]
    .map(value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, ""))
    .filter(Boolean)
    .sort();
  const identity = teams.length
    ? teams.join("|")
    : String(event.eventName || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return event.sport + "|" + event.date + "|" + identity;
}

function mergeEvents(scheduleEvents, scoreboardEvents) {
  const byKey = new Map();
  for (const event of scheduleEvents) byKey.set(eventKey(event), event);
  for (const event of scoreboardEvents) {
    const key = eventKey(event);
    const previous = byKey.get(key);
    byKey.set(key, previous ? { ...previous, ...event } : event);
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
  });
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
        liveScoreFeeds: ESPN_FEEDS.length
      });
    }


    if (url.pathname === "/api/match") {
      if (request.method !== "GET") return json({ error: "Method not allowed" }, 405, { allow: "GET" });
      const source = (url.searchParams.get("source") || "").toLowerCase();
      const id = url.searchParams.get("id") || "";
      if (!/^\d{3,20}$/.test(id)) return json({ error: "A valid provider event ID is required." }, 400);
      try {
        if (source === "espn") {
          const leaguePath = url.searchParams.get("league") || "";
          const feed = ESPN_FEEDS.find(item => item.path === leaguePath);
          if (!feed) return json({ error: "This competition is not supported for match details." }, 400);
          const upstream = new URL("https://site.api.espn.com/apis/site/v2/sports/" + feed.path + "/summary");
          upstream.searchParams.set("event", id);
          const response = await fetch(upstream.toString(), {
            headers: { accept: "application/json" }, signal: AbortSignal.timeout(10000)
          });
          if (!response.ok) return json({ error: "ESPN match details are unavailable (HTTP " + response.status + ")." }, 502);
          return json(normaliseESPNDetail(await response.json()));
        }
        if (source === "tsdb") {
          const base = "https://www.thesportsdb.com/api/v1/json/123/";
          const lookup = async (file, parameter, value) => {
            const upstream = new URL(base + file);
            upstream.searchParams.set(parameter, value);
            const response = await fetch(upstream.toString(), {
              headers: { accept: "application/json" },
              signal: AbortSignal.timeout(10000)
            });
            if (!response.ok) throw new Error(file + " returned HTTP " + response.status);
            return response.json();
          };
          const results = await Promise.allSettled([
            lookup("lookupevent.php", "id", id),
            lookup("lookuplineup.php", "id", id),
            lookup("lookuptimeline.php", "id", id),
            lookup("lookupeventstats.php", "id", id),
            lookup("lookuptv.php", "id", id)
          ]);
          const basePayload = results[0].status === "fulfilled" ? results[0].value : null;
          const event = Array.isArray(basePayload?.events) ? basePayload.events[0] : null;
          if (!event) return json({ error: "TheSportsDB has no additional details for this event." }, 404);
          const valueAt = index => results[index].status === "fulfilled" ? results[index].value : {};
          return json(normaliseTheSportsDBDetail(event, valueAt(1), valueAt(2), valueAt(3), valueAt(4)));
        }
        return json({ error: "Unsupported match detail provider." }, 400);
      } catch (error) {
        return json({ error: error?.message || "Could not load match details." }, 502);
      }
    }

    if (url.pathname === "/api/standings") {
      if (request.method !== "GET") return json({ error: "Method not allowed" }, 405, { allow: "GET" });
      const source = (url.searchParams.get("source") || "espn").toLowerCase();
      const leaguePath = url.searchParams.get("league") || "";
      try {
        if (source === "tsdb") {
          if (!/^\d{1,12}$/.test(leaguePath)) return json({ error: "A valid league ID is required for TheSportsDB standings." }, 400);
          const upstream = new URL("https://www.thesportsdb.com/api/v1/json/123/lookuptable.php");
          upstream.searchParams.set("l", leaguePath);
          const response = await fetch(upstream.toString(), {
            headers: { accept: "application/json" }, signal: AbortSignal.timeout(10000)
          });
          if (!response.ok) return json({ error: "TheSportsDB standings are unavailable (HTTP " + response.status + ")." }, 502);
          return json(normaliseTheSportsDBStandings(await response.json()));
        }
        const feed = ESPN_FEEDS.find(item => item.path === leaguePath);
        if (!feed) return json({ error: "Standings are unavailable for this competition." }, 400);
        const upstream = new URL("https://site.api.espn.com/apis/v2/sports/" + feed.path + "/standings");
        const response = await fetch(upstream.toString(), {
          headers: { accept: "application/json" }, signal: AbortSignal.timeout(10000)
        });
        if (!response.ok) return json({ error: "ESPN standings are unavailable (HTTP " + response.status + ")." }, 502);
        return json(normaliseStandings(await response.json()));
      } catch (error) {
        return json({ error: error?.message || "Could not load standings." }, 502);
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

    try {
      const results = await Promise.allSettled([
        fetchTheSportsDB(date, cache, url.origin),
        cachedJSON(cache, scoreboardKey, scoreboardCacheAge, async () => {
          const feedResults = await Promise.allSettled(feeds.map(feed => fetchESPNFeed(feed, date)));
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
          return {
            events,
            failedSources,
            feedDiagnostics,
            successfulFeeds: feedResults.filter(result => result.status === "fulfilled").length
          };
        })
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
        diagnostics: {
          theSportsDB: scheduleResult.status === "fulfilled"
            ? { status: "ok", eventCount: scheduleEvents.length }
            : { status: "error", eventCount: 0, error: scheduleResult.reason?.message || "unavailable" },
          espn: scoreboard.feedDiagnostics || [],
          successfulFeeds: scoreboard.successfulFeeds || 0,
          requestedFeeds: feeds.length
        },
        coverageNote: "Live scores are available only for competitions covered by the ESPN scoreboard feeds. TheSportsDB supplies additional fixtures and results."
      }, 200, {
        "cache-control": "no-store",
        "x-streamnova-scoreboard-cache": scoreboardResult.status === "fulfilled" && scoreboardResult.value.hit ? "HIT" : "MISS"
      });
    } catch (error) {
      return json({ error: error?.message || "Could not load sports data.", events: [] }, 502);
    }
  }
};
