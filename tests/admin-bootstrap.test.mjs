import test from 'node:test';
import assert from 'node:assert/strict';
import {loadAdminBootstrap} from '../lib/admin-bootstrap.ts';
test('admin session and saved auction load concurrently',async()=>{
 let resolveSession,auctionStarted=false;
 const session=new Promise(resolve=>{resolveSession=resolve;});
 const snapshot={version:4};
 const result=loadAdminBootstrap(()=>session,async()=>{auctionStarted=true;return snapshot;});
 assert.equal(auctionStarted,true);resolveSession({admin:{id:'admin'}});
 assert.equal((await result).snapshot,snapshot);
});
test('anonymous session does not expose an auction response',async()=>{
 const result=await loadAdminBootstrap(async()=>({admin:null}),async()=>{throw Object.assign(Error('Login required'),{status:401});});
 assert.equal(result.snapshot,null);assert.equal(result.error,null);
});
test('authenticated startup reports database errors without losing the session',async()=>{
 const error=Error('Database unavailable');
 const result=await loadAdminBootstrap(async()=>({admin:{id:'admin'}}),async()=>{throw error;});
 assert.equal(result.error,error);assert.equal(result.session.admin.id,'admin');
});
