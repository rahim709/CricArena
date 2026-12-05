import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {installShutdown} from '../scripts/backend-shutdown.js';
test('repeated interrupts drain sockets before HTTP shutdown with one close listener',async()=>{
 const signals=new EventEmitter(),server=new EventEmitter();let closes=0,cleanup=0,exited;
 server.close=callback=>{closes++;server.once('close',callback);};
 const done=new Promise(resolve=>{installShutdown(server,{close:async()=>{cleanup++;assert.equal(server.listenerCount('close'),1);server.emit('close');}},{signals,exit:code=>{exited=code;resolve();}});});
 for(let i=0;i<20;i++)signals.emit('SIGINT');
 await done;assert.equal(closes,1);assert.equal(cleanup,1);assert.equal(exited,0);assert.equal(server.listenerCount('close'),0);
});
