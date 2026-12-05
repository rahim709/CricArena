'use client';
import {toError} from '../lib/types';
import type {PublicSnapshot} from '../lib/types';
import {connectAuctionSocket} from '../lib/auction-socket';
import SquadScroll from './SquadScroll';
import Link from 'next/link';
import SplLogo from './SplLogo';
import PlayerPhoto from './PlayerPhoto';
import TeamLogo from './TeamLogo';
import { useEffect, useState } from 'react';
import { loadPublicAuction } from '../lib/api';
import { prioritizeJaneradhar } from '../lib/teams';
const fmt = (number:number) => Number(number).toLocaleString('en-IN');
function scheduledDate(value:string|null) {
  return value ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(value)) + ' IST' : 'Start time will be announced soon';
}
function countdown(value:string|null, now:number|null) {
  if (!value || now === null) return null;
  const difference = Math.max(0, new Date(value).getTime() - now);
  if (!difference) return 'Scheduled time reached. Connecting to the live auction…';
  const seconds = Math.floor(difference / 1000);
  return `${Math.floor(seconds / 86400)}d ${Math.floor(seconds / 3600) % 24}h ${Math.floor(seconds / 60) % 60}m ${seconds % 60}s`;
}
export default function PublicAuction() {
  const [data, setData] = useState<PublicSnapshot|null>(null), [error, setError] = useState('');
  const [now, setNow] = useState<number|null>(null), [lastUpdate, setLastUpdate] = useState<number|null>(null);
  const [search, setSearch] = useState(''), [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false, inFlight = false, queued = false, latestVersion=-1, receivedSnapshot=0;
    const controller = new AbortController();
    async function update() {
      if (inFlight) {queued=true;return;}
      queued=false;
      inFlight = true;
      const started=receivedSnapshot;
      try { const result = await loadPublicAuction(controller.signal); if (!cancelled && started===receivedSnapshot && result.version>=latestVersion) { latestVersion=result.version;setData(result); setError(''); setLastUpdate(Date.now()); } }
      catch (cause) { const err=toError(cause); if (!cancelled && started===receivedSnapshot) setError(err.message); }
      finally { inFlight = false;if(queued&&!cancelled)void update(); }
    }
    void update();
    const disconnect=connectAuctionSocket(snapshot=>{if(!cancelled && snapshot.version>=latestVersion){receivedSnapshot++;latestVersion=snapshot.version;setData(snapshot);setError('');setLastUpdate(Date.now());}},()=>{/* The transport retries and fetches saved results during an outage. */});
    return () => { cancelled = true;disconnect();controller.abort(); };
  }, [retry]);
  useEffect(() => { setNow(Date.now()); const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const publication = data?.publication;
  const status = publication?.status;
  const teams = data?.teams || [];
  const visibleTeams = prioritizeJaneradhar(teams.filter(team => team.name.toLowerCase().includes(search.toLowerCase()) || team.players.some(player => player.name.toLowerCase().includes(search.toLowerCase()))));
  const timeRemaining = publication ? countdown(publication.startsAt, now) : null;
  return <div className="public-site">
    <header className="public-header"><div className="public-container public-header-inner"><Link className="public-brand" href="/" aria-label="SPL home"><SplLogo inverse /></Link><nav aria-label="Main navigation"><a href="#auction">Auction</a><a href="#teams">Team squads</a><Link className="public-admin-link" href="/admin">Login <span aria-hidden="true">↗</span></Link></nav></div></header>
    <main className="public-main">
      <section className="public-hero public-container" id="auction">
        <div className="public-hero-copy"><div className={`public-status ${status?.toLowerCase() || 'loading'}`} role="status"><span aria-hidden="true"/>{status === 'LIVE' ? 'SPL auction is live' : status === 'COMPLETE' ? 'SPL auction is completed' : status === 'UPCOMING' ? 'SPL auction is upcoming' : 'Connecting to SPL…'}</div><h1>Every bid.<br/>Every big signing.</h1><section className="public-stat-strip" aria-label="Auction numbers"><div><strong>{data ? teams.length : '—'}</strong><span>Franchises</span></div><div><strong>{data ? data.totalPlayers : '—'}</strong><span>Players in the pool</span></div><div><strong>{data ? data.soldCount : '—'}</strong><span>Players sold</span></div><div><strong>{data ? data.availableCount : '—'}</strong><span>Yet to go under the hammer</span></div></section></div>
        <section className={`public-live-board${status === 'LIVE' ? ' is-live' : ''}`} id="live-board" aria-label="Auction scoreboard"><div className="public-board-heading"><span>SPL AUCTION CENTRE</span><span className="public-board-state">{status === 'LIVE' ? 'LIVE' : 'SEASON 02'}</span></div>
          {!data ? <div className="public-board-body"><span className="public-kicker">{error ? 'CONNECTION UNAVAILABLE' : 'JUST A MOMENT'}</span><h2>{error ? 'We’ll be back shortly.' : 'Getting the latest updates…'}</h2><p>{error ? 'The auction feed could not be reached. We’re trying to reconnect.' : 'Loading the auction schedule and team squads.'}</p>{error && <button className="public-retry" onClick={() => setRetry(value => value + 1)}>Try again</button>}</div> : status === 'LIVE' ? <><div className="public-board-body"><div className="public-featured-player"><PlayerPhoto player={data.currentPlayer} size={340} eager className="player-photo-public"/><h2 className="public-current-player-name">{data.currentPlayer?.name || 'Next player coming up'}</h2><span className="public-player-category">{data.currentPlayer?.category || 'AUCTION IN PROGRESS'}</span><p>{data.currentPlayer ? `Base price · ${fmt(data.currentPlayer.basePrice)} pts` : 'Stay tuned. The auctioneer is preparing the next player.'}</p></div><div className="public-live-summary"><div className="public-current-bid" aria-live="polite" aria-atomic="true"><span>CURRENT BID</span><strong>{data.currentPlayer ? fmt(data.currentBid) : '—'}<small>{data.currentPlayer ? ' pts' : ''}</small></strong></div><div className="public-highest-bidder" aria-live="polite" aria-atomic="true"><span>LEADING TEAM</span><strong className="public-leading-team">{data.highestBidder&&<TeamLogo team={data.highestBidder} size={72}/>}<span>{data.highestBidder?.name || (data.currentPlayer ? 'Waiting for the first bidder' : '—')}</span></strong></div></div></div></> : status === 'COMPLETE' ? <><div className="public-board-body"><span className="public-player-category">SEASON 2 · FINAL SQUADS</span><h2>Ready for<br/>the first ball.</h2><p>All the auction results, in one place.</p><div className="public-final-count"><strong>{data.soldCount}</strong><span>players signed across {teams.length} teams</span></div><a className="public-board-link" href="#teams">View the final squads →</a></div><div className="public-board-footer">Auction marked complete by the organiser</div></> : <><div className="public-board-body"><span className="public-player-category">SAVE THE DATE</span><h2>The auction<br/>is coming.</h2><p className="public-scheduled-date">{scheduledDate(publication?.startsAt || null)}</p>{timeRemaining && <div className="public-countdown"><span>COUNTDOWN TO THE SCHEDULED START</span><strong>{timeRemaining}</strong></div>}<p className="public-schedule-note">{publication?.startsAt ? 'The auction goes live automatically at the scheduled start.' : 'The organiser will announce the auction start time.'}</p></div></>}
        </section>
      </section>
      <div className="public-container">
        {error && data && <div className="public-notice" role="alert">The latest update could not be loaded. Retrying automatically.</div>}
        {publication?.announcement && <div className="public-announcement"><span>FROM THE ORGANISER</span><p>{publication.announcement}</p></div>}
        <section className="public-teams-section" id="teams"><div className="public-section-heading"><div><p className="public-kicker">THE FRANCHISES</p><h2>{status === 'COMPLETE' ? 'Your Season 2 squads.' : 'Seven teams. One ambition.'}</h2><p>Pick a team to see its signings and auction spending.</p></div><label className="public-search"><span>Find a team or player</span><input type="search" placeholder="Search teams or players…" value={search} onChange={event => setSearch(event.target.value)}/></label></div>
          {!data ? <div className="public-empty">{error ? 'Team squads will appear when the auction feed reconnects.' : 'Loading the teams…'}</div> : !visibleTeams.length ? <div className="public-empty">No teams or players match “{search}”.</div> : <div className="public-team-grid">{visibleTeams.map(team => { const index = teams.findIndex(item => item.id === team.id); return <article className={`public-team-card franchise-${index % 7}`} key={team.id}><div className="public-team-top"><TeamLogo team={team} size={180} className="public-team-logo"/><span className="public-squad-size">{team.players.length}/{team.totalCap} players</span></div><h3>{team.name}</h3><div className="public-team-money"><div><span>PURSE REMAINING</span><strong>{fmt(team.remainingPurse)}<small> pts</small></strong></div><div><span>TOTAL SPENT</span><strong>{fmt(team.spent)}<small> pts</small></strong></div></div><div className="public-team-categories">{([['Batsman','BAT'],['All-Rounder','AR'],['Bowler','BOWL']] as const).map(([category,label]) => <span key={category}>{label} <b>{team.categoryCounts[category]}</b></span>)}</div><details className="public-roster"><summary>View squad <span>{team.players.length} signings <span aria-hidden="true">⌄</span></span></summary>{team.players.length ? <SquadScroll as="ul" aria-label={`${team.name} players, scroll to see more`}>{team.players.map(player => <li key={player.id}><div className="public-player-identity"><PlayerPhoto player={player}/><div><strong title={player.name}>{player.name}</strong><span>{player.category}</span></div></div><b>{fmt(player.soldPrice)}<small> pts</small></b></li>)}</SquadScroll> : <p className="public-no-signings">{status === 'UPCOMING' ? 'Signings will appear here once bidding begins.' : 'No players signed yet.'}</p>}</details></article>; })}</div>}
        </section>
      </div>
    </main>
    <footer className="public-footer"><div className="public-container"><span>SEMAPUR PREMIER LEAGUE <b>SEASON 2</b></span><span>{error ? 'Feed reconnecting' : lastUpdate && now ? `Last synced ${Math.max(0,Math.floor((now-lastUpdate)/1000))}s ago` : 'Official auction tracker'}</span><div className="public-developer-credit"><span>Developed by <strong>Rahim</strong></span><span>For website and app development, contact <a href="mailto:abdurrahimer2004@gmail.com">abdurrahimer2004@gmail.com</a></span></div></div></footer>
  </div>;
}
