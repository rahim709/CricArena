export type Category = 'Batsman' | 'All-Rounder' | 'Bowler';
export type AuctionStatus = 'UPCOMING' | 'LIVE' | 'COMPLETE';
export interface PlayerPhoto { source: 'provided' | 'placeholder'; localPath?: string; storagePath?: string|null; revision?: string|null }
export interface Player {
  id: string; name: string; category: Category; basePrice: number;
  status: 'AVAILABLE' | 'SOLD' | 'UNSOLD'; soldTo: string | null; soldPrice: number; photo?: PlayerPhoto;
}
export interface Team { id: string; name: string; logoUrl?: string | null }
export interface AuctionConfig { totalPurse: number; capBatsman: number; capAllRounder: number; capBowler: number }
export interface Publication { status: AuctionStatus; startsAt: string | null; announcement: string }
export interface AuctionState {
  players: Player[]; teams: Team[]; config: AuctionConfig; publication: Publication;
  currentPlayerId: string | null; selectedTeamId: string | null; currentBid: number;
}
export interface TeamStats {
  bought: Player[]; spent: number; remainingPurse: number; counts: Record<Category,number>;
  left: Record<Category,number>; totalCap: number; needed: number; activeMax: number; average: number; blockReason: string;
}
export interface AuctionSnapshot { capabilities?:{bidSync:boolean;atomicFinalization:boolean;websocket?:boolean}; state: AuctionState; version: number; historyCount: number; redoCount: number; stats: Record<string,TeamStats> }
export interface Admin { id: string; username: string; displayName: string; role: 'admin' }
export interface LoginProfile { displayName: string }
export interface AdminSession { admin: Admin | null; loginProfile?: LoginProfile }
export type PlayerFields = Pick<Player,'name'|'category'|'basePrice'>;
export type PlayerDraft = Omit<Player,'basePrice'> & {basePrice:number|string};
export type NewPlayerDraft = Omit<PlayerFields,'basePrice'> & {basePrice:number|string};
export type RulesDraft = {config:Record<keyof AuctionConfig,number|string>;teams:Team[]};
export interface BidPayload {playerId:string;amount:number;teamId:string|null}
export type AuctionAction =
  | {type:'undo'|'redo'|'resetBid'|'requeue'}
  | {type:'sell'|'unsold';bid?:BidPayload}
  | {type:'syncBid';bid:BidPayload}
  | {type:'finalizeBid';result:'SOLD'|'UNSOLD';bid:BidPayload}
  | {type:'selectPlayer';id:string|null}
  | {type:'selectTeam'|'releasePlayer';id:string}
  | {type:'randomPlayer';category:Category|'ALL'}
  | {type:'setBid';value:number}
  | {type:'addPlayer';player:PlayerFields}
  | {type:'editPlayer';id:string;player:PlayerFields}
  | {type:'deletePlayer';id:string;confirmation:string}
  | {type:'resetResults';confirmation:string}
  | {type:'importCSV';csv:string}
  | {type:'restore';state:unknown}
  | {type:'settings';config:AuctionConfig;teams:Team[]}
  | {type:'setPublication';publication:Publication};
export type PublicPlayer = Pick<Player,'id'|'name'|'category'|'soldPrice'|'photo'>;
export interface PublicTeam extends Team { players:PublicPlayer[]; remainingPurse:number; spent:number; totalCap:number; categoryCounts:Record<Category,number> }
export interface PublicSnapshot {
  version:number; unsoldCount:number;
  publication:Publication; currentPlayer:Pick<Player,'id'|'name'|'category'|'basePrice'|'photo'>|null;
  currentBid:number; highestBidder:Team|null; teams:PublicTeam[]; totalPlayers:number; soldCount:number; availableCount:number;
}
export interface RouteContext {params:Promise<{path?:string[]}>}
export type ApiError = Error & {status?:number};
export function toError(value:unknown):ApiError {
  return value instanceof Error ? value as ApiError : new Error(typeof value==='string'?value:'Something went wrong. Please try again.');
}
