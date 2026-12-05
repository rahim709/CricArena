import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {Duplex} from 'node:stream';
import {createRequire} from 'node:module';
import {AuctionSocketHub} from '../src/auction-websocket.js';
import {fakeMongo} from './fake-mongo.js';
import {MongoAuctionStore} from '../src/mongo-store.js';
import {initialState} from '../src/seed.js';
import {createAPI} from '../src/api.js';
const require=createRequire(import.meta.url);
const {Receiver}=require('ws');
class Socket extends EventEmitter {
 constructor(){super();this.readyState=1;this.bufferedAmount=0;this.frames=[];this.code=null;}
 send(data){this.frames.push(JSON.parse(data));this.emit('sent');}
 ping(){this.emit('pong');}
 close(code){if(this.readyState===3)return;this.code=code;this.readyState=3;this.emit('close');}
 terminate(){this.close(1006);}
}
class FakeServer {constructor(options){this.options=options;}close(){}}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function fixture({real=false,status='LIVE',startsAt=null}={}) {
 const {client,db}=fakeMongo(),seed=initialState();seed.publication={status,startsAt,announcement:''};seed.currentPlayerId='spl_1';seed.currentBid=seed.players.find(p=>p.id==='spl_1').basePrice;
 const store=await new MongoAuctionStore(client,db).open(seed);
 const cursor=new EventEmitter();let watches=0,closed=0,options;
 cursor.close=async()=>{closed++;cursor.emit('close');};
 db.command=async()=>({operationTime:'test-time'});
 db.watch=(_pipeline,value)=>{watches++;options=value;return cursor;};
 const hub=new AuctionSocketHub(db,store,{debounceMs:2,heartbeatMs:100000,lifetimeMs:100000,...(real?{}:{WebSocketServerImpl:FakeServer})});
 const api=createAPI(store,{admins:{current:async request=>request.headers.get('cookie')==='admin=ok'?{id:'admin',username:'admin'}:null}});
 const send=async(action,cookie='admin=ok')=>api(new Request('http://test/api/auction/actions',{method:'POST',headers:{cookie},body:JSON.stringify({version:(await store.read()).version,action})}));
 return {hub,db,store,cursor,send,watches:()=>watches,closed:()=>closed,options:()=>options};
}
function nextFrame(socket,predicate) {
 const existing=socket.frames.find(predicate);if(existing)return Promise.resolve(existing);
 return new Promise(resolve=>{const listener=()=>{const value=socket.frames.find(predicate);if(value){socket.off('sent',listener);resolve(value);}};socket.on('sent',listener);});
}
test('HTTP bid save broadcasts the new public amount and team to every WebSocket viewer',{timeout:2000},async t=>{
 const f=await fixture();t.after(()=>f.hub.close());const a=new Socket(),b=new Socket();await f.hub.add(a);await f.hub.add(b);
 assert.equal(f.watches(),1);assert.equal(f.options().startAtOperationTime,'test-time');
 const waiting=Promise.all([nextFrame(a,frame=>frame.data.currentBid===1800),nextFrame(b,frame=>frame.data.currentBid===1800)]);
 assert.equal((await f.send({type:'syncBid',bid:{playerId:'spl_1',amount:1800,teamId:'t1'}})).status,200);
 f.cursor.emit('change',{ns:{coll:'auctions'}});
 const frames=await waiting;
 assert.ok(frames.every(frame=>frame.data.highestBidder.id==='t1'));
 assert.equal(frames[0].data.state,undefined);assert.equal(frames[0].data.history,undefined);assert.equal(frames[0].data.admins,undefined);
});
test('direct database player edits reach viewers without another viewer HTTP request',{timeout:2000},async t=>{
 const f=await fixture();t.after(()=>f.hub.close());const socket=new Socket();await f.hub.add(socket);
 const waiting=nextFrame(socket,frame=>frame.data.currentPlayer.name==='Updated directly in MongoDB');
 await f.db.collection('players').updateOne({_id:'spl_1'},{$set:{name:'Updated directly in MongoDB'}});
 f.cursor.emit('change',{ns:{coll:'players'}});
 const frame=await waiting;assert.equal(frame.data.version,0);assert.equal(frame.data.currentPlayer.name,'Updated directly in MongoDB');
});
test('unchanged snapshots are not sent repeatedly and reconnecting viewers receive current data',async t=>{
 const f=await fixture();t.after(()=>f.hub.close());const a=new Socket();await f.hub.add(a);const count=a.frames.length;
 await f.hub.refresh();await f.hub.refresh();assert.equal(a.frames.length,count);
 const b=new Socket();await f.hub.add(b);assert.equal(b.frames.length,1);
 a.close(1000);assert.equal(f.closed(),0);b.close(1000);assert.equal(f.closed(),1);
});
test('public sockets cannot perform mutations and HTTP writes still need admin login',async t=>{
 const f=await fixture();t.after(()=>f.hub.close());const socket=new Socket();await f.hub.add(socket);const before=await f.store.read();
 socket.emit('message',Buffer.from(JSON.stringify({type:'setBid',value:9999})));
 assert.equal(socket.code,1008);assert.deepEqual(await f.store.read(),before);
 assert.equal((await f.send({type:'syncBid',bid:{playerId:'spl_1',amount:1400,teamId:'t1'}},'')).status,401);
});
test('backend declares matching bid capabilities and atomically finalizes a pending price',async t=>{
 const f=await fixture();t.after(()=>f.hub.close());
 const response=await f.send({type:'finalizeBid',result:'SOLD',bid:{playerId:'spl_1',amount:2400,teamId:'t1'}});
 assert.equal(response.status,200);const body=await response.json();
 assert.deepEqual(body.capabilities,{bidSync:true,atomicFinalization:true,websocket:true});
 assert.equal(body.state.players.find(p=>p.id==='spl_1').soldPrice,2400);
});
test('real WebSocket upgrade and wire frames work without opening a network port',{timeout:2000},async t=>{
 const f=await fixture({real:true});t.after(()=>f.hub.close());
 const receiver=new Receiver({isServer:false}),frames=[];
 let resolveFrame;const received=new Promise(resolve=>{resolveFrame=resolve;});
 receiver.on('message',data=>{frames.push(JSON.parse(data.toString()));resolveFrame();});
 receiver.on('error',()=>{});
 class MemorySocket extends Duplex {
  constructor(){super();this.headers=Buffer.alloc(0);this.upgraded=false;}
  _read(){}
  _write(chunk,_encoding,done) {
   if(!this.upgraded) {
    this.headers=Buffer.concat([this.headers,Buffer.from(chunk)]);const index=this.headers.indexOf('\r\n\r\n');
    if(index!==-1){this.upgraded=true;const rest=this.headers.subarray(index+4);if(rest.length)receiver.write(rest);}
   } else receiver.write(chunk);
   done();
  }
  setTimeout(){return this;}
  setNoDelay(){return this;}
 }
 const socket=new MemorySocket();
 t.after(()=>{for(const client of f.hub.clients.keys())client.terminate();socket.destroy();receiver.destroy();});
 f.hub.upgrade({method:'GET',url:'/api/auction/socket',headers:{upgrade:'websocket',connection:'Upgrade','sec-websocket-key':Buffer.alloc(16,1).toString('base64'),'sec-websocket-version':'13','sec-websocket-protocol':'cricarena.v1',origin:'http://localhost:3000'}},socket,Buffer.alloc(0));
 await received;assert.match(socket.headers.toString(),/^HTTP\/1.1 101/);assert.equal(frames[0].type,'snapshot');assert.equal(frames[0].data.currentPlayer.id,'spl_1');
});

test('saved auction status reaches existing viewers and is present on the first frame for new viewers',{timeout:2000},async t=>{
 const f=await fixture({status:'UPCOMING'});t.after(()=>f.hub.close());
 const viewer=new Socket();await f.hub.add(viewer);
 assert.equal(viewer.frames.at(-1).data.publication.status,'UPCOMING');
 for(const status of ['LIVE','COMPLETE']) {
  const response=await f.send({type:'setPublication',publication:{status,startsAt:null,announcement:''}});
  assert.equal(response.status,200);
  f.hub.changed();
  await nextFrame(viewer,frame=>frame.data.publication.status===status);
 }
 const newcomer=new Socket();await f.hub.add(newcomer);
 assert.equal(newcomer.frames[0].data.publication.status,'COMPLETE');
});
