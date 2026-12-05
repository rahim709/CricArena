import test from 'node:test';
import assert from 'node:assert/strict';
import {AdminRefresh} from '../lib/admin-refresh.ts';
const flush=async()=>{for(let i=0;i<15;i++)await Promise.resolve();};
test('a failed refresh recovers without another socket event',async()=>{
 let version=4,loads=0;
 const queue=new AdminRefresh({version:()=>version,blocked:()=>false,load:async()=>{if(++loads===1)throw Error('temporary');return {version:5};},accept:s=>{version=s.version;},error:()=>{}});
 try{queue.receive({version:5});await new Promise(resolve=>setTimeout(resolve,650));assert.equal(version,5);assert.equal(loads,2);}finally{queue.stop();}
});
test('a lagging refresh retries and stopping cancels the retry',async()=>{
 let loads=0;
 const queue=new AdminRefresh({version:()=>4,blocked:()=>false,load:async()=>{loads++;return {version:4};},accept:()=>{},error:()=>{}});
 queue.receive({version:5});await flush();queue.stop();await new Promise(resolve=>setTimeout(resolve,300));assert.equal(loads,1);
});
test('own writes and repeated fallback snapshots trigger no authenticated fetch',async()=>{
 let loads=0;const queue=new AdminRefresh({version:()=>4,blocked:()=>false,load:async()=>{loads++;return {version:4};},accept:()=>{},error:()=>{}});
 queue.receive({version:4});queue.receive({version:3});await flush();assert.equal(loads,0);queue.stop();
});
test('a new version received during a write waits without timers and skips redundant reload after acknowledgement',async()=>{
 let blocked=true,version=4,loads=0;
 const queue=new AdminRefresh({version:()=>version,blocked:()=>blocked,load:async()=>{loads++;return {version:5};},accept:snapshot=>{version=snapshot.version;},error:()=>{}});
 queue.receive({version:5});await flush();assert.equal(loads,0);
 version=5;blocked=false;await queue.resume();assert.equal(loads,0);
 queue.receive({version:6});await flush();assert.equal(loads,1);queue.stop();
});
test('queued external versions load once syncing finishes',async()=>{
 let blocked=true,version=4,loads=0;
 const queue=new AdminRefresh({version:()=>version,blocked:()=>blocked,load:async()=>{loads++;return {version:6};},accept:snapshot=>{version=snapshot.version;},error:()=>{}});
 queue.receive({version:5});queue.receive({version:6});assert.equal(loads,0);
 blocked=false;await queue.resume();assert.equal(loads,1);assert.equal(version,6);queue.stop();
});
