import test from 'node:test';
import assert from 'node:assert/strict';
import {BidDraftManager} from '../lib/bid-draft.ts';

function fixture({send:customSend,storage:givenStorage,adminId='admin-1'}={}) {
 let snapshot={
  version:0,historyCount:0,redoCount:0,capabilities:{bidSync:true,atomicFinalization:true,websocket:true},
  state:{currentPlayerId:'p1',currentBid:1200,selectedTeamId:null,publication:{status:'LIVE',startsAt:null,announcement:''},config:{totalPurse:30000,capBatsman:7,capAllRounder:8,capBowler:2},players:[{id:'p1',name:'Player One',category:'Batsman',basePrice:1200,status:'AVAILABLE',soldTo:null,soldPrice:0}],teams:[{id:'t1',name:'Team One'},{id:'t2',name:'Team Two'}]},
  stats:Object.fromEntries(['t1','t2'].map(id=>[id,{needed:17,activeMax:5000,left:{Batsman:7,'All-Rounder':8,Bowler:2},counts:{Batsman:0,'All-Rounder':0,Bowler:0},bought:[],remainingPurse:30000,spent:0,totalCap:17,average:1764,blockReason:''}]))
 };
 const data=new Map(),storage=givenStorage || {getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 const calls=[],views=[],conflicts=[];let storageErrors=0;
 function response(version,action) {
  const next=structuredClone(snapshot);next.version=version+1;next.historyCount++;
  next.state.currentBid=action.bid.amount;next.state.selectedTeamId=action.bid.teamId;
  if(action.type==='finalizeBid') {
   const player=next.state.players[0];player.status=action.result==='SOLD'?'SOLD':'UNSOLD';player.soldPrice=action.result==='SOLD'?action.bid.amount:0;player.soldTo=action.result==='SOLD'?action.bid.teamId:null;
   next.state.currentPlayerId=null;next.state.currentBid=0;next.state.selectedTeamId=null;
  }
  snapshot=next;return structuredClone(next);
 }
 const manager=new BidDraftManager({
  adminId:()=>adminId,storage:()=>storage,now:()=>1000,
  send:async(version,action)=>{calls.push({version,action:structuredClone(action)});return customSend?customSend(version,action,response):response(version,action);},
  onView:(view,dirty)=>views.push({view:structuredClone(view),dirty}),
  onConflict:message=>conflicts.push(message),onStorageError:()=>storageErrors++,
 });
 manager.accept(structuredClone(snapshot));
 return {manager,calls,views,conflicts,storage,data,response,snapshot:()=>structuredClone(snapshot),storageErrors:()=>storageErrors};
}
test('rapid price changes render and persist locally without network requests',async()=>{
 const f=fixture();
 for(let i=0;i<8;i++)f.manager.increase(100);
 assert.equal(f.calls.length,0);assert.equal(f.views.at(-1).view.state.currentBid,2000);assert.equal(f.views.at(-1).dirty,true);
 assert.equal(JSON.parse(f.storage.getItem('spl_bid_draft_v1:admin-1')).amount,2000);
 await f.manager.synchronize();assert.equal(f.calls.length,1);assert.equal(f.calls[0].action.type,'syncBid');assert.equal(f.calls[0].action.bid.amount,2000);
 assert.equal(f.views.at(-1).dirty,false);assert.equal(f.storage.getItem('spl_bid_draft_v1:admin-1'),null);
});
test('polling and browser refresh retain a pending bid on the same server version',()=>{
 const f=fixture();f.manager.setAmount(1800);f.manager.selectTeam('t1');
 f.manager.accept(f.snapshot());assert.equal(f.views.at(-1).view.state.currentBid,1800);assert.equal(f.views.at(-1).view.state.selectedTeamId,'t1');
 const restored=fixture({storage:f.storage});assert.equal(restored.views.at(-1).view.state.currentBid,1800);assert.equal(restored.views.at(-1).dirty,true);
});
test('edits made during a sync remain pending and rebase onto its response',async()=>{
 let resolve;
 const f=fixture({send:(version,action,response)=>new Promise(done=>{resolve=()=>done(response(version,action));})});
 f.manager.setAmount(1400);const pending=f.manager.synchronize();f.manager.setAmount(2100);
 assert.equal(f.manager.synchronize(),pending);assert.equal(f.calls.length,1);
 resolve();await pending;
 assert.equal(f.views.at(-1).view.state.currentBid,2100);assert.equal(f.views.at(-1).dirty,true);
 assert.equal(JSON.parse(f.storage.getItem('spl_bid_draft_v1:admin-1')).baseVersion,1);
});
test('Sold immediately sends latest unsynced price and team in a single request',async()=>{
 const f=fixture();f.manager.increase(1000);f.manager.selectTeam('t1');
 const result=await f.manager.finalize('sell');
 assert.equal(f.calls.length,1);assert.deepEqual(f.calls[0].action,{type:'finalizeBid',result:'SOLD',bid:{playerId:'p1',amount:2200,teamId:'t1'}});
 assert.equal(result.state.players[0].soldPrice,2200);assert.equal(f.storage.getItem('spl_bid_draft_v1:admin-1'),null);
});
test('finalization waits only for an already-running sync and uses newer clicks',async()=>{
 let finishSync;
 const f=fixture({send:(version,action,response)=>action.type==='syncBid'?new Promise(resolve=>{finishSync=()=>resolve(response(version,action));}):response(version,action)});
 f.manager.setAmount(1400);f.manager.selectTeam('t1');const sync=f.manager.synchronize();
 f.manager.setAmount(1900);const final=f.manager.finalize('sell');
 assert.equal(f.calls.length,1);finishSync();await sync;await final;
 assert.equal(f.calls.length,2);assert.equal(f.calls[1].version,1);assert.equal(f.calls[1].action.bid.amount,1900);
});
test('Unsold finalizes pending changes without waiting for a timer',async()=>{
 const f=fixture();f.manager.setAmount(1600);
 await f.manager.finalize('unsold');assert.equal(f.calls.length,1);assert.equal(f.calls[0].action.type,'finalizeBid');assert.equal(f.calls[0].action.result,'UNSOLD');assert.equal(f.views.at(-1).view.state.players[0].status,'UNSOLD');
});
test('external changes and switched players cannot replay an old local draft',async()=>{
 const f=fixture();f.manager.setAmount(1700);
 const changed=f.snapshot();changed.version=1;changed.state.currentBid=2500;
 f.manager.accept(changed);assert.equal(f.conflicts.length,1);assert.equal(f.views.at(-1).dirty,false);
 await f.manager.synchronize();assert.equal(f.calls.length,0);
 f.manager.setAmount(2600);const next=f.snapshot();next.version=2;next.state.currentPlayerId=null;f.manager.accept(next);
 assert.equal(f.storage.getItem('spl_bid_draft_v1:admin-1'),null);
});
test('an ambiguous write acknowledged by a later read does not get replayed',async()=>{
 const f=fixture({send:()=>{throw Object.assign(Error('Lost response'),{status:503});}});
 f.manager.setAmount(1700);await assert.rejects(f.manager.synchronize());assert.ok(f.storage.getItem('spl_bid_draft_v1:admin-1'));
 const acknowledged=f.snapshot();acknowledged.version=1;acknowledged.state.currentBid=1700;f.manager.accept(acknowledged);
 assert.equal(f.views.at(-1).dirty,false);await f.manager.synchronize();assert.equal(f.calls.length,1);
});
test('failed finalization preserves pending draft and does not show a completed sale',async()=>{
 const f=fixture({send:()=>{throw Object.assign(Error('Offline'),{status:503});}});
 f.manager.setAmount(1800);f.manager.selectTeam('t1');
 await assert.rejects(f.manager.finalize('sell'));assert.equal(f.calls.length,1);
 assert.equal(f.views.at(-1).view.state.players[0].status,'AVAILABLE');assert.ok(f.storage.getItem('spl_bid_draft_v1:admin-1'));
});
test('local validation enforces phase, base price and team limit',()=>{
 const f=fixture();assert.throws(()=>f.manager.setAmount(100),/at least/);
 f.manager.selectTeam('t1');f.manager.setAmount(6000);
 assert.equal(f.views.at(-1).view.state.selectedTeamId,null);assert.throws(()=>f.manager.selectTeam('t1'),/Maximum allowed/);
 const completed=f.snapshot();completed.state.publication.status='COMPLETE';f.manager.accept(completed);
 assert.throws(()=>f.manager.setAmount(1600),/only while/);assert.equal(f.calls.length,0);
});
test('unavailable local storage warns once while keeping bid controls usable',()=>{
 const f=fixture({storage:{getItem:()=>null,setItem:()=>{throw Error('Full');},removeItem:()=>{throw Error('Blocked');}}});
 f.manager.increase(100);f.manager.increase(100);
 assert.equal(f.views.at(-1).view.state.currentBid,1400);assert.equal(f.storageErrors(),1);
});

test('unchanged bids and reverted local edits never produce sync writes',async()=>{
 const f=fixture();f.manager.setAmount(1200);f.manager.reset();await f.manager.synchronize();
 assert.equal(f.calls.length,0);assert.equal(f.views.at(-1).dirty,false);
 f.manager.setAmount(1700);f.manager.setAmount(1200);await f.manager.synchronize();
 assert.equal(f.calls.length,0);assert.equal(f.storage.getItem('spl_bid_draft_v1:admin-1'),null);
});
test('reverting during an in-flight save queues the necessary corrective change',async()=>{
 let finish;
 const f=fixture({send:(version,action,response)=>new Promise(resolve=>{finish=()=>resolve(response(version,action));})});
 f.manager.setAmount(1700);const pending=f.manager.synchronize();f.manager.setAmount(1200);
 finish();await pending;assert.equal(f.views.at(-1).view.state.currentBid,1200);assert.equal(f.views.at(-1).dirty,true);
 assert.equal(JSON.parse(f.storage.getItem('spl_bid_draft_v1:admin-1')).baseVersion,1);
});

test('new edits returning to the in-flight amount do not trigger a redundant follow-up write',async()=>{
 let finish;
 const f=fixture({send:(version,action,response)=>new Promise(resolve=>{finish=()=>resolve(response(version,action));})});
 f.manager.setAmount(1600);const pending=f.manager.synchronize();f.manager.setAmount(1800);f.manager.setAmount(1600);
 finish();await pending;assert.equal(f.views.at(-1).dirty,false);
 await f.manager.synchronize();assert.equal(f.calls.length,1);
});

test('a delayed old server response cannot replace a newer confirmed result',async()=>{
 const f=fixture();const before=f.snapshot();f.manager.setAmount(1800);f.manager.selectTeam('t1');await f.manager.finalize('sell');
 f.manager.accept(before);assert.equal(f.views.at(-1).view.state.players[0].status,'SOLD');
});

test('an outdated backend is detected before any incompatible bid requests are sent',async()=>{
 const f=fixture(),legacy=f.snapshot();delete legacy.capabilities;f.manager.accept(legacy);
 assert.equal(f.manager.supportsBids,false);assert.throws(()=>f.manager.setAmount(1500),/backend is missing/i);
 await assert.rejects(f.manager.finalize('sell'),/backend needs/i);assert.equal(f.calls.length,0);
});

test('pending local bids survive an outdated backend while incompatible writes stay blocked',async()=>{
 const f=fixture();f.manager.setAmount(1800);
 const legacy=f.snapshot();delete legacy.capabilities;f.manager.accept(legacy);
 assert.equal(f.manager.supportsBids,false);await assert.rejects(f.manager.synchronize(),/backend needs/i);
 assert.equal(f.calls.length,0);assert.equal(JSON.parse(f.storage.getItem('spl_bid_draft_v1:admin-1')).amount,1800);
});
