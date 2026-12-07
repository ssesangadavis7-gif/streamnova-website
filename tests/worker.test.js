import { afterEach, describe, expect, it, vi } from 'vitest';
import worker, {
  collectESPNCompetitions,
  mergeEvents,
  cachedJSON,
  loadHighlights,
  safeMediaItem,
  normaliseESPNMatch,
  normaliseTheSportsDB,
  validDate
} from '../worker.js';

const feed = {
  sport: 'Football',
  league: 'English Premier League',
  path: 'soccer/eng.1'
};

const espnEvent = {
  id: 'event-100',
  name: 'Arsenal vs Chelsea',
  date: '2026-12-08T19:00:00Z',
  league: { name: 'Premier League' },
  competitions: [{
    id: 'competition-100',
    date: '2026-12-08T19:00:00Z',
    status: {
      type: { state: 'in', detail: '1st Half' },
      period: 1,
      displayClock: '32:14'
    },
    competitors: [
      { homeAway: 'home', score: '1', team: { displayName: 'Arsenal', logo: 'https://images.example.test/arsenal.svg' } },
      { homeAway: 'away', score: '0', team: { displayName: 'Chelsea', logos: [{ href: 'https://images.example.test/chelsea.svg', rel: ['default'] }] } }
    ],
    venue: { fullName: 'Emirates Stadium', address: { country: 'England' } }
  }]
};

function makeMemoryCache() {
  const entries = new Map();
  return {
    match: vi.fn(async request => {
      const stored = entries.get(request.url);
      return stored ? stored.clone() : undefined;
    }),
    put: vi.fn(async (request, response) => {
      entries.set(request.url, response.clone());
    }),
    delete: vi.fn(async request => entries.delete(request.url))
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('secure media URLs', () => {
  it('only accepts explicitly authorised HTTPS highlight entries', () => {
    expect(safeMediaItem({
      id:'clip-1',
      title:'Match highlights',
      authorized:true,
      videoUrl:'https://media.example.test/highlights/master.m3u8',
      thumbnail:'https://images.example.test/clip.jpg'
    }, 'Example Media')).toMatchObject({
      id:'clip-1',
      title:'Match highlights',
      videoUrl:'https://media.example.test/highlights/master.m3u8',
      thumbnail:'https://images.example.test/clip.jpg',
      provider:'Example Media',
      authorized:true
    });

    expect(safeMediaItem({
      authorized:false,
      videoUrl:'https://media.example.test/private.m3u8',
      thumbnail:'https://images.example.test/clip.jpg'
    }, 'Example Media')).toBeNull();
  });

  it('rejects insecure, malformed and incomplete highlight URLs', () => {
    expect(safeMediaItem({
      authorized:true,
      videoUrl:'http://media.example.test/clip.mp4',
      thumbnail:'https://images.example.test/clip.jpg'
    }, 'Example Media')).toBeNull();
    expect(safeMediaItem({
      authorized:true,
      videoUrl:'javascript:alert(1)',
      thumbnail:'https://images.example.test/clip.jpg'
    }, 'Example Media')).toBeNull();
    expect(safeMediaItem({
      authorized:true,
      videoUrl:'https://media.example.test/clip.mp4',
      thumbnail:'http://images.example.test/clip.jpg'
    }, 'Example Media')).toBeNull();
  });

  it('returns an unconfigured state without calling an upstream provider', async () => {
    const result = await loadHighlights({}, makeMemoryCache(), 'https://streamnova.test');
    expect(result).toMatchObject({
      configured:false,
      provider:'',
      highlights:[],
      message:'No authorised highlights provider has been configured yet.'
    });
  });
});

describe('stale cache fallback', () => {
  it('returns previously cached data when a provider refresh fails', async () => {
    const cache = makeMemoryCache();
    const key = 'https://streamnova.test/__streamnova_cache/test';
    const fresh = new Request(key);
    const stale = new Request(key + '?__sn_stale=1');
    await cache.put(stale, new Response(JSON.stringify({ events:[{ id:'old-event' }] })));

    const result = await cachedJSON(cache, key, 30, async () => {
      throw new Error('Provider timeout');
    }, 600);

    expect(result).toMatchObject({
      value:{ events:[{ id:'old-event' }] },
      hit:false,
      stale:true,
      staleError:'Provider timeout'
    });
  });

  it('stores a fresh response in normal and stale cache keys', async () => {
    const cache = makeMemoryCache();
    const key = 'https://streamnova.test/__streamnova_cache/fresh';
    const result = await cachedJSON(cache,key,30,async()=>({ok:true}),600);

    expect(result).toMatchObject({value:{ok:true},hit:false,stale:false});
    expect(cache.put).toHaveBeenCalledTimes(2);
  });
});

describe('date validation', () => {
  it('accepts real ISO calendar dates, including leap days', () => {
    expect(validDate('2024-02-29')).toBe(true);
    expect(validDate('2026-12-08')).toBe(true);
  });

  it('rejects impossible dates and non-ISO formats', () => {
    expect(validDate('2023-02-29')).toBe(false);
    expect(validDate('2026-13-01')).toBe(false);
    expect(validDate('08-12-2026')).toBe(false);
    expect(validDate('2026-2-08')).toBe(false);
  });
});

describe('provider normalisation', () => {
  it('normalises TheSportsDB event data without losing zero scores', () => {
    const event = normaliseTheSportsDB({
      idEvent: '12345',
      strSport: 'Soccer',
      strEvent: 'Arsenal vs Chelsea',
      strLeague: 'English Premier League',
      strHomeTeam: 'Arsenal',
      strAwayTeam: 'Chelsea',
      strHomeTeamBadge: 'https://images.example.test/arsenal.png',
      strAwayTeamBadge: 'https://images.example.test/chelsea.png',
      intHomeScore: 0,
      intAwayScore: 2,
      dateEvent: '2026-12-08',
      strEventThumb: 'https://images.example.test/event.jpg'
    });

    expect(event).toMatchObject({
      id: 'tsdb-12345',
      sport: 'Football',
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      homeTeamLogo: 'https://images.example.test/arsenal.png',
      awayTeamLogo: 'https://images.example.test/chelsea.png',
      homeScore: 0,
      awayScore: 2,
      thumbnail: 'https://images.example.test/event.jpg',
      dataSource: 'TheSportsDB'
    });
  });

  it('normalises ESPN teams, scores, venue and live match status', () => {
    const matches = collectESPNCompetitions({ events: [espnEvent] });
    expect(matches).toHaveLength(1);

    const event = normaliseESPNMatch(matches[0], feed);
    expect(event).toMatchObject({
      id: 'espn-competition-100',
      sport: 'Football',
      league: 'Premier League',
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      homeTeamLogo: 'https://images.example.test/arsenal.svg',
      awayTeamLogo: 'https://images.example.test/chelsea.svg',
      homeScore: '1',
      awayScore: '0',
      status: 'Live',
      isLive: true,
      progress: 'Period 1 · 32:14',
      venue: 'Emirates Stadium',
      country: 'England',
      dataSource: 'ESPN'
    });
  });

  it('collects competitions from both event competitions and groupings', () => {
    const payload = {
      events: [{
        ...espnEvent,
        groupings: [{
          competitions: [{ id: 'grouped-competition', competitors: [] }]
        }]
      }]
    };

    expect(collectESPNCompetitions(payload)).toHaveLength(2);
  });
});

describe('event merging', () => {
  it('merges the same fixture even when providers list teams in opposite order', () => {
    const schedule = [{
      id: 'tsdb-1',
      sport: 'Football',
      date: '2026-12-08',
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      homeScore: null,
      awayScore: null,
      status: 'Scheduled'
    }];
    const scoreboard = [{
      id: 'espn-1',
      sport: 'Football',
      date: '2026-12-08',
      homeTeam: 'Chelsea',
      awayTeam: 'Arsenal',
      homeScore: '2',
      awayScore: '1',
      status: 'Final'
    }];

    const result = mergeEvents(schedule, scoreboard);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: 'espn-1',
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      homeScore: '1',
      awayScore: '2',
      status: 'Final'
    });
  });

  it('preserves schedule images when the scoreboard provider has no logo URLs', () => {
    const schedule = [{
      sport: 'Football',
      date: '2026-12-08',
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      homeTeamLogo: 'https://images.example.test/arsenal.png',
      awayTeamLogo: 'https://images.example.test/chelsea.png',
      thumbnail: 'https://images.example.test/match.jpg'
    }];
    const scoreboard = [{
      sport: 'Football',
      date: '2026-12-08',
      homeTeam: 'Chelsea',
      awayTeam: 'Arsenal',
      homeTeamLogo: '',
      awayTeamLogo: '',
      thumbnail: ''
    }];

    expect(mergeEvents(schedule, scoreboard)[0]).toMatchObject({
      homeTeamLogo: 'https://images.example.test/arsenal.png',
      awayTeamLogo: 'https://images.example.test/chelsea.png',
      thumbnail: 'https://images.example.test/match.jpg'
    });
  });

  it('swaps provider badges with the team when event ordering is reversed', () => {
    const schedule = [{
      sport: 'Football',
      date: '2026-12-08',
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      homeTeamLogo: 'https://images.example.test/arsenal.png',
      awayTeamLogo: 'https://images.example.test/chelsea.png'
    }];
    const scoreboard = [{
      sport: 'Football',
      date: '2026-12-08',
      homeTeam: 'Chelsea',
      awayTeam: 'Arsenal',
      homeScore: '0',
      awayScore: '3',
      homeTeamLogo: 'https://images.example.test/chelsea-new.png',
      awayTeamLogo: 'https://images.example.test/arsenal-new.png'
    }];

    expect(mergeEvents(schedule, scoreboard)[0]).toMatchObject({
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      homeScore: '3',
      awayScore: '0',
      homeTeamLogo: 'https://images.example.test/arsenal-new.png',
      awayTeamLogo: 'https://images.example.test/chelsea-new.png'
    });
  });

  it('keeps unrelated fixtures separate', () => {
    const first = { sport: 'Football', date: '2026-12-08', homeTeam: 'Arsenal', awayTeam: 'Chelsea' };
    const second = { sport: 'Football', date: '2026-12-08', homeTeam: 'Liverpool', awayTeam: 'Everton' };
    expect(mergeEvents([first], [second])).toHaveLength(2);
  });
});

describe('Worker API', () => {
  it('returns a health response without contacting providers', async () => {
    const response = await worker.fetch(new Request('https://streamnova.test/api/health'), {});
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      ok: true,
      service: 'StreamNova sports data',
      providers: ['ESPN public scoreboards', 'TheSportsDB schedules']
    });
  });

  it('serves an unconfigured highlights response without attempting an upstream request', async () => {
    const cache = makeMemoryCache();
    vi.stubGlobal('caches', { default: cache });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await worker.fetch(
      new Request('https://streamnova.test/api/highlights'),
      {}
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      configured:false,
      provider:'',
      highlights:[],
      message:'No authorised highlights provider has been configured yet.'
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects non-GET requests to the highlights endpoint', async () => {
    const response = await worker.fetch(
      new Request('https://streamnova.test/api/highlights', { method:'POST' }),
      {}
    );
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('GET');
  });

  it('loads only authorised HTTPS highlights from a configured provider', async () => {
    const cache = makeMemoryCache();
    vi.stubGlobal('caches', { default: cache });
    const fetchMock = vi.fn(async (input, init) => {
      expect(new URL(input).href).toBe('https://media.example.test/api/highlights');
      expect(init.headers.authorization).toBe('Bearer test-token');
      return new Response(JSON.stringify({
        authorized:true,
        provider:'Example Sports Media',
        highlights:[
          {
            id:'allowed-clip',
            authorized:true,
            title:'Final whistle highlights',
            videoUrl:'https://media.example.test/video/clip.m3u8',
            thumbnail:'https://images.example.test/clip.jpg'
          },
          {
            id:'blocked-clip',
            authorized:false,
            title:'Unverified clip',
            videoUrl:'https://media.example.test/video/private.m3u8',
            thumbnail:'https://images.example.test/private.jpg'
          }
        ]
      }), { status:200, headers:{'content-type':'application/json'} });
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await loadHighlights({
      MEDIA_PROVIDER_URL:'https://media.example.test/api/highlights',
      MEDIA_PROVIDER_TOKEN:'test-token'
    }, cache, 'https://streamnova.test');

    expect(result.configured).toBe(true);
    expect(result.provider).toBe('Example Sports Media');
    expect(result.highlights).toHaveLength(1);
    expect(result.highlights[0].id).toBe('allowed-clip');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid dates before accessing cache or providers', async () => {
    const response = await worker.fetch(
      new Request('https://streamnova.test/api/events?date=2026-02-30&sport=Football'),
      {}
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: 'Use a real date in YYYY-MM-DD format.' });
  });

  it('rejects unsupported sports before accessing cache or providers', async () => {
    const response = await worker.fetch(
      new Request('https://streamnova.test/api/events?date=2026-12-08&sport=Hockey'),
      {}
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: 'Unsupported sport filter.' });
  });

  it('allows only GET requests to the events endpoint', async () => {
    const response = await worker.fetch(
      new Request('https://streamnova.test/api/events?date=2026-12-08', { method: 'POST' }),
      {}
    );

    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('GET');
  });

  it('returns normalised fixtures and reuses cached provider responses', async () => {
    const cache = makeMemoryCache();
    vi.stubGlobal('caches', { default: cache });
    const fetchMock = vi.fn(async input => {
      const url = new URL(input);

      if (url.hostname === 'www.thesportsdb.com') {
        return new Response(JSON.stringify({ events: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' }
        });
      }

      if (url.hostname === 'site.api.espn.com') {
        const isPremierLeague = url.pathname.includes('/soccer/eng.1/');
        return new Response(JSON.stringify({ events: isPremierLeague ? [espnEvent] : [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' }
        });
      }

      return new Response('Unexpected provider', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const requestUrl = 'https://streamnova.test/api/events?date=2026-12-08&sport=Football';
    const firstResponse = await worker.fetch(new Request(requestUrl), {});
    const firstBody = await firstResponse.json();

    expect(firstResponse.status).toBe(200);
    expect(firstBody.events).toHaveLength(1);
    expect(firstBody.events[0]).toMatchObject({
      homeTeam: 'Arsenal',
      awayTeam: 'Chelsea',
      status: 'Live',
      isLive: true
    });
    expect(firstBody.diagnostics.successfulFeeds).toBe(7);

    const requestCountAfterFirstLoad = fetchMock.mock.calls.length;
    const secondResponse = await worker.fetch(new Request(requestUrl), {});
    const secondBody = await secondResponse.json();

    expect(secondResponse.status).toBe(200);
    expect(secondBody.events).toHaveLength(1);
    expect(secondResponse.headers.get('x-streamnova-scoreboard-cache')).toBe('HIT');
    expect(fetchMock).toHaveBeenCalledTimes(requestCountAfterFirstLoad);
  });
});
