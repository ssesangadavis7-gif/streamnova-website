import { useEffect, useState } from 'react';

const TABS = ['Details', 'Lineups', 'Statistics', 'Standings'];

function displayDate(event) {
  const value = event.timestamp || (event.date ? event.date + 'T' + (event.time || '00:00:00') : '');
  const parsed = value ? new Date(value) : null;
  return parsed && !Number.isNaN(parsed.getTime())
    ? parsed.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
    : 'Date/time not supplied';
}

function field(value) {
  return value === null || value === undefined || value === '' ? 'Not provided' : String(value);
}

export default function MatchCentre({ event, onClose }) {
  const [tab, setTab] = useState('Details');
  const [details, setDetails] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState('');
  const [standings, setStandings] = useState(null);
  const [standingsLoading, setStandingsLoading] = useState(false);
  const [standingsError, setStandingsError] = useState('');

  const source = String(event.dataSource || '').toLowerCase() === 'espn' ? 'espn' : 'tsdb';
  const providerId = event.providerEventId || '';
  const leaguePath = event.providerLeaguePath || '';
  const hasScore = event.homeScore !== null && event.awayScore !== null &&
    event.homeScore !== '' && event.awayScore !== '';

  useEffect(() => {
    let cancelled = false;
    if (!providerId || !/^\\d{3,20}$/.test(String(providerId))) {
      setDetails(null);
      setDetailsError('Additional match information is not available for this event from its current data provider.');
      return () => { cancelled = true; };
    }
    const params = new URLSearchParams({ source, id: String(providerId) });
    if (leaguePath) params.set('league', leaguePath);
    setDetailsLoading(true);
    setDetailsError('');
    fetch('/api/match?' + params.toString(), { headers: { accept: 'application/json' } })
      .then(async response => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'Match details are unavailable.');
        return payload;
      })
      .then(payload => { if (!cancelled) setDetails(payload); })
      .catch(error => { if (!cancelled) setDetailsError(error.message || 'Match details are unavailable.'); })
      .finally(() => { if (!cancelled) setDetailsLoading(false); });
    return () => { cancelled = true; };
  }, [source, providerId, leaguePath]);

  useEffect(() => {
    let cancelled = false;
    if (tab !== 'Standings' || standings) return () => { cancelled = true; };
    if (source !== 'espn' || !leaguePath) {
      setStandingsError('League standings are not supplied for this event by the current provider.');
      return () => { cancelled = true; };
    }
    setStandingsLoading(true);
    setStandingsError('');
    const standingsSource = source === 'tsdb' ? 'tsdb' : 'espn';
    const standingsLeague = source === 'tsdb' ? event.providerLeagueId : leaguePath;
    if (!standingsLeague) {
      setStandingsError('League standings are not supplied for this event by the current provider.');
      setStandingsLoading(false);
      return () => { cancelled = true; };
    }
    fetch('/api/standings?source=' + encodeURIComponent(standingsSource) + '&league=' + encodeURIComponent(standingsLeague), { headers: { accept: 'application/json' } })
      .then(async response => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'Standings are unavailable.');
        return payload;
      })
      .then(payload => { if (!cancelled) setStandings(payload); })
      .catch(error => { if (!cancelled) setStandingsError(error.message || 'Standings are unavailable.'); })
      .finally(() => { if (!cancelled) setStandingsLoading(false); });
    return () => { cancelled = true; };
  }, [tab, source, leaguePath]);

  useEffect(() => {
    const onKeyDown = keyEvent => { if (keyEvent.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const teams = details?.teams || [];
  const playerGroups = details?.playerGroups || [];
  const standingsGroups = standings?.groups || [];

  return <div className="match-centre-backdrop" onMouseDown={clickEvent => {
    if (clickEvent.target === clickEvent.currentTarget) onClose();
  }}>
    <section className="match-centre-dialog" role="dialog" aria-modal="true" aria-label="Match centre">
      <header className="match-centre-header">
        <div><small>MATCH CENTRE</small><h2>{event.league || event.sport || 'Match details'}</h2></div>
        <button type="button" aria-label="Close match centre" onClick={onClose}>×</button>
      </header>
      <div className="match-centre-score">
        <div className="match-team-name"><b>{event.homeTeam || event.eventName || 'Home'}</b><small>HOME</small></div>
        <div className="match-score-value">{hasScore ? event.homeScore + ' – ' + event.awayScore : 'vs'}</div>
        <div className="match-team-name right"><b>{event.awayTeam || 'Away'}</b><small>AWAY</small></div>
      </div>
      <div className="match-centre-meta">
        <span>{event.status || 'Scheduled'}</span><span>{displayDate(event)}</span><span>{event.dataSource || 'Match provider'}</span>
      </div>
      <nav className="match-centre-tabs" aria-label="Match information">
        {TABS.map(name => <button type="button" key={name} className={tab === name ? 'selected' : ''} onClick={() => setTab(name)}>{name}</button>)}
      </nav>

      {tab === 'Details' && <div className="match-centre-body">
        <div className="match-info-grid">
          <Info label="Competition" value={event.league}/>
          <Info label="Sport" value={event.sport}/>
          <Info label="Venue" value={details?.gameInfo?.venue || event.venue}/>
          <Info label="Location" value={[details?.gameInfo?.city, details?.gameInfo?.country || event.country].filter(Boolean).join(', ')}/>
          <Info label="Referee" value={details?.gameInfo?.referee}/>
          <Info label="Attendance" value={details?.gameInfo?.attendance}/>
          <Info label="Broadcast information" value={(details?.broadcasts || []).join(', ')}/>
          <Info label="Data source" value={details?.provider || event.dataSource}/>
        </div>
        {detailsLoading && <p className="match-centre-muted">Loading additional match information…</p>}
        {detailsError && <p className="match-centre-muted">{detailsError}</p>}
        {(details?.scoringPlays || []).length > 0 && <div className="match-centre-section">
          <h3>Scoring timeline</h3>
          {details.scoringPlays.map((play, index) => <div className="match-timeline-row" key={index}>
            <b>{play.time || 'Event'}</b><span>{play.text}</span><small>{play.team} {play.score}</small>
          </div>)}
        </div>}
      </div>}

      {tab === 'Lineups' && <div className="match-centre-body">
        {detailsLoading && <p className="match-centre-muted">Checking provider lineups…</p>}
        {detailsError && <p className="match-centre-muted">{detailsError}</p>}
        {!detailsLoading && playerGroups.length === 0 && !detailsError && <Empty message="The data provider has not supplied lineups for this match yet. They will appear here when published."/>}
        <div className="match-lineup-grid">
          {playerGroups.map((group, index) => <section className="match-panel" key={group.team + index}>
            <h3>{group.team}</h3>{group.formation && <small>Formation: {group.formation}</small>}
            <ol>{group.players.map((player, playerIndex) => <li key={player.name + playerIndex}>
              <span>{player.name}</span><small>{[player.position, player.jersey ? '#' + player.jersey : '', player.starter ? 'Starter' : ''].filter(Boolean).join(' · ')}</small>
            </li>)}</ol>
          </section>)}
        </div>
      </div>}

      {tab === 'Statistics' && <div className="match-centre-body">
        {detailsLoading && <p className="match-centre-muted">Loading match statistics…</p>}
        {detailsError && <p className="match-centre-muted">{detailsError}</p>}
        {!detailsLoading && teams.length === 0 && !detailsError && <Empty message="Detailed match statistics have not been supplied for this event. The score and match information remain available."/>}
        <div className="match-stat-grid">
          {teams.map((team, index) => <section className="match-panel" key={team.name + index}>
            <h3>{team.name}</h3>
            {team.statistics.length === 0 ? <p className="match-centre-muted">No statistics supplied.</p> :
              team.statistics.map((stat, statIndex) => <div className="match-stat-row" key={stat.label + statIndex}>
                <span>{stat.label}</span><b>{stat.value}</b>
              </div>)}
          </section>)}
        </div>
      </div>}

      {tab === 'Standings' && <div className="match-centre-body">
        {standingsLoading && <p className="match-centre-muted">Loading league standings…</p>}
        {standingsError && <p className="match-centre-muted">{standingsError}</p>}
        {!standingsLoading && standingsGroups.length === 0 && !standingsError && <Empty message="Standings are not available from the current provider for this competition."/>}
        {standingsGroups.map((group, index) => <section className="match-panel standings-panel" key={group.name + index}>
          <h3>{group.name}</h3><div className="standings-scroll"><table>
            <thead><tr><th>#</th><th>Team</th><th>W</th><th>L</th><th>D</th><th>Pts</th></tr></thead>
            <tbody>{group.entries.map((entry, rowIndex) => <tr key={entry.team + rowIndex}>
              <td>{rowIndex + 1}</td><td>{entry.team}</td>
              <td>{readStat(entry.stats, ['wins', 'win'])}</td><td>{readStat(entry.stats, ['losses', 'loss'])}</td>
              <td>{readStat(entry.stats, ['ties', 'draws', 'draw'])}</td><td>{readStat(entry.stats, ['points', 'point'])}</td>
            </tr>)}</tbody>
          </table></div>
        </section>)}
      </div>}
      <div className="match-centre-footer"><span>Information appears only when supplied by the sports data provider.</span><button type="button" onClick={onClose}>Close</button></div>
    </section>
  </div>;
}

function Info({ label, value }) {
  return <div className="match-info-item"><small>{label}</small><b>{field(value)}</b></div>;
}
function Empty({ message }) {
  return <div className="match-centre-empty"><p>{message}</p></div>;
}
function readStat(stats, names) {
  const stat = (stats || []).find(item => names.includes(String(item.name || '').toLowerCase()));
  return stat?.value ?? '—';
}
