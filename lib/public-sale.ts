import type {PublicPlayer,PublicSnapshot,Team} from './types.ts';

export interface PublicSale {player:PublicPlayer;team:Team}

// Keep the completed player's card until the auctioneer selects another player.
export function publicSale(previous:PublicSnapshot|null,next:PublicSnapshot,last:PublicSale|null):PublicSale|null {
  if(next.publication.status!=='LIVE' || next.currentPlayer)return null;
  const find=(id:string):PublicSale|null=>{
    for(const team of next.teams){
      const player=team.players.find(player=>player.id===id);
      if(player)return {player,team};
    }
    return null;
  };
  if(previous?.currentPlayer)return find(previous.currentPlayer.id);
  // A reconnect may skip the selected-player snapshot; recognize a single new signing.
  if(previous){
    const known=new Set(previous.teams.flatMap(team=>team.players.map(player=>player.id)));
    const added=next.teams.flatMap(team=>team.players.filter(player=>!known.has(player.id)).map(player=>({player,team})));
    if(added.length===1)return added[0];
    if(added.length>1)return null;
  }
  return last ? find(last.player.id) : null;
}
