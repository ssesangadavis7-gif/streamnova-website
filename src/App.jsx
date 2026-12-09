import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import dashjs from 'dashjs';
import MatchCentre from './MatchCentre.jsx';


const ESPN_BROWSER_FEEDS = [
  { sport: 'Football', league: 'English Premier League', path: 'soccer/eng.1' },
  { sport: 'Football', league: 'La Liga', path: 'soccer/esp.1' },
  { sport: 'Football', league: 'Bundesliga', path: 'soccer/ger.1' },
  { sport: 'Football', league: 'Serie A', path: 'soccer/ita.1' },
  { sport: 'Football', league: 'Ligue 1', path: 'soccer/fra.1' },
  { sport: 'Football', league: 'UEFA Champions League', path: 'soccer/uefa.champions' },
  { sport: 'Football', league: 'Major League Soccer', path: 'soccer/usa.1' },
  { sport: 'Basketball', league: 'NBA', path: 'basketball/nba' },
  { sport: 'Basketball', league: 'WNBA', path: 'basketball/wnba' }
];
async function loadESPNInBrowser(date, selectedSport) {
  const feeds = ESPN_BROWSER_FEEDS.filter(feed => selectedSport === 'All' || feed.sport === selectedSport);
  const results = await Promise.allSettled(feeds.map(async feed => {
    const params = new URLSearchParams({ dates: date.replaceAll('-', ''), limit: '100' });
    const response = await fetch('https://site.api.espn.com/apis/site/v2/sports/' + feed.path + '/scoreboard?' + params);
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const payload = await response.json();
    if (!Array.isArray(payload.events)) throw new Error('Unexpected ESPN response');
    return payload.events.flatMap(event => (event.competitions || []).map(competition => {
      const competitors = competition.competitors || [];
      const home = competitors.find(team => team.homeAway === 'home') || competitors[0] || {};
      const away = competitors.find(team => team.homeAway === 'away') || competitors[1] || {};
      const statusType = (competition.status || event.status || {}).type || {};
      const state = statusType.state || '';
      const detail = statusType.detail || statusType.description || statusType.shortDetail || '';
      const live = state === 'in' || /live|in progress/i.test(detail);
      const dateTime = competition.date || event.date || '';
      const venue = competition.venue || {};
      return {
        id: 'espn-browser-' + (competition.id || event.id || feed.path + dateTime),
        sport: feed.sport,
        eventName: competition.name || competition.shortName || event.name || feed.league,
        league: event.league?.name || feed.league,
        homeTeam: home.team?.displayName || home.displayName || '',
        awayTeam: away.team?.displayName || away.displayName || '',
        homeScore: home.score ?? null,
        awayScore: away.score ?? null,
        status: live ? 'Live' : detail || (state === 'post' ? 'Final' : 'Scheduled'),
        progress: (competition.status || event.status || {}).displayClock || '',
        date: dateTime.slice(0, 10),
        time: dateTime.includes('T') ? dateTime.slice(11, 19) : '',
        timestamp: dateTime,
        venue: venue.fullName || '',
        country: venue.address?.country || '',
        dataSource: 'ESPN',
        providerEventId: String(competition.id || event.id || ''),
        providerLeaguePath: feed.path,
        isLive: live
      };
    }));
  }));
  const events = [];
  const errors = [];
  results.forEach((result, index) => {
    if (result.status === 'fulfilled') events.push(...result.value);
    else errors.push(feeds[index].league + ': ' + (result.reason?.message || 'unavailable'));
  });
  return { events, errors, successfulFeeds: results.filter(result => result.status === 'fulfilled').length };
}
function mergeSportsEvents(primary, secondary) {
  const map = new Map();
  for (const event of [...primary, ...secondary]) {
    const teams = [event.homeTeam, event.awayTeam].map(v => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '')).filter(Boolean).sort();
    const key = event.sport + '|' + event.date + '|' + (teams.length ? teams.join('|') : String(event.eventName || '').toLowerCase());
    const previous = map.get(key);
    map.set(key, previous ? { ...previous, ...event } : event);
  }
  return [...map.values()];
}

const SPORTS = ['All', 'Football', 'Basketball', 'Tennis', 'Cricket', 'Motorsport', 'Rugby', 'Athletics'];
const SPORT_MARKS = { Football: 'FOOTBALL', Basketball: 'BASKETBALL', Tennis: 'TENNIS', Cricket: 'CRICKET', Motorsport: 'MOTORSPORT', Rugby: 'RUGBY', Athletics: 'ATHLETICS' };
const localToday = () => {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
};
const formatTime = event => {
  const stamp = event.timestamp ? new Date(event.timestamp) : new Date(event.date + 'T' + (event.time || '00:00:00'));
  return Number.isNaN(stamp.getTime()) ? 'Time not supplied' : stamp.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
};
const scoreExists = event => event.homeScore !== null && event.awayScore !== null && event.homeScore !== '' && event.awayScore !== '';

export default function App() {
  const [tab,setTab] = useState('Home');
  const [sport,setSport] = useState('All');
  const [date,setDate] = useState(localToday);
  const [events,setEvents] = useState([]);
  const [sportResults,setSportResults] = useState([]);
  const [failedSports,setFailedSports] = useState([]);
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState('');
  const [updatedAt,setUpdatedAt] = useState('');
  const [liveCount,setLiveCount] = useState(0);
  const [provider,setProvider] = useState('');
  const [coverageNote,setCoverageNote] = useState('');
  const [query,setQuery] = useState('');
  const [saved,setSaved] = useState(()=>{try{return JSON.parse(localStorage.getItem('sn-saved')||'[]')}catch{return[]}});
  const [saver,setSaver] = useState(()=>localStorage.getItem('sn-data-saver')==='true');
  const [playlist,setPlaylist] = useState([]);
  const [playlistName,setPlaylistName] = useState('');
  const [selected,setSelected] = useState(null);
  const [matchEvent,setMatchEvent] = useState(null);
  const [toast,setToast] = useState('');
  const videoRef = useRef(null);
  const hlsRef = useRef(null);
  const dashRef = useRef(null);
  const [isPlaying,setIsPlaying] = useState(false);

  useEffect(()=>{localStorage.setItem('sn-saved',JSON.stringify(saved))},[saved]);
  useEffect(()=>{localStorage.setItem('sn-data-saver',String(saver))},[saver]);
  useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(''),3200);return()=>clearTimeout(t)},[toast]);

  const loadEvents = useCallback(async()=>{
    setLoading(true);setError('');
    const params = new URLSearchParams({date,sport});
    const [backendResult, espnResult] = await Promise.allSettled([
      fetch('/api/events?'+params.toString(),{headers:{accept:'application/json'}}).then(async response=>{
        const data=await response.json();
        if(!response.ok) throw new Error(data.error || 'StreamNova data service returned HTTP '+response.status);
        return data;
      }),
      loadESPNInBrowser(date,sport)
    ]);
    const backend = backendResult.status==='fulfilled' ? backendResult.value : null;
    const espn = espnResult.status==='fulfilled' ? espnResult.value : {events:[],errors:['Direct ESPN request failed'],successfulFeeds:0};
    const scheduleEvents = Array.isArray(backend?.events) ? backend.events : [];
    const combined = mergeSportsEvents(scheduleEvents,espn.events);
    setEvents(combined);
    setSportResults(backend?.sportResults||[]);
    const failures = [
      ...(backend?.failedSources||[]),
      ...espn.errors,
      ...(backendResult.status==='rejected' ? ['StreamNova API: '+(backendResult.reason?.message||'unavailable')] : [])
    ];
    setFailedSports(failures);
    setUpdatedAt(backend?.updatedAt||new Date().toISOString());
    setLiveCount(combined.filter(event=>event.isLive || /live|in progress|1st half|2nd half|quarter|period/i.test((event.status||'')+' '+(event.progress||''))).length);
    setProvider([espn.successfulFeeds>0?'ESPN (browser direct)':null,backend?.provider||null].filter(Boolean).join(' + ')||'Sports data providers');
    setCoverageNote(backend?.coverageNote||'ESPN browser scoreboards cover selected football and basketball leagues. Additional fixtures depend on TheSportsDB availability. Coverage varies by competition.');
    if(combined.length===0 && failures.length>0) setError('Sports feeds could not return data. See provider diagnostics below for the exact errors.');
    setLoading(false);
  },[date,sport]);

  useEffect(()=>{loadEvents()},[loadEvents]);

  // Refresh today's scoreboard automatically; historical dates stay manual.
  useEffect(()=>{
    if(date!==localToday()) return;
    const timer=setInterval(()=>loadEvents(),60000);
    return ()=>clearInterval(timer);
  },[date,loadEvents]);
  const visibleEvents = useMemo(()=>events.filter(e=>([e.eventName,e.homeTeam,e.awayTeam,e.league,e.sport].join(' ').toLowerCase().includes(query.toLowerCase()))),[events,query]);
  const nav=['Home','Sports','Scores','Live TV','My List','Help'];
  const toggleSaved = id => setSaved(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);

  function importPlaylist(file) {
    if(!file)return;
    const reader=new FileReader();
    reader.onload=()=>{
      const lines=String(reader.result||'').split(/\r?\n/);
      const channels=[];let current={name:'',logo:'',group:''};
      for(const raw of lines){
        const line=raw.trim();
        if(line.startsWith('#EXTINF:')){
          const comma=line.lastIndexOf(',');
          current={name:comma>=0?line.slice(comma+1).trim():'Unnamed channel',logo:(line.match(/tvg-logo="([^"]*)"/i)||[])[1]||'',group:(line.match(/group-title="([^"]*)"/i)||[])[1]||'General'};
        } else if(line && !line.startsWith('#') && /^https?:\/\//i.test(line)){
          channels.push({...current,url:line,id:line+'-'+channels.length});current={name:'',logo:'',group:''};
        }
      }
      setPlaylist(channels);setPlaylistName(file.name);
      setToast(channels.length+' channels imported from your playlist.');
      setTab('Live TV');
    };
    reader.onerror=()=>setToast('Could not read that playlist file.');
    reader.readAsText(file);
  }

  // Attach the selected stream after React has rendered the video element.
  useEffect(()=>{
    if(!selected) return;
    const video=videoRef.current;
    if(!video) return;
    let cancelled=false;
    const url=String(selected.url||'').trim();
    let parsedUrl;
    try { parsedUrl=new URL(url); } catch { parsedUrl=null; }
    if(!parsedUrl || !['http:','https:'].includes(parsedUrl.protocol)){
      setToast('This playlist entry does not contain a valid web video URL.');
      return;
    }
    const streamUrl=url.split('?')[0].toLowerCase();
    const play=()=>video.play().then(()=>{if(!cancelled)setIsPlaying(true)}).catch(()=>{
      if(!cancelled)setToast('Press Play in the video controls. If it still fails, the provider may block playback or require access.');
    });
    if(hlsRef.current){hlsRef.current.destroy();hlsRef.current=null;}
    if(dashRef.current){dashRef.current.reset();dashRef.current=null;}
    video.pause();
    video.removeAttribute('src');
    video.load();
    video.onerror=()=>{if(!cancelled)setToast('Video could not load. Check the stream URL, provider permissions and CORS settings.');};
    if(streamUrl.endsWith('.mpd')){
      const player=dashjs.MediaPlayer().create();
      dashRef.current=player;
      player.updateSettings({streaming:{buffer:{bufferTimeDefault:saver?8:20,bufferTimeAtTopQuality:saver?12:30}}});
      player.on(dashjs.MediaPlayer.events.STREAM_INITIALIZED,play);
      player.on(dashjs.MediaPlayer.events.PLAYBACK_STARTED,()=>{if(!cancelled)setIsPlaying(true)});
      player.on(dashjs.MediaPlayer.events.ERROR,()=>{if(!cancelled)setToast('DASH playback failed. Check that the source is active and allows playback from this website.')});
      player.initialize(video,url,false);
    } else if(streamUrl.endsWith('.m3u8') && Hls.isSupported()){
      const hls=new Hls({capLevelToPlayerSize:true,maxBufferLength:saver?12:30,maxMaxBufferLength:saver?24:60,startLevel:saver?0:-1});
      hlsRef.current=hls;
      hls.on(Hls.Events.MANIFEST_PARSED,play);
      hls.on(Hls.Events.ERROR,(_,data)=>{
        if(data.fatal&&!cancelled)setToast('HLS playback failed. The stream may be offline, blocked by CORS, or unavailable to your account.');
      });
      hls.loadSource(url);
      hls.attachMedia(video);
    } else {
      video.src=url;
      play();
    }
    return ()=>{
      cancelled=true;
      video.pause();
      video.removeAttribute('src');
      video.load();
      if(hlsRef.current){hlsRef.current.destroy();hlsRef.current=null;}
      if(dashRef.current){dashRef.current.reset();dashRef.current=null;}
    };
  },[selected,saver]);

  function playChannel(channel) {
    setIsPlaying(false);
    setSelected(channel);
  }
  function closePlayer(){if(hlsRef.current){hlsRef.current.destroy();hlsRef.current=null;}if(dashRef.current){dashRef.current.reset();dashRef.current=null;}if(videoRef.current){videoRef.current.pause();videoRef.current.removeAttribute('src');videoRef.current.load();}setSelected(null);setIsPlaying(false);}
  useEffect(()=>()=>{if(hlsRef.current)hlsRef.current.destroy();if(dashRef.current)dashRef.current.reset()},[]);

  return <div className="shell">
    <aside className="sidebar">
      <div className="brand"><img src="/streamnova-mark.svg" alt=""/><b>Stream<span>Nova</span></b></div>
      <small>YOUR SPORTS HUB</small>
      {nav.map(n=><button key={n} className={tab===n?'active':''} onClick={()=>setTab(n)}>{n}</button>)}
      <div className="saver" role="button" tabIndex="0" onClick={()=>setSaver(v=>!v)} onKeyDown={e=>e.key==='Enter'&&setSaver(v=>!v)}><b>Data Saver</b><span>{saver?'ON':'OFF'} · {saver?'reduced buffering':'standard playback'}</span></div>
    </aside>
    <main>
      <header><button className="mobile" onClick={()=>setTab('Home')}>☰</button><span>StreamNova / <b>{tab}</b></span><input aria-label="Search" placeholder="Search teams, leagues or sports" value={query} onChange={e=>setQuery(e.target.value)}/><button onClick={loadEvents} aria-label="Refresh data">↻</button></header>
      <section className="content">
        <div className="eyebrow">GLOBAL SPORTS INFORMATION</div>
        <h1>{tab==='Home'?'Every game. One destination.':tab}</h1>
        <p className="sub">Live scores from available ESPN scoreboard feeds, with additional fixtures from TheSportsDB. Today's scores refresh automatically every 60 seconds.</p>
        {tab==='Home'&&<div className="hero"><div><small>SPORTS DATA, UPDATED FROM THE PROVIDER</small><h2>Follow every<br/><em>moment.</em></h2><p>Browse actual scheduled events across the sports supported by our data provider.</p><button onClick={()=>setTab('Sports')}>Browse sports ↗</button></div><div className="orb">SN</div></div>}
        {(tab==='Home'||tab==='Sports'||tab==='Scores')&&<>
          <div className="section-head filters"><h2>{tab==='Scores'?'Match results & scores':'Sports events'}</h2><div className="filter-controls"><input aria-label="Choose date" type="date" value={date} onChange={e=>setDate(e.target.value)}/><select value={sport} onChange={e=>setSport(e.target.value)}>{SPORTS.map(s=><option key={s}>{s}</option>)}</select><button onClick={loadEvents}>Refresh</button></div></div>
          <div className="sport-pills">{SPORTS.map(s=><button key={s} className={sport===s?'chosen':''} onClick={()=>setSport(s)}>{s}</button>)}</div>
          <div className="data-meta"><span>{loading?'Updating sports data…':events.length+' events · '+liveCount+' live now'}</span><span>{updatedAt?'Updated '+new Date(updatedAt).toLocaleTimeString()+' · '+provider:''}</span></div>
          {error&&<div className="notice error"><b>Sports data unavailable</b><p>{error}</p><button onClick={loadEvents}>Try again</button></div>}
          {!loading&&!error&&visibleEvents.length===0&&<div className="empty"><h3>No events returned for this selection</h3><p>The data provider has no listed fixtures for this sport and date, or the search has no matches. Try another date or sport.</p></div>}
          <div className="cards">{visibleEvents.map(event=><EventCard key={event.id||event.eventName} event={event} saved={saved.includes(event.id)} onSave={()=>toggleSaved(event.id)} onDetails={()=>setMatchEvent(event)}/>)}</div>
          {failedSports.length>0&&<p className="note">Data could not be retrieved for: {failedSports.join(', ')}.</p>}
          <p className="note">{coverageNote||'Sources: ESPN scoreboard feeds and TheSportsDB schedules. Coverage varies by competition; today’s scores refresh every 60 seconds.'} Broadcast video is not included.</p>
          {failedSports.length>0&&<details className="provider-errors"><summary>Provider diagnostics ({failedSports.length})</summary><ul>{failedSports.map((item,index)=><li key={index}>{item}</li>)}</ul></details>}
        </>}
        {tab==='Live TV'&&<><div className="section-head"><h2>Your TV playlist</h2></div><div className="help"><h3>Import your M3U / M3U8 playlist</h3><p>Select a playlist from a broadcaster or service you are authorised to access. StreamNova does not include pirated channel lists or built-in broadcasts.</p><input type="file" accept=".m3u,.m3u8,.txt" onChange={e=>importPlaylist(e.target.files?.[0])}/>{playlistName&&<p>Loaded: {playlistName}</p>}</div><div className="channels">{playlist.map(c=><article key={c.id}><div className="channel-logo">{c.logo?<img src={c.logo} alt=""/>:c.name.slice(0,2).toUpperCase()}</div><div className="channel-info"><b>{c.name}</b><small>{c.group}</small></div><button onClick={()=>playChannel(c)}>Play</button></article>)}</div>{playlist.length===0&&<div className="empty"><h3>No playlist imported</h3><p>Your authorised channels will appear here after you import a playlist.</p></div>}</>}
        {tab==='My List'&&<><h2 className="section-title">Saved events</h2><div className="cards">{events.filter(e=>saved.includes(e.id)).map(e=><EventCard key={e.id} event={e} saved onSave={()=>toggleSaved(e.id)} onDetails={()=>setMatchEvent(e)}/>)}</div>{saved.length===0&&<div className="empty"><h3>Your saved list is empty</h3><p>Save an event from the sports schedule to find it here.</p></div>}</>}
        {tab==='Help'&&<div className="help"><h2>Help & information</h2><p>Match schedules and scores come from TheSportsDB. Data availability varies by sport and event. This website does not include licensed live TV feeds. Import an authorised playlist to play streams you have permission to access.</p><p>For broadcast distribution, StreamNova must obtain permission from the relevant rights holders. A public schedule does not grant video-streaming rights.</p></div>}
        <footer>© {new Date().getFullYear()} StreamNova <span>Sports data by TheSportsDB · Broadcasts require authorisation</span></footer>
      </section>
    </main>
    {selected&&<div className="overlay"><section className="modal"><button className="close" onClick={closePlayer}>×</button><h2>{selected.name}</h2><video ref={videoRef} controls playsInline autoPlay/><p>{isPlaying?'Playing selected playlist source.':'If playback does not start, the source may be offline, unsupported or restricted by its provider.'}</p><button className="secondary" onClick={closePlayer}>Close player</button></section></div>}
    {matchEvent&&<MatchCentre event={matchEvent} onClose={()=>setMatchEvent(null)}/>}
    {toast&&<div className="toast">{toast}</div>}
  </div>;
}

function EventCard({event,saved,onSave,onDetails}) {
  const hasScore=scoreExists(event);
  const live=/live|in progress|1st half|2nd half|quarter|period/i.test(event.status+' '+event.progress);
  const status=event.status|| (hasScore?'Result available':'Scheduled');
  return <article className="event-card">
    <div className="event-top"><span>{event.sport}</span><span className={live?'live-status':'status'}>{status}</span></div>
    <div className="league">{event.league||'Competition not supplied'}</div>
    <div className="teams"><div><b>{event.homeTeam||event.eventName||'Event'}</b><strong>{hasScore?event.homeScore:'—'}</strong></div><div><b>{event.awayTeam||''}</b><strong>{hasScore?event.awayScore:'—'}</strong></div></div>
    <div className="event-foot"><span>{event.date} · {formatTime(event)}</span><button onClick={onSave}>{saved?'♥ Saved':'♡ Save'}</button></div>
    <button className="match-centre-link" onClick={onDetails}>Match centre ↗</button>
    {event.venue&&<div className="venue">{event.venue}{event.country?' · '+event.country:''}</div>}
  </article>;
}
