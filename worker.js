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
      "cache-control": "public, max-age=300",
      "x-content-type-options": "nosniff",
      ...extraHeaders
    }
  });
}
function validDate(value) { return /^\\d{4}-\\d{2}-\\d{2}$/.test(value || ""); }
function normaliseEvent(event) {
  return {
    id: event.idEvent || "",
    sport: SPORT_NAMES[event.strSport] || event.strSport || "Other",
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
    if (url.pathname === "/api/health") return json({ok:true,service:"StreamNova sports data",provider:"TheSportsDB"});
    if (url.pathname !== "/api/events") return env.ASSETS.fetch(request);
    if (request.method !== "GET") return json({error:"Method not allowed"},405,{allow:"GET"});

    const date=url.searchParams.get("date")||new Date().toISOString().slice(0,10);
    const requestedSport=url.searchParams.get("sport")||"All";
    if(!validDate(date)) return json({error:"Use a date in YYYY-MM-DD format."},400);

    // Cache the provider's full day once per date. The free schedule endpoint is
    // request-limited, so sport filters must not trigger separate upstream calls.
    const cacheUrl=new URL("/__streamnova_cache/events",url.origin);
    cacheUrl.searchParams.set("date",date);
    const cacheKey=new Request(cacheUrl.toString());
    const cache=caches.default;
    let rawPayload;
    const cached=await cache.match(cacheKey);
    if(cached) {
      try { rawPayload=await cached.json(); } catch { rawPayload=null; }
    }
    if(!rawPayload) {
      const upstream=new URL("https://www.thesportsdb.com/api/v1/json/123/eventsday.php");
      upstream.searchParams.set("d",date);
      try {
        const response=await fetch(upstream.toString(),{headers:{accept:"application/json"}});
        if(!response.ok) return json({error:"Sports data provider returned an error.",events:[]},502);
        rawPayload=await response.json();
        const cacheResponse=new Response(JSON.stringify(rawPayload),{
          headers:{"content-type":"application/json","cache-control":"public, max-age=21600"}
        });
        await cache.put(cacheKey,cacheResponse);
      } catch {
        return json({error:"Could not reach the sports data provider.",events:[]},502);
      }
    }

    let events=Array.isArray(rawPayload.events)?rawPayload.events.map(normaliseEvent):[];
    if(requestedSport!=="All") events=events.filter(event=>event.sport.toLowerCase()===requestedSport.toLowerCase());
    events.sort((a,b)=>{
      const at=Date.parse(a.timestamp||a.date+"T"+(a.time||"00:00:00")+"Z")||0;
      const bt=Date.parse(b.timestamp||b.date+"T"+(b.time||"00:00:00")+"Z")||0;
      return at-bt;
    });
    const sports=[...new Set(events.map(event=>event.sport))];
    return json({
      provider:"TheSportsDB",
      date,
      updatedAt:new Date().toISOString(),
      events,
      sportResults:sports.map(name=>({sport:name,available:true,eventCount:events.filter(e=>e.sport===name).length})),
      failedSports:[]
    },200,{"cache-control":"public, max-age=300","x-streamnova-cache":cached?"HIT":"MISS"});
  }
};
