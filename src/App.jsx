import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import dashjs from 'dashjs';


const SPORTS = ['All', 'Football', 'Basketball', 'Tennis', 'Cricket', 'Motorsport', 'Rugby', 'Athletics'];
const localToday = () => {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
};
const formatTime = event => {
  const stamp = event.timestamp ? new Date(event.timestamp) : new Date(event.date + 'T' + (event.time || '00:00:00'));
  return Number.isNaN(stamp.getTime()) ? 'Time not supplied' : stamp.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
};
const scoreExists = event => event.homeScore !== null && event.homeScore !== undefined && event.awayScore !== null && event.awayScore !== undefined && event.homeScore !== '' && event.awayScore !== '';

export default function App() {
  const [tab,setTab] = useState('Home');
  const [sport,setSport] = useState('All');
  const [league,setLeague] = useState('All');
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
  const [highlights,setHighlights] = useState([]);
  const [highlightsRefresh,setHighlightsRefresh] = useState(0);
  const [highlightsState,setHighlightsState] = useState({ loading:false, configured:false, error:'', message:'' });
  const [isStale,setIsStale] = useState(false);
  const [saved,setSaved] = useState(()=>{try{return JSON.parse(localStorage.getItem('sn-saved')||'[]')}catch{return[]}});
  const [saver,setSaver] = useState(()=>localStorage.getItem('sn-data-saver')==='true');
  const [playlist,setPlaylist] = useState([]);
  const [playlistName,setPlaylistName] = useState('');
  const [selected,setSelected] = useState(null);
  const [detailEvent,setDetailEvent] = useState(null);
  const eventsAbortRef = useRef(null);
  const [toast,setToast] = useState('');
  const videoRef = useRef(null);
  const hlsRef = useRef(null);
  const dashRef = useRef(null);
  const [isPlaying,setIsPlaying] = useState(false);
  const [qualityOptions,setQualityOptions] = useState([{ value:'auto', label:'Auto' }]);
  const [selectedQuality,setSelectedQuality] = useState('auto');

  useEffect(()=>{localStorage.setItem('sn-saved',JSON.stringify(saved))},[saved]);
  useEffect(()=>{localStorage.setItem('sn-data-saver',String(saver))},[saver]);
  useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(''),3200);return()=>clearTimeout(t)},[toast]);

  const loadEvents = useCallback(async()=>{
    eventsAbortRef.current?.abort();
    const controller = new AbortController();
    eventsAbortRef.current = controller;
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ date, sport });
      const response = await fetch('/api/events?' + params.toString(), {
        headers: { accept: 'application/json' },
        signal: controller.signal
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'StreamNova data service returned HTTP ' + response.status);
      }
      if (controller.signal.aborted) return;
      const nextEvents = Array.isArray(data.events) ? data.events : [];
      const failures = Array.isArray(data.failedSources) ? data.failedSources : [];
      setEvents(nextEvents);
      setSportResults(data.sportResults || []);
      setFailedSports(failures);
      setUpdatedAt(data.updatedAt || new Date().toISOString());
      setLiveCount(Number.isFinite(data.liveCount) ? data.liveCount : nextEvents.filter(event =>
        event.isLive || /live|in progress|1st half|2nd half|quarter|period/i.test(
          String(event.status || '') + ' ' + String(event.progress || '')
        )
      ).length);
      setProvider(data.provider || 'Sports data providers');
      setCoverageNote(data.coverageNote || 'Sports data coverage depends on the selected competitions and provider availability.');
      setIsStale(Boolean(data.staleData));
      setError(nextEvents.length === 0 && failures.length > 0
        ? 'Sports feeds could not return data. See provider diagnostics below for the exact errors.'
        : '');
    } catch (requestError) {
      if (controller.signal.aborted) return;
      setIsStale(false);
      setEvents([]);
      setFailedSports([]);
      setError(requestError?.message || 'Could not load sports data. Please try again.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  },[date,sport]);

  useEffect(()=>{
    loadEvents();
    return ()=>eventsAbortRef.current?.abort();
  },[loadEvents]);

  useEffect(() => {
    if (tab !== 'Highlights') return;
    const controller = new AbortController();
    setHighlightsState(current => ({ ...current, loading:true, error:'' }));
    fetch('/api/highlights', { headers:{ accept:'application/json' }, signal:controller.signal })
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Highlights service returned HTTP ' + response.status);
        if (controller.signal.aborted) return;
        setHighlights(Array.isArray(data.highlights) ? data.highlights : []);
        setHighlightsState({
          loading:false,
          configured:Boolean(data.configured),
          error:'',
          message:data.message || (data.stale ? 'Showing cached highlights.' : '')
        });
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        setHighlightsState({ loading:false, configured:false, error:error.message || 'Highlights are unavailable.', message:'' });
      });
    return () => controller.abort();
  },[tab,highlightsRefresh]);

  // Refresh today's scoreboard automatically; historical dates stay manual.
  useEffect(()=>{
    if(date!==localToday()) return;
    const timer=setInterval(()=>loadEvents(),60000);
    return ()=>clearInterval(timer);
  },[date,loadEvents]);
  const leagues = useMemo(() => ['All', ...new Set(events
    .filter(event => sport === 'All' || event.sport === sport)
    .map(event => event.league)
    .filter(Boolean)
    .sort((a,b) => a.localeCompare(b)))], [events,sport]);
  const visibleEvents = useMemo(()=>events.filter(e=>
    (league === 'All' || e.league === league) &&
    [e.eventName,e.homeTeam,e.awayTeam,e.league,e.sport].join(' ').toLowerCase().includes(query.toLowerCase())
  ),[events,query,league]);
  const nav=['Home','Sports','Scores','Highlights','Live TV','My List','Help'];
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
    setQualityOptions([{ value:'auto', label:'Auto' }]);
    setSelectedQuality('auto');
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
      player.on(dashjs.MediaPlayer.events.STREAM_INITIALIZED,()=>{
        const levels = player.getBitrateInfoListFor('video') || [];
        setQualityOptions([{value:'auto',label:'Auto'},...levels.map((level,index)=>({
          value:String(index),
          label:level.height ? level.height+'p' : Math.round(level.bitrate/1000)+' kbps'
        }))]);
        play();
      });
      player.on(dashjs.MediaPlayer.events.PLAYBACK_STARTED,()=>{if(!cancelled)setIsPlaying(true)});
      player.on(dashjs.MediaPlayer.events.ERROR,()=>{if(!cancelled)setToast('DASH playback failed. Check that the source is active and allows playback from this website.')});
      player.initialize(video,url,false);
    } else if(streamUrl.endsWith('.m3u8') && Hls.isSupported()){
      const hls=new Hls({capLevelToPlayerSize:true,maxBufferLength:saver?12:30,maxMaxBufferLength:saver?24:60,startLevel:saver?0:-1});
      hlsRef.current=hls;
      hls.on(Hls.Events.MANIFEST_PARSED,()=>{
        setQualityOptions([{value:'auto',label:'Auto'},...hls.levels.map((level,index)=>({
          value:String(index),
          label:level.height ? level.height+'p' : Math.round(level.bitrate/1000)+' kbps'
        })).sort((left,right)=>Number(right.label.replace(/\\D/g,''))-Number(left.label.replace(/\\D/g,'')))]);
        play();
      });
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
  function playHighlight(clip) {
    setIsPlaying(false);
    setSelected({ name:clip.title, url:clip.videoUrl, provider:clip.provider });
  }
  function changeQuality(value) {
    setSelectedQuality(value);
    if (hlsRef.current) hlsRef.current.currentLevel = value === 'auto' ? -1 : Number(value);
    if (dashRef.current && value !== 'auto') dashRef.current.setQualityFor('video', Number(value), true);
    else if (dashRef.current && value === 'auto') dashRef.current.setAutoSwitchQualityFor('video', true);
  }
  async function enterPictureInPicture() {
    const video = videoRef.current;
    if (!video || !document.pictureInPictureEnabled || !video.requestPictureInPicture) {
      setToast('Picture-in-Picture is not supported by this browser.');
      return;
    }
    try { await video.requestPictureInPicture(); }
    catch { setToast('The browser could not open Picture-in-Picture for this video.'); }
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
          <div className="section-head filters"><h2>{tab==='Scores'?'Match results & scores':'Sports events'}</h2><div className="filter-controls"><input aria-label="Choose date" type="date" value={date} onChange={e=>setDate(e.target.value)}/><select aria-label="Filter by sport" value={sport} onChange={e=>{setSport(e.target.value);setLeague('All')}}>{SPORTS.map(s=><option key={s}>{s}</option>)}</select><select aria-label="Filter by league" value={league} onChange={e=>setLeague(e.target.value)}>{leagues.map(name=><option key={name}>{name}</option>)}</select><button onClick={loadEvents}>Refresh</button></div></div>
          <div className="sport-pills">{SPORTS.map(s=><button key={s} className={sport===s?'chosen':''} onClick={()=>{setSport(s);setLeague('All')}}>{s}</button>)}</div>
          <div className="data-meta"><span>{loading?'Updating sports data…':events.length+' events · '+liveCount+' live now'}</span><span>{updatedAt?'Updated '+new Date(updatedAt).toLocaleTimeString()+' · '+provider:''}</span></div>
          {isStale&&<div className="notice stale-data"><b>Showing cached sports data</b><p>A provider is temporarily unavailable. These results may be older than usual while StreamNova retries the live feeds.</p></div>}
          {error&&<div className="notice error"><b>Sports data unavailable</b><p>{error}</p><button onClick={loadEvents}>Try again</button></div>}
          {!loading&&!error&&visibleEvents.length===0&&<div className="empty"><h3>No events returned for this selection</h3><p>The data provider has no listed fixtures for this sport and date, or the search has no matches. Try another date or sport.</p></div>}
          <div className="cards">{visibleEvents.map(event=><EventCard key={event.id||event.eventName} event={event} saved={saved.includes(event.id)} onSave={()=>toggleSaved(event.id)} onDetails={()=>setDetailEvent(event)}/>)}</div>
          {failedSports.length>0&&<p className="note">Data could not be retrieved for: {failedSports.join(', ')}.</p>}
          <p className="note">{coverageNote||'Sources: ESPN scoreboard feeds and TheSportsDB schedules. Coverage varies by competition; today’s scores refresh every 60 seconds.'} Broadcast video is not included.</p>
          {failedSports.length>0&&<details className="provider-errors"><summary>Provider diagnostics ({failedSports.length})</summary><ul>{failedSports.map((item,index)=><li key={index}>{item}</li>)}</ul></details>}
        </>}
        {tab==='Highlights'&&<section className="highlights-page">
          <div className="section-head"><h2>Sports highlights</h2><button onClick={()=>setHighlightsRefresh(value=>value+1)} disabled={highlightsState.loading}>Refresh</button></div>
          <p className="sub">Clips and replays from a configured media provider that confirms distribution authorisation.</p>
          {highlightsState.loading&&<div className="empty"><h3>Loading highlights…</h3><p>Checking the configured media provider.</p></div>}
          {!highlightsState.loading&&highlightsState.error&&<div className="notice error"><b>Highlights unavailable</b><p>{highlightsState.error}</p></div>}
          {!highlightsState.loading&&!highlightsState.configured&&<div className="empty"><h3>No highlights provider connected</h3><p>{highlightsState.message || 'Connect an authorised media provider in the Cloudflare Worker environment before highlights can appear.'}</p><p>StreamNova will not generate fake clips or link to unauthorised broadcasts.</p></div>}
          {!highlightsState.loading&&highlightsState.configured&&highlights.length===0&&<div className="empty"><h3>No highlights returned</h3><p>The authorised provider is connected but has no clips for this request.</p></div>}
          <div className="highlight-grid">{highlights.map(clip=><article className="highlight-card" key={clip.id || clip.videoUrl}>
            <button className="highlight-thumb" onClick={()=>playHighlight(clip)} aria-label={'Play '+clip.title}>
              <img src={clip.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" onError={event=>{event.currentTarget.hidden=true}}/>
              <span>▶</span>
            </button>
            <div className="highlight-copy"><b>{clip.title}</b><small>{[clip.sport,clip.league,clip.provider].filter(Boolean).join(' · ')}</small></div>
            <button className="highlight-play" onClick={()=>playHighlight(clip)}>Watch highlight</button>
          </article>)}</div>
          {highlightsState.message&&highlightsState.configured&&<p className="note">{highlightsState.message}</p>}
        </section>}
        {tab==='Live TV'&&<><div className="section-head"><h2>Your TV playlist</h2></div><div className="help"><h3>Import your M3U / M3U8 playlist</h3><p>Select a playlist from a broadcaster or service you are authorised to access. StreamNova does not include pirated channel lists or built-in broadcasts.</p><input type="file" accept=".m3u,.m3u8,.txt" onChange={e=>importPlaylist(e.target.files?.[0])}/>{playlistName&&<p>Loaded: {playlistName}</p>}</div><div className="channels">{playlist.map(c=><article key={c.id}><div className="channel-logo">{c.logo?<img src={c.logo} alt=""/>:c.name.slice(0,2).toUpperCase()}</div><div className="channel-info"><b>{c.name}</b><small>{c.group}</small></div><button onClick={()=>playChannel(c)}>Play</button></article>)}</div>{playlist.length===0&&<div className="empty"><h3>No playlist imported</h3><p>Your authorised channels will appear here after you import a playlist.</p></div>}</>}
        {tab==='My List'&&<><h2 className="section-title">Saved events</h2><div className="cards">{events.filter(e=>saved.includes(e.id)).map(e=><EventCard key={e.id} event={e} saved onSave={()=>toggleSaved(e.id)} onDetails={()=>setDetailEvent(e)}/>)}</div>{saved.length===0&&<div className="empty"><h3>Your saved list is empty</h3><p>Save an event from the sports schedule to find it here.</p></div>}</>}
        {tab==='Help'&&<div className="help"><h2>Help & information</h2><p>Match schedules and scores come from TheSportsDB. Data availability varies by sport and event. This website does not include licensed live TV feeds. Import an authorised playlist to play streams you have permission to access.</p><p>For broadcast distribution, StreamNova must obtain permission from the relevant rights holders. A public schedule does not grant video-streaming rights.</p></div>}
        <footer>© {new Date().getFullYear()} StreamNova <span>Sports data by TheSportsDB · Broadcasts require authorisation</span></footer>
      </section>
    </main>
    {detailEvent&&<div className="overlay" onClick={()=>setDetailEvent(null)}><section className="modal match-modal" role="dialog" aria-modal="true" aria-label="Match details" onClick={event=>event.stopPropagation()}><button className="close" onClick={()=>setDetailEvent(null)} aria-label="Close match details">×</button><MatchDetails event={detailEvent}/><button className="secondary" onClick={()=>setDetailEvent(null)}>Close details</button></section></div>}
    {selected&&<div className="overlay"><section className="modal"><button className="close" onClick={closePlayer}>×</button><h2>{selected.name}</h2><video ref={videoRef} controls playsInline autoPlay/><div className="player-tools">
      <label>Quality <select aria-label="Playback quality" value={selectedQuality} onChange={event=>changeQuality(event.target.value)}>{qualityOptions.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
      <button className="secondary" onClick={enterPictureInPicture} disabled={!('pictureInPictureEnabled' in document) || !document.pictureInPictureEnabled}>Picture-in-Picture</button>
    </div><p>{isPlaying?'Playing selected authorised source.':'If playback does not start, the source may be offline, unsupported or restricted by its provider.'}</p><button className="secondary" onClick={closePlayer}>Close player</button></section></div>}
    {toast&&<div className="toast">{toast}</div>}
  </div>;
}

export function TeamBadge({ name, logo }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [logo]);
  const initials = String(name || '?').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  return <div className="team-badge" aria-label={name || 'Team'}>
    {logo && !failed
      ? <img src={logo} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      : <span>{initials || '?'}</span>}
  </div>;
}

function MatchDetails({ event }) {
  const hasScore = scoreExists(event);
  return <div className="match-details">
    <div className="match-details-top">
      <span>{event.league || 'Competition details unavailable'}</span>
      <span>{event.status || 'Status unavailable'}</span>
    </div>
    {event.thumbnail && <img className="match-thumbnail" src={event.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e => { e.currentTarget.hidden = true; }} />}
    <div className="match-scoreline">
      <div><TeamBadge name={event.homeTeam} logo={event.homeTeamLogo}/><b>{event.homeTeam || 'Home team'}</b></div>
      <strong>{hasScore ? event.homeScore + ' – ' + event.awayScore : 'vs'}</strong>
      <div><TeamBadge name={event.awayTeam} logo={event.awayTeamLogo}/><b>{event.awayTeam || 'Away team'}</b></div>
    </div>
    <dl className="match-facts">
      <div><dt>Sport</dt><dd>{event.sport || 'Not supplied'}</dd></div>
      <div><dt>Date</dt><dd>{event.date || 'Not supplied'}</dd></div>
      <div><dt>Kick-off / start</dt><dd>{formatTime(event)}</dd></div>
      <div><dt>Match progress</dt><dd>{event.progress || 'Not supplied'}</dd></div>
      <div><dt>Venue</dt><dd>{event.venue || 'Not supplied'}</dd></div>
      <div><dt>Country</dt><dd>{event.country || 'Not supplied'}</dd></div>
      <div><dt>Data source</dt><dd>{event.dataSource || 'Not supplied'}</dd></div>
    </dl>
    <p className="note">Match information is supplied by the listed sports-data provider. A video broadcast is shown only when an authorised media source is connected.</p>
  </div>;
}

export function EventCard({event,saved,onSave,onDetails}) {
  const hasScore=scoreExists(event);
  const live=/live|in progress|1st half|2nd half|quarter|period/i.test(String(event.status || '')+' '+String(event.progress || ''));
  const status=event.status|| (hasScore?'Result available':'Scheduled');
  return <article className="event-card">
    <div className="event-top"><span>{event.sport}</span><span className={live?'live-status':'status'}>{status}</span></div>
    <div className="league">{event.league||'Competition not supplied'}</div>
    <div className="teams">
      <div className="team-line"><TeamBadge name={event.homeTeam || event.eventName} logo={event.homeTeamLogo}/><b>{event.homeTeam||event.eventName||'Event'}</b><strong>{hasScore?event.homeScore:'—'}</strong></div>
      <div className="team-line"><TeamBadge name={event.awayTeam} logo={event.awayTeamLogo}/><b>{event.awayTeam||'Away team'}</b><strong>{hasScore?event.awayScore:'—'}</strong></div>
    </div>
    <div className="event-foot"><span>{event.date} · {formatTime(event)}</span><div className="event-actions"><button onClick={onDetails}>Details</button><button onClick={onSave}>{saved?'♥ Saved':'♡ Save'}</button></div></div>
    {event.venue&&<div className="venue">{event.venue}{event.country?' · '+event.country:''}</div>}
  </article>;
}
