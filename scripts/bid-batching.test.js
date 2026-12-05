import test from 'node:test';
import assert from 'node:assert/strict';
import {fakeMongo} from './fake-mongo.js';
import {MongoAuctionStore} from '../src/mongo-store.js';
import {createAPI} from '../src/api.js';
import {initialState} from '../src/seed.js';
import {applyAction} from '../src/actions.js';
async function fixture(status='LIVE') {
 const {client,db}=fakeMongo(),seed=initialState();seed.publication.status=status;seed.currentPlayerId='spl_1';seed.currentBid=seed.players.find(p=>p.id==='spl_1').basePrice;
 const store=await new MongoAuctionStore(client,db).open(seed);
 const api=createAPI(store,{admins:{current:async r=>r.headers.get('cookie')==='admin=ok'?{id:'admin',username:'admin'}:null}});
 const send=async(action,{version,cookie='admin=ok'}={})=>api(new Request('http://test/api/auction/actions',{method:'POST',headers:{cookie},body:JSON.stringify({version:version??(await store.read()).version,action})}));
 return {store,db,send};
}
test('syncBid saves bid and leading team in one versioned transaction',async()=>{
 const {store,send}=await fixture();
 assert.equal((await send({type:'syncBid',bid:{playerId:'spl_1',amount:1400,teamId:'t1'}})).status,200);
 const doc=await store.read();assert.equal(doc.version,1);assert.equal(doc.state.currentBid,1400);assert.equal(doc.state.selectedTeamId,'t1');
});
test('Sold immediately uses the latest unsynced bid and team, and undo restores that bid',async()=>{
 const {store,send}=await fixture();
 const response=await send({type:'finalizeBid',result:'SOLD',bid:{playerId:'spl_1',amount:2200,teamId:'t1'}});
 assert.equal(response.status,200);
 const doc=await store.read(),player=doc.state.players.find(p=>p.id==='spl_1');
 assert.equal(doc.version,1);assert.equal(player.status,'SOLD');assert.equal(player.soldPrice,2200);assert.equal(player.soldTo,'t1');
 const undone=await store.transact(1,d=>applyAction(d,{type:'undo'}));assert.equal(undone.state.currentBid,2200);assert.equal(undone.state.selectedTeamId,'t1');
});
test('Unsold accepts the latest pending bid without a preliminary sync',async()=>{
 const {store,send}=await fixture();
 assert.equal((await send({type:'finalizeBid',result:'UNSOLD',bid:{playerId:'spl_1',amount:1800,teamId:null}})).status,200);
 assert.equal((await store.read()).state.players.find(p=>p.id==='spl_1').status,'UNSOLD');
});
test('invalid drafts, stale players and over-budget finals do not alter auction data',async()=>{
 const {store,send}=await fixture(),before=await store.read();
 for(const bid of [{playerId:'spl_2',amount:1400,teamId:'t1'},{playerId:'spl_1',amount:-10,teamId:'t1'},{playerId:'spl_1',amount:999999,teamId:'t1'},{playerId:'spl_1',amount:1400,teamId:{$ne:null}}]) {
  for(const type of ['syncBid','finalizeBid']) {assert.equal((await send({type,result:'SOLD',bid})).status,400);assert.deepEqual(await store.read(),before);}
 }
 assert.equal((await send({type:'finalizeBid',result:'SOLD',bid:{playerId:'spl_1',amount:1400,teamId:'t1'}},{version:99})).status,409);
});
test('sync/final actions require Live status and admin login',async()=>{
 for(const status of ['UPCOMING','COMPLETE']) {
  const {send,store}=await fixture(status),before=await store.read();
  assert.equal((await send({type:'syncBid',bid:{playerId:'spl_1',amount:1400,teamId:'t1'}})).status,400);
  assert.equal((await send({type:'finalizeBid',result:'SOLD',bid:{playerId:'spl_1',amount:1400,teamId:'t1'}})).status,400);assert.deepEqual(await store.read(),before);
 }
 const {send}=await fixture();assert.equal((await send({type:'syncBid',bid:{playerId:'spl_1',amount:1400,teamId:'t1'}},{cookie:''})).status,401);
});

test('finalization rejects invalid results, missing buyer and duplicate submissions',async()=>{
 const {store,send}=await fixture(),before=await store.read();
 assert.equal((await send({type:'finalizeBid',result:'OTHER',bid:{playerId:'spl_1',amount:1400,teamId:'t1'}})).status,400);
 assert.equal((await send({type:'finalizeBid',result:'SOLD',bid:{playerId:'spl_1',amount:1400,teamId:null}})).status,400);
 assert.deepEqual(await store.read(),before);
 const action={type:'finalizeBid',result:'SOLD',bid:{playerId:'spl_1',amount:1400,teamId:'t1'}};
 assert.equal((await send(action,{version:0})).status,200);
 assert.equal((await send(action,{version:0})).status,409);
 assert.equal((await store.read()).version,1);
});
