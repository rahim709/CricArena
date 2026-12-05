import type {PublicSnapshot} from '../lib/types';
import type {PublicSale} from '../lib/public-sale';
import PlayerPhoto from './PlayerPhoto';
import TeamLogo from './TeamLogo';

const fmt=(value:number)=>value.toLocaleString('en-IN');
export default function PublicLivePlayer({data,sale}:{data:PublicSnapshot;sale:PublicSale|null}) {
  const player=data.currentPlayer || sale?.player;
  const team=sale?.team || data.highestBidder;
  return <div className="public-board-body">
    <div className={`public-featured-player${sale?' is-sold':''}`}>
      {sale && <span className="public-sold-badge">SOLD</span>}
      <PlayerPhoto player={player} size={340} eager className="player-photo-public"/>
      <h2 className="public-current-player-name">{player?.name || 'Next player coming up'}</h2>
      <span className="public-player-category">{player?.category || 'AUCTION IN PROGRESS'}</span>
      {sale ? <div className="public-sale-message" role="status" aria-live="polite" aria-atomic="true"><p>Sold to <strong>{sale.team.name}</strong> for <strong>{fmt(sale.player.soldPrice)} pts</strong></p><p>Waiting for the next player…</p></div>
        : <p>{data.currentPlayer ? `Base price · ${fmt(data.currentPlayer.basePrice)} pts` : 'Stay tuned. The auctioneer is preparing the next player.'}</p>}
    </div>
    <div className="public-live-summary">
      <div className="public-current-bid" aria-live="polite" aria-atomic="true"><span>{sale?'SOLD FOR':'CURRENT BID'}</span><strong>{sale?fmt(sale.player.soldPrice):data.currentPlayer?fmt(data.currentBid):'—'}<small>{player?' pts':''}</small></strong></div>
      <div className="public-highest-bidder" aria-live="polite" aria-atomic="true"><span>{sale?'PURCHASED BY':'LEADING TEAM'}</span><strong className="public-leading-team">{team&&<TeamLogo team={team} size={72}/>}<span>{team?.name || (data.currentPlayer?'Waiting for the first bidder':'—')}</span></strong></div>
    </div>
  </div>;
}
