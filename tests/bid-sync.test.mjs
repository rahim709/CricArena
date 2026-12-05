import test from 'node:test';
import assert from 'node:assert/strict';
import {BidSyncScheduler} from '../lib/bid-sync.ts';

const drain=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
function clock() {
 let time=0,id=0;const tasks=new Map();
 return {
  schedule:(callback,delay)=>{tasks.set(++id,{callback,at:time+delay});return id;},
  cancel:key=>tasks.delete(key),
  advance:async delay=>{
   const end=time+delay;
   while(true) {
    const [key,task]=[...tasks].filter(([,task])=>task.at<=end).sort((a,b)=>a[1].at-b[1].at)[0]||[];
    if(!task)break;tasks.delete(key);time=task.at;task.callback();await drain();
   }
   time=end;await drain();
  },
  size:()=>tasks.size,
 };
}
test('bid saves use a 100ms debounce, combine rapid clicks and remain idle afterward',async()=>{
 const c=clock();let writes=0,scheduler;
 scheduler=new BidSyncScheduler({...c,canSync:()=>true,sync:async()=>{writes++;scheduler.changed(null);},onError:()=>{}});
 scheduler.setEnabled(true);scheduler.changed('a');await c.advance(50);assert.equal(writes,0);
 scheduler.changed('b');await c.advance(50);assert.equal(writes,0);
 await c.advance(50);assert.equal(writes,1);await c.advance(10000);assert.equal(writes,1);assert.equal(c.size(),0);
 scheduler.dispose();
});
test('returning to an unchanged draft cancels a pending save',async()=>{
 const c=clock();let writes=0;const scheduler=new BidSyncScheduler({...c,canSync:()=>true,sync:async()=>writes++,onError:()=>{}});
 scheduler.setEnabled(true);scheduler.changed('a');await c.advance(50);scheduler.changed(null);await c.advance(10000);
 assert.equal(writes,0);scheduler.dispose();
});
test('disabling controls pauses saves and resumes a changed draft without a ten-second wait',async()=>{
 const c=clock();let writes=0,scheduler;
 scheduler=new BidSyncScheduler({...c,canSync:()=>true,sync:async()=>{writes++;scheduler.changed(null);},onError:()=>{}});
 scheduler.setEnabled(true);scheduler.changed('a');scheduler.setEnabled(false);await c.advance(5000);assert.equal(writes,0);
 scheduler.setEnabled(true);await c.advance(100);assert.equal(writes,1);scheduler.dispose();
});
test('edits arriving during an in-flight save receive their own prompt save',async()=>{
 const c=clock();let resolve,writes=0,scheduler;
 scheduler=new BidSyncScheduler({...c,canSync:()=>true,sync:()=>{writes++;return writes===1?new Promise(done=>{resolve=done;}):Promise.resolve().then(()=>scheduler.changed(null));},onError:()=>{}});
 scheduler.setEnabled(true);scheduler.changed('a');await c.advance(100);assert.equal(writes,1);
 scheduler.changed('b');await c.advance(100);assert.equal(writes,1);resolve();await drain();
 await c.advance(100);assert.equal(writes,2);scheduler.dispose();
});
test('failed pending writes retry with backoff and stop once the draft is saved',async()=>{
 const c=clock();let writes=0,errors=0,scheduler;
 scheduler=new BidSyncScheduler({...c,canSync:()=>true,sync:async()=>{writes++;if(writes===1)throw Error('Offline');scheduler.changed(null);},onError:()=>{errors++;}});
 scheduler.setEnabled(true);scheduler.changed('a');await c.advance(100);assert.equal(writes,1);assert.equal(errors,1);
 await c.advance(999);assert.equal(writes,1);await c.advance(1);assert.equal(writes,2);
 await c.advance(10000);assert.equal(writes,2);scheduler.dispose();
});
test('disposing a page cancels scheduled network writes',async()=>{
 const c=clock();let writes=0;const scheduler=new BidSyncScheduler({...c,canSync:()=>true,sync:async()=>writes++,onError:()=>{}});
 scheduler.setEnabled(true);scheduler.changed('a');scheduler.dispose();await c.advance(10000);assert.equal(writes,0);
});
