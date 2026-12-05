import test from 'node:test';
import assert from 'node:assert/strict';
import {fakeMongo} from './fake-mongo.js';
import {MongoAuctionStore} from '../src/mongo-store.js';
import {createAPI} from '../src/api.js';
import {initialState} from '../src/seed.js';
async function fixture(status) {
 const {client,db}=fakeMongo(),seed=initialState();seed.publication.status=status;seed.currentPlayerId='spl_1';seed.currentBid=seed.players.find(p=>p.id==='spl_1').basePrice;
 const store=await new MongoAuctionStore(client,db).open(seed);
 const api=createAPI(store,{admins:{current:async request=>request.headers.get('cookie')==='admin=ok'?{id:'admin',username:'admin'}:null}});
 const send=async(action,cookie='admin=ok',version)=>api(new Request('http://test/api/auction/actions',{method:'POST',headers:{cookie},body:JSON.stringify({version:version??(await store.read()).version,action})}));
 return {store,send};
}
test('Upcoming and Complete reject all bidding operations atomically',async()=>{
 for(const status of ['UPCOMING','COMPLETE']) {
  const {store,send}=await fixture(status),before=await store.read();
  for(const action of [{type:'selectPlayer',id:'spl_1'},{type:'randomPlayer',category:'ALL'},{type:'selectTeam',id:'t1'},{type:'setBid',value:1200},{type:'resetBid'},{type:'sell'},{type:'unsold'}]) {
   const response=await send(action);assert.equal(response.status,400);assert.match((await response.json()).error,/only while the auction is live/);
   assert.deepEqual(await store.read(),before);
  }
 }
});
test('Live allows selecting a team, setting bids and selling',async()=>{
 const {store,send}=await fixture('LIVE');
 assert.equal((await send({type:'setBid',value:1200})).status,200);
 assert.equal((await send({type:'selectTeam',id:'t1'})).status,200);
 assert.equal((await send({type:'sell'})).status,200);
 assert.equal((await store.read()).state.players.find(p=>p.id==='spl_1').status,'SOLD');
});
test('admin can switch Upcoming to Live and then bid; viewers still cannot',async()=>{
 const {store,send}=await fixture('UPCOMING');
 assert.equal((await send({type:'selectTeam',id:'t1'},'')).status,401);
 assert.equal((await send({type:'selectPlayer',id:'spl_1'})).status,400);
 assert.equal((await send({type:'setPublication',publication:{status:'LIVE',startsAt:null,announcement:''}})).status,200);
 assert.equal((await send({type:'selectPlayer',id:'spl_1'})).status,200);
 assert.equal((await send({type:'selectTeam',id:'t1'})).status,200);
 const doc=await store.read();
 assert.equal((await send({type:'setPublication',publication:{...doc.state.publication,status:'COMPLETE'}})).status,200);
 assert.equal((await send({type:'setBid',value:1200})).status,400);
 assert.equal((await send({type:'selectTeam',id:'t1'},'admin=ok',doc.version)).status,409);
});
