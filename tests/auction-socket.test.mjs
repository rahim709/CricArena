import test from 'node:test';
import assert from 'node:assert/strict';
import {connectAuctionSocket} from '../lib/auction-socket.ts';
import {socketConfig,availableSocketConfig} from '../lib/socket-config.ts';
const flush=async()=>{for(let i=0;i<10;i++)await Promise.resolve();};
const snapshot={version:1,currentBid:1700,publication:{status:'LIVE',startsAt:null,announcement:''},totalPlayers:115,soldCount:0,availableCount:115,teams:[],currentPlayer:null,highestBidder:null};
test('older pushed snapshots cannot roll back newer auction results',async()=>{
 const handlers=new Map(),versions=[];
 const stop=connectAuctionSocket(data=>versions.push(data.version),()=>{},{
  getConfig:async()=>({url:'ws://localhost:4000/api/auction/socket'}),
  createSocket:()=>({addEventListener:(event,callback)=>handlers.set(event,callback),close:()=>{}}),
 });
 await flush();
 for(const version of [5,3,6])handlers.get('message')({data:JSON.stringify({type:'snapshot',data:{...snapshot,version}})});
 assert.deepEqual(versions,[5,6]);stop();
});
test('returning to the tab reconnects once and ignores an older unfinished discovery',async t=>{
 const originalWindow=globalThis.window,originalDocument=globalThis.document;
 t.after(()=>{if(originalWindow===undefined)delete globalThis.window;else globalThis.window=originalWindow;if(originalDocument===undefined)delete globalThis.document;else globalThis.document=originalDocument;});
 const events=new EventTarget();globalThis.window=events;globalThis.document=events;events.visibilityState='visible';
 const discoveries=[];let sockets=0,reads=0;
 const stop=connectAuctionSocket(()=>{},()=>{},{
  getConfig:()=>new Promise(resolve=>discoveries.push(resolve)),
  readSnapshot:async()=>{reads++;return snapshot;},
  createSocket:()=>{sockets++;return {addEventListener:()=>{},close:()=>{}};},
 });
 events.dispatchEvent(new Event('visibilitychange'));assert.equal(discoveries.length,2);
 discoveries[1]({url:'ws://localhost:4000/api/auction/socket'});await flush();
 discoveries[0]({url:'ws://localhost:4000/api/auction/socket'});await flush();
 assert.equal(sockets,1);assert.equal(reads,1);stop();
 events.dispatchEvent(new Event('online'));assert.equal(discoveries.length,2);
});
test('WebSocket client applies pushed snapshots without fetching after each message',async()=>{
 const handlers=new Map();let configs=0,updates=0,closed=0;const status=[];
 const stop=connectAuctionSocket(data=>{updates++;assert.equal(data.currentBid,1700);},value=>status.push(value),{
  getConfig:async()=>{configs++;return {url:'ws://localhost:4000/api/auction/socket'};},
  createSocket:()=>({addEventListener:(event,callback)=>handlers.set(event,callback),close:()=>closed++}),
 });
 await flush();handlers.get('message')({data:JSON.stringify({type:'snapshot',data:snapshot})});
 handlers.get('message')({data:JSON.stringify({type:'snapshot',data:snapshot})});
 assert.equal(configs,1);assert.equal(updates,2);assert.equal(status.at(-1),true);
 handlers.get('message')({data:'invalid-json'});assert.equal(updates,2);
 stop();handlers.get('message')({data:JSON.stringify({type:'snapshot',data:snapshot})});assert.equal(updates,2);assert.equal(closed,1);
});
test('WebSocket reconnects once after close/error and cancels retry when leaving',async()=>{
 const sockets=[],timers=new Map();let id=0;
 const stop=connectAuctionSocket(()=>{},()=>{},{
  getConfig:async()=>({url:'wss://backend.example/api/auction/socket'}),
  readSnapshot:()=>new Promise(()=>{}),
  createSocket:()=>{const handlers=new Map();sockets.push(handlers);return {addEventListener:(event,callback)=>handlers.set(event,callback),close:()=>{}};},
  schedule:(callback,delay)=>{timers.set(++id,{callback,delay});return id;},cancel:key=>timers.delete(key),
 });
 await flush();sockets[0].get('error')();sockets[0].get('close')();assert.equal(timers.size,1);
 const [key,timer]=[...timers][0];assert.equal(timer.delay,1000);timers.delete(key);timer.callback();await flush();assert.equal(sockets.length,2);
 sockets[1].get('close')();assert.equal(timers.size,1);stop();assert.equal(timers.size,0);
});
test('socket configuration uses BACKEND_URL and maps loopback to the phone-facing host',async()=>{
 const local=await socketConfig(new Request('http://localhost:3000/api/auction/socket-config'),'http://127.0.0.1:4000').json();
 assert.equal(local.url,'ws://127.0.0.1:4000/api/auction/socket');
 const phone=await socketConfig(new Request('http://internal:3000/api/auction/socket-config',{headers:{host:'192.168.1.10:3000'}}),'http://127.0.0.1:4000').json();
 assert.equal(phone.url,'ws://192.168.1.10:4000/api/auction/socket');
 const hosted=await socketConfig(new Request('https://site.example/api/auction/socket-config'),'https://backend.example').json();
 assert.equal(hosted.url,'wss://backend.example/api/auction/socket');
 assert.equal(socketConfig(new Request('https://site.example/api/auction/socket-config'),'https://user:secret@backend.example').status,503);
});

test('stalled sockets time out, fetch saved status during outages and stop fetching after recovery',async()=>{
 const timers=new Map(),sockets=[],updates=[];let id=0,reads=0;
 const stop=connectAuctionSocket(data=>updates.push(data),()=>{},{
  getConfig:async()=>({url:'ws://localhost:4000/api/auction/socket'}),
  readSnapshot:async()=>{reads++;return {...snapshot,publication:{...snapshot.publication,status:'COMPLETE'}};},
  createSocket:()=>{const handlers=new Map();sockets.push(handlers);return {addEventListener:(event,callback)=>handlers.set(event,callback),close:()=>{}};},
  schedule:(callback,delay)=>{timers.set(++id,{callback,delay});return id;},cancel:key=>timers.delete(key),
 });
 const fire=async delay=>{const entry=[...timers].find(([,timer])=>timer.delay===delay);assert.ok(entry);timers.delete(entry[0]);entry[1].callback();await flush();};
 await flush();await fire(8000);
 assert.equal(reads,1);assert.equal(updates.at(-1).publication.status,'COMPLETE');
 await fire(2000);assert.equal(reads,2);
 await fire(1000);
 sockets[1].get('message')({data:JSON.stringify({type:'snapshot',data:snapshot})});
 assert.equal(updates.at(-1).publication.status,'LIVE');assert.equal(timers.size,0);
 stop();assert.equal(timers.size,0);
});

test('socket discovery verifies the running backend before exposing a socket URL',async()=>{
 const request=new Request('http://localhost:3000/api/auction/socket-config');
 for(const response of [Response.json({error:'Unauthorized'},{status:401}),Response.json({websocket:false}),new Response('Not found',{status:404})]) {
  const config=await availableSocketConfig(request,'http://127.0.0.1:4000',async()=>response);
  assert.equal(config.status,503);assert.equal(config.headers.get('Retry-After'),'30');
  assert.equal('url' in await config.json(),false);
 }
 const config=await availableSocketConfig(request,'http://127.0.0.1:4000',async(url,options)=>{
  assert.equal(url,'http://127.0.0.1:4000/api/auction/capabilities');assert.equal(options.cache,'no-store');
  return Response.json({websocket:true});
 });
 assert.equal(config.status,200);assert.equal((await config.json()).url,'ws://127.0.0.1:4000/api/auction/socket');
 const unavailable=await availableSocketConfig(request,'http://127.0.0.1:4000',async()=>{throw Error('Connection refused');});
 assert.equal(unavailable.status,503);assert.equal(unavailable.headers.get('Retry-After'),'5');
});

test('unsupported backend uses a ten-second data fallback without creating sockets',async t=>{
 const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
 globalThis.fetch=async()=>Response.json({error:'Unsupported'},{status:503,headers:{'Retry-After':'30'}});
 const timers=new Map();let id=0,reads=0,sockets=0;
 const stop=connectAuctionSocket(()=>{},()=>{},{readSnapshot:async()=>{reads++;return snapshot;},createSocket:()=>{sockets++;throw Error('Must not open');},schedule:(callback,delay)=>{timers.set(++id,{callback,delay});return id;},cancel:key=>timers.delete(key)});
 await flush();assert.equal(sockets,0);assert.equal(reads,1);
 assert.ok([...timers.values()].some(timer=>timer.delay===10000));
 assert.equal([...timers.values()].some(timer=>timer.delay===2000),false);stop();assert.equal(timers.size,0);
});
