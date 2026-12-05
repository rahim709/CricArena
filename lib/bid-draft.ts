import type {AuctionAction,AuctionSnapshot,TeamStats} from './types.ts';

export interface BidDraft {
  adminId:string; playerId:string; amount:number; teamId:string|null;
  baseVersion:number; revision:number; updatedAt:number;
}
interface StorageLike {getItem(key:string):string|null;setItem(key:string,value:string):void;removeItem(key:string):void}
interface Options {
  adminId:()=>string|null;
  storage:()=>StorageLike|null;
  send:(version:number,action:AuctionAction)=>Promise<AuctionSnapshot>;
  onView:(snapshot:AuctionSnapshot,dirty:boolean)=>void;
  onConflict:(message:string)=>void;
  onStorageError:()=>void;
  now?:()=>number;
}
const key=(adminId:string)=>`spl_bid_draft_v1:${adminId}`;
export function bidBlockReason(stats:TeamStats|undefined,category:keyof TeamStats['left'],amount:number):string {
  if(!stats)return 'Team information is loading.';
  if(!stats.needed)return 'Squad limit reached.';
  if(!stats.left[category])return `${category} limit reached.`;
  if(amount>stats.activeMax)return `Maximum allowed bid is ${stats.activeMax.toLocaleString('en-IN')}. Funds are reserved for remaining slots.`;
  return '';
}
function isDraft(value:unknown):value is BidDraft {
  if(!value || typeof value!=='object')return false;
  const item=value as Record<string,unknown>;
  return typeof item.adminId==='string' && typeof item.playerId==='string'
    && Number.isSafeInteger(item.amount) && Number.isSafeInteger(item.baseVersion)
    && Number.isSafeInteger(item.revision) && typeof item.updatedAt==='number' && Number.isFinite(item.updatedAt)
    && (item.teamId===null || typeof item.teamId==='string');
}
export class BidDraftManager {
  private snapshot:AuctionSnapshot|null=null;
  private draft:BidDraft|null=null;
  private loadedAdmin:string|null=null;
  private syncing:Promise<AuctionSnapshot|null>|null=null;
  private storageWarned=false;
  constructor(privateOptions:Options) {this.options=privateOptions;}
  private options:Options;
  private now() {return (this.options.now || Date.now)();}
  private persist() {
    const adminId=this.options.adminId();if(!adminId)return;
    try {
      const storage=this.options.storage();if(!storage)throw Error('Storage unavailable');
      if(this.draft)storage.setItem(key(adminId),JSON.stringify(this.draft));
      else storage.removeItem(key(adminId));
    } catch {
      if(this.draft && !this.storageWarned){this.storageWarned=true;this.options.onStorageError();}
    }
  }
  private view() {
    if(!this.snapshot)return null;
    if(!this.draft)return this.snapshot;
    return {...this.snapshot,state:{...this.snapshot.state,currentBid:this.draft.amount,selectedTeamId:this.draft.teamId}};
  }
  private emit() {const view=this.view();if(view)this.options.onView(view,!!this.draft);}
  accept(snapshot:AuctionSnapshot,acknowledged?:BidDraft) {
    if(this.snapshot && snapshot.version<this.snapshot.version)return;
    this.snapshot=snapshot;
    const adminId=this.options.adminId();
    if(adminId!==this.loadedAdmin) {
      this.draft=null;this.loadedAdmin=adminId;
      if(adminId) {
        try {
          const saved:unknown=JSON.parse(this.options.storage()?.getItem(key(adminId)) || 'null');
          if(isDraft(saved) && saved.adminId===adminId && this.now()-saved.updatedAt>=0 && this.now()-saved.updatedAt<30*60*1000)this.draft=saved;
        } catch {/* Corrupt or unavailable browser storage must not break the auction. */}
      }
    }
    const draft=this.draft;
    if(draft) {
      const state=snapshot.state,player=state.players.find(item=>item.id===state.currentPlayerId);
      if(state.publication.status!=='LIVE' || state.currentPlayerId!==draft.playerId || !player || player.status!=='AVAILABLE'
        || draft.amount<player.basePrice || (draft.teamId!==null && !state.teams.some(team=>team.id===draft.teamId)))this.draft=null;
      else if(acknowledged && acknowledged.playerId===draft.playerId && acknowledged.baseVersion===draft.baseVersion) {
        this.draft=draft.revision===acknowledged.revision || (state.currentBid===draft.amount && state.selectedTeamId===draft.teamId)?null:{...draft,baseVersion:snapshot.version};
      } else if(snapshot.version!==draft.baseVersion) {
        this.draft=null;
        if(state.currentBid!==draft.amount || state.selectedTeamId!==draft.teamId)this.options.onConflict('The auction changed on another device. Your pending bid was cleared; review the latest bid.');
      } else if(!this.syncing && state.currentBid===draft.amount && state.selectedTeamId===draft.teamId)this.draft=null;
    }
    this.persist();this.emit();
  }
  get supportsBids() {return !!this.snapshot?.capabilities?.bidSync && !!this.snapshot?.capabilities?.atomicFinalization;}
  private stage(amount:number,teamId:string|null) {
    const snapshot=this.snapshot,adminId=this.options.adminId();
    if(!snapshot || !adminId)throw Error('Sign in and load the auction first.');
    if(!this.supportsBids)throw Error('The backend is missing the current bid API. Restart both local auction services.');
    const state=snapshot.state,player=state.players.find(item=>item.id===state.currentPlayerId && item.status==='AVAILABLE');
    if(state.publication.status!=='LIVE')throw Error('Bidding is available only while the auction is live.');
    if(!player)throw Error('Select an available player first.');
    if(!Number.isSafeInteger(amount) || amount<player.basePrice)throw Error(`Enter a whole bid of at least ${player.basePrice.toLocaleString('en-IN')}.`);
    if(teamId && bidBlockReason(snapshot.stats[teamId],player.category,amount))teamId=null;
    const current=this.view();
    if(current?.state.currentBid===amount && current.state.selectedTeamId===teamId)return;
    if(!this.syncing && state.currentBid===amount && state.selectedTeamId===teamId) {
      this.draft=null;this.persist();this.emit();return;
    }
    this.draft={adminId,playerId:player.id,amount,teamId,baseVersion:snapshot.version,revision:(this.draft?.revision || 0)+1,updatedAt:this.now()};
    this.persist();this.emit();
  }
  setAmount(amount:number) {this.stage(amount,this.view()?.state.selectedTeamId || null);}
  increase(amount:number) {this.setAmount((this.view()?.state.currentBid || 0)+amount);}
  reset() {
    const state=this.snapshot?.state,player=state?.players.find(item=>item.id===state.currentPlayerId);
    if(!player)throw Error('Select a player first.');
    this.stage(player.basePrice,null);
  }
  selectTeam(id:string) {
    const view=this.view();if(!view)throw Error('Load the auction first.');
    const player=view.state.players.find(item=>item.id===view.state.currentPlayerId);
    if(!player || !view.state.teams.some(team=>team.id===id))throw Error('Select a player and valid team first.');
    const reason=bidBlockReason(view.stats[id],player.category,view.state.currentBid);if(reason)throw Error(reason);
    this.stage(view.state.currentBid,id);
  }
  get pendingKey() {return this.draft?this.draft.playerId+':'+this.draft.baseVersion+':'+this.draft.revision:null;}
  get isSyncing() {return this.syncing!==null;}
  waitForSync() {return this.syncing || Promise.resolve(null);}
  synchronize():Promise<AuctionSnapshot|null> {
    if(this.syncing)return this.syncing;
    const draft=this.draft;
    if(!draft)return Promise.resolve(null);
    if(!this.supportsBids)return Promise.reject(Error('The backend needs the current bid API before saving.'));
    this.syncing=this.options.send(draft.baseVersion,{type:'syncBid',bid:{playerId:draft.playerId,amount:draft.amount,teamId:draft.teamId}})
      .then(snapshot=>{if(this.options.adminId()===draft.adminId)this.accept(snapshot,draft);return snapshot;})
      .finally(()=>{this.syncing=null;});
    return this.syncing;
  }
  async finalize(type:'sell'|'unsold') {
    // The caller cancels scheduled saves. Only an already-sent write needs to finish
    // so this atomic finalization uses its acknowledged version.
    await this.waitForSync();
    const view=this.view();
    if(!this.supportsBids)throw Error('The backend needs the current bid API before finalizing a player.');
    if(!view || view.state.publication.status!=='LIVE' || !view.state.currentPlayerId)throw Error('Select a player in a live auction first.');
    if(type==='sell' && !view.state.selectedTeamId)throw Error('Select the buying team first.');
    const bid={playerId:view.state.currentPlayerId,amount:view.state.currentBid,teamId:type==='unsold'?null:view.state.selectedTeamId};
    const snapshot=await this.options.send(view.version,{type:'finalizeBid',result:type==='sell'?'SOLD':'UNSOLD',bid});
    this.accept(snapshot);return snapshot;
  }
  clear() {this.draft=null;this.persist();this.snapshot=null;this.loadedAdmin=null;}
}
