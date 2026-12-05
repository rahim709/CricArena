import test from 'node:test';
import assert from 'node:assert/strict';
import {MongoAuctionStore} from '../src/mongo-store.js';
import {fakeMongo} from './fake-mongo.js';
import {initialState} from '../src/seed.js';
async function fixture(publication){
 const {client,db}=fakeMongo(),seed=initialState();seed.publication=publication;
 const store=await new MongoAuctionStore(client,db).open(seed);
 let transactions=0,projection;
 const start=client.startSession.bind(client);client.startSession=()=>{transactions++;return start();};
 const collection=db.collection.bind(db);db.collection=name=>{
  const result=collection(name),findOne=result.findOne.bind(result);
  result.findOne=async(query,options)=>{
   const row=await findOne(query,options);
   if(name==='auctions' && options?.projection){projection=options.projection;for(const [key,value] of Object.entries(options.projection))if(value===0)delete row[key];}
   return row;
  };return result;
 };
 return {store,transactions:()=>transactions,projection:()=>projection};
}
test('ordinary admin and public reads open no transactions; public metadata excludes history',async()=>{
 const f=await fixture({status:'LIVE',startsAt:null,announcement:''});
 assert.equal((await f.store.read()).state.publication.status,'LIVE');
 const publicDocument=await f.store.readPublic();
 assert.equal(publicDocument.state.publication.status,'LIVE');assert.equal(f.transactions(),0);
 assert.ok(f.projection().history===0 || f.projection().historyCount);assert.ok(f.projection().future===0 || f.projection().redoCount);assert.deepEqual(publicDocument.history,[]);assert.deepEqual(publicDocument.future,[]);
});
test('only the due scheduled transition opens a transaction and is persisted once',async()=>{
 const f=await fixture({status:'UPCOMING',startsAt:new Date(Date.now()-1000).toISOString(),announcement:''});
 const document=await f.store.readPublic();assert.equal(document.state.publication.status,'LIVE');assert.equal(f.transactions(),1);
 assert.equal((await f.store.read()).version,document.version);assert.equal(f.transactions(),1);
});
test('future scheduled reads remain nontransactional',async()=>{
 const f=await fixture({status:'UPCOMING',startsAt:new Date(Date.now()+60000).toISOString(),announcement:''});
 assert.equal((await f.store.readPublic()).state.publication.status,'UPCOMING');assert.equal(f.transactions(),0);
});
