import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';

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
  const [toast,setToast] = useState('');
  const videoRef = useRef(null);
  const hlsRef = useRef(null);
  const [isPlaying,setIsPlaying] = useState(false);

  useEffect(()=>{localStorage.setItem('sn-saved',JSON.stringify(saved))},[saved]);
  useEffect(()=>{localStorage.setItem('sn-data-saver',String(saver))},[saver]);
  useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(''),3200);return()=>clearTimeout(t)},[toast]);

  const loadEvents = useCallback(async()=>{
    setLoading(true);setError('');
    try {
      const params = new URLSearchParams({date,sport});
      const response = await fetch('/api/events?'+params.toString(),{headers:{accept:'application/json'}});
      const data = await response.json();
      if(!response.ok) throw new Error(data.error || 'Sports data is temporarily unavailable.');
      setEvents(Array.isArray(data.events)?data.events:[]);
      setSportResults(data.sportResults||[]);
      setFailedSports(Array.isArray(data.failedSources)?data.failedSources:[]);
      setUpdatedAt(data.updatedAt||new Date().toISOString());
      setLiveCount(Number(data.liveCount)||0);
      setProvider(data.provider||'Sports data providers');
      setCoverageNote(data.coverageNote||'');
    } catch(e) {
      setEvents([]);setSportResults([]);setFailedSports([]);
      setError(e.message || 'Could not load sports data. Please try again.');
    } finally { setLoading(false); }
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

  function playChannel(channel) {
    setSelected(channel);setIsPlaying(false);
    setTimeout(()=>{
      const video=videoRef.current;if(!video)return;
      if(hlsRef.current){hlsRef.current.destroy();hlsRef.current=null;}
      if(Hls.isSupported()){
        const hls=new Hls({capLevelToPlayerSize:true, maxBufferLength:saver?12:30, maxMaxBufferLength:saver?24:60, startLevel:saver?0:-1});
        hlsRef.current=hls;hls.loadSource(channel.url);hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED,()=>video.play().then(()=>setIsPlaying(true)).catch(()=>{}));
        hls.on(Hls.Events.ERROR,(_,data)=>{if(data.fatal)setToast('Playback failed. Check that the source is active and permits browser playback.');});
      } else if(video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src=channel.url;video.play().then(()=>setIsPlaying(true)).catch(()=>{});
      } else {
        video.src=channel.url;video.play().then(()=>setIsPlaying(true)).catch(()=>setToast('This browser cannot play this stream format.'));
      }
    },0);
  }
  function closePlayer(){if(hlsRef.current){hlsRef.current.destroy();hlsRef.current=null;}if(videoRef.current){videoRef.current.pause();videoRef.current.removeAttribute('src');videoRef.current.load();}setSelected(null);setIsPlaying(false);}
  useEffect(()=>()=>{if(hlsRef.current)hlsRef.current.destroy()},[]);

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
          <div className="cards">{visibleEvents.map(event=><EventCard key={event.id||event.eventName} event={event} saved={saved.includes(event.id)} onSave={()=>toggleSaved(event.id)}/>)}</div>
          {failedSports.length>0&&<p className="note">Data could not be retrieved for: {failedSports.join(', ')}.</p>}
          <p className="note">{coverageNote||'Sources: ESPN scoreboard feeds and TheSportsDB schedules. Coverage varies by competition; today’s scores refresh every 60 seconds.'} Broadcast video is not included.</p>
          {failedSports.length>0&&<details className="provider-errors"><summary>Provider diagnostics ({failedSports.length})</summary><ul>{failedSports.map((item,index)=><li key={index}>{item}</li>)}</ul></details>}
        </>}
        {tab==='Live TV'&&<><div className="section-head"><h2>Your TV playlist</h2></div><div className="help"><h3>Import your M3U / M3U8 playlist</h3><p>Select a playlist from a broadcaster or service you are authorised to access. StreamNova does not include pirated channel lists or built-in broadcasts.</p><input type="file" accept=".m3u,.m3u8,.txt" onChange={e=>importPlaylist(e.target.files?.[0])}/>{playlistName&&<p>Loaded: {playlistName}</p>}</div><div className="channels">{playlist.map(c=><article key={c.id}><div className="channel-logo">{c.logo?<img src={c.logo} alt=""/>:c.name.slice(0,2).toUpperCase()}</div><div className="channel-info"><b>{c.name}</b><small>{c.group}</small></div><button onClick={()=>playChannel(c)}>Play</button></article>)}</div>{playlist.length===0&&<div className="empty"><h3>No playlist imported</h3><p>Your authorised channels will appear here after you import a playlist.</p></div>}</>}
        {tab==='My List'&&<><h2 className="section-title">Saved events</h2><div className="cards">{events.filter(e=>saved.includes(e.id)).map(e=><EventCard key={e.id} event={e} saved onSave={()=>toggleSaved(e.id)}/>)}</div>{saved.length===0&&<div className="empty"><h3>Your saved list is empty</h3><p>Save an event from the sports schedule to find it here.</p></div>}</>}
        {tab==='Help'&&<div className="help"><h2>Help & information</h2><p>Match schedules and scores come from TheSportsDB. Data availability varies by sport and event. This website does not include licensed live TV feeds. Import an authorised playlist to play streams you have permission to access.</p><p>For broadcast distribution, StreamNova must obtain permission from the relevant rights holders. A public schedule does not grant video-streaming rights.</p></div>}
        <footer>© {new Date().getFullYear()} StreamNova <span>Sports data by TheSportsDB · Broadcasts require authorisation</span></footer>
      </section>
    </main>
    {selected&&<div className="overlay"><section className="modal"><button className="close" onClick={closePlayer}>×</button><h2>{selected.name}</h2><video ref={videoRef} controls playsInline autoPlay/><p>{isPlaying?'Playing selected playlist source.':'If playback does not start, the source may be offline, unsupported or restricted by its provider.'}</p><button className="secondary" onClick={closePlayer}>Close player</button></section></div>}
    {toast&&<div className="toast">{toast}</div>}
  </div>;
}

function EventCard({event,saved,onSave}) {
  const hasScore=scoreExists(event);
  const live=/live|in progress|1st half|2nd half|quarter|period/i.test(event.status+' '+event.progress);
  const status=event.status|| (hasScore?'Result available':'Scheduled');
  return <article className="event-card">
    <div className="event-top"><span>{event.sport}</span><span className={live?'live-status':'status'}>{status}</span></div>
    <div className="league">{event.league||'Competition not supplied'}</div>
    <div className="teams"><div><b>{event.homeTeam||event.eventName||'Event'}</b><strong>{hasScore?event.homeScore:'—'}</strong></div><div><b>{event.awayTeam||''}</b><strong>{hasScore?event.awayScore:'—'}</strong></div></div>
    <div className="event-foot"><span>{event.date} · {formatTime(event)}</span><button onClick={onSave}>{saved?'♥ Saved':'♡ Save'}</button></div>
    {event.venue&&<div className="venue">{event.venue}{event.country?' · '+event.country:''}</div>}
  </article>;
}
