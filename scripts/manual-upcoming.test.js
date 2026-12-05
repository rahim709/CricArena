import test from 'node:test';
import assert from 'node:assert/strict';
import {MongoAuctionStore} from '../src/mongo-store.js';
import {applyAction} from '../src/actions.js';
import {initialState} from '../src/seed.js';
import {fakeMongo} from './fake-mongo.js';

test('manual return to Upcoming clears an expired start across reads and restart',async()=>{
 for(const status of ['LIVE','COMPLETE']) {
  const {client,db}=fakeMongo(),seed=initialState();
  seed.publication={status,startsAt:'2000-01-01T00:00:00.000Z',announcement:'Welcome'};
  const store=await new MongoAuctionStore(client,db).open(seed);
  await store.transact(0,doc=>applyAction(doc,{type:'setPublication',publication:{...seed.publication,status:'UPCOMING'}}));
  for(let i=0;i<3;i++){
   const result=await store.read();assert.equal(result.state.publication.status,'UPCOMING');assert.equal(result.state.publication.startsAt,null);assert.equal(result.state.publication.announcement,'Welcome');assert.equal(result.version,1);
  }
  const restarted=await new MongoAuctionStore(client,db).open();
  assert.equal((await restarted.read()).state.publication.status,'UPCOMING');
  assert.equal(await db.collection('auction_events').countDocuments({action:'scheduledLive'}),0);
 }
});
test('manual Upcoming preserves a future schedule and no-schedule status',async()=>{
 for(const startsAt of [null,'2999-01-01T00:00:00.000Z']) {
  const {client,db}=fakeMongo(),seed=initialState();seed.publication={status:'LIVE',startsAt,announcement:''};
  const store=await new MongoAuctionStore(client,db).open(seed);
  await store.transact(0,doc=>applyAction(doc,{type:'setPublication',publication:{...seed.publication,status:'UPCOMING'}}));
  assert.deepEqual((await store.read()).state.publication,{status:'UPCOMING',startsAt,announcement:''});
 }
});
