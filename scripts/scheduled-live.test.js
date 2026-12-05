import test from 'node:test';
import assert from 'node:assert/strict';
import {fakeMongo} from './fake-mongo.js';
import {MongoAuctionStore} from '../src/mongo-store.js';
import {createAPI} from '../src/api.js';
import {initialState} from '../src/seed.js';

async function fixture(publication) {
  const {client,db}=fakeMongo(),seed=initialState();seed.publication=publication;
  const store=await new MongoAuctionStore(client,db).open(seed);
  return {client,db,store,api:createAPI(store)};
}
const due={status:'UPCOMING',startsAt:'2000-01-01T00:00:00.000Z',announcement:'Scheduled auction'};
test('a due auction becomes live publicly without an admin and persists once',async()=>{
 const {client,db,store,api}=await fixture(due);
 const beforePlayers=await db.collection('players').find({}).toArray();
 const response=await api(new Request('http://test/api/auction/public'));assert.equal(response.status,200);
 const feed=await response.json();assert.equal(feed.publication.status,'LIVE');assert.equal(feed.version,1);
 const saved=await db.collection('auctions').findOne({_id:'main'});assert.equal(saved.publication.status,'LIVE');assert.equal(saved.history.length,0);
 assert.deepEqual(await db.collection('players').find({}).toArray(),beforePlayers);
 await store.read();await store.read();assert.equal(await db.collection('auction_events').countDocuments(),1);
 const event=await db.collection('auction_events').findOne({version:1});assert.equal(event.action,'scheduledLive');assert.equal(event.username,'system');
 assert.equal((await new MongoAuctionStore(client,db).open().then(s=>s.read())).state.publication.status,'LIVE');
});
test('future, absent, Live and Complete schedules are left unchanged',async()=>{
 for(const publication of [{...due,startsAt:'2999-01-01T00:00:00.000Z'},{...due,startsAt:null},{...due,status:'LIVE'},{...due,status:'COMPLETE'}]) {
  const {store,db}=await fixture(publication);
  const doc=await store.read();assert.deepEqual(doc.state.publication,publication);assert.equal(doc.version,0);assert.equal(await db.collection('auction_events').countDocuments(),0);
 }
});
test('concurrent viewers commit a single scheduled transition',async()=>{
 const {store,db}=await fixture(due);
 const results=await Promise.all(Array.from({length:8},()=>store.read()));
 assert.ok(results.every(d=>d.state.publication.status==='LIVE'&&d.version===1));
 assert.equal(await db.collection('auction_events').countDocuments(),1);
});
test('a due schedule saved by an admin activates on the next read',async()=>{
 const {applyAction}=await import('../src/actions.js');
 const {store}=await fixture({...due,startsAt:null});
 await store.transact(0,doc=>applyAction(doc,{type:'setPublication',publication:due}));
 const result=await store.read();assert.equal(result.state.publication.status,'LIVE');assert.equal(result.version,2);
});
test('automatic activation still rejects anonymous administrative mutations',async()=>{
 const {store,api}=await fixture(due);await store.read();
 const response=await api(new Request('http://test/api/auction/actions',{method:'POST',body:JSON.stringify({version:1,action:{type:'setBid',value:2000}})}));
 assert.equal(response.status,401);
});
