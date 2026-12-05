import test from 'node:test';
import assert from 'node:assert/strict';
import {savePublicationChange} from '../lib/publication-save.ts';
const baseline={status:'UPCOMING',startsAt:null,announcement:''},target={...baseline,status:'LIVE'};
const conflict=()=>Object.assign(Error('Version conflict'),{status:409});
test('returning a live auction to Upcoming clears an expired start and persists that intent through conflicts',async()=>{
 const live={status:'LIVE',startsAt:'2000-01-01T00:00:00.000Z',announcement:'Welcome'};
 let sends=0;
 const result=await savePublicationChange(live,{...live,status:'UPCOMING'},{version:()=>4,load:async()=>({version:5,state:{publication:live}}),send:async(version,action)=>{
  assert.equal(action.publication.status,'UPCOMING');assert.equal(action.publication.startsAt,null);
  if(++sends===1)throw conflict();
  return {version:version+1,state:{publication:action.publication}};
 }});
 assert.equal(sends,2);assert.equal(result.state.publication.status,'UPCOMING');assert.equal(result.state.publication.announcement,'Welcome');
});
test('returning to Upcoming preserves a future scheduled start',async()=>{
 const live={status:'LIVE',startsAt:'2999-01-01T00:00:00.000Z',announcement:''};
 const result=await savePublicationChange(live,{...live,status:'UPCOMING'},{version:()=>4,load:async()=>{throw Error('Unexpected read');},send:async(version,action)=>({version:5,state:{publication:action.publication}})});
 assert.equal(result.state.publication.startsAt,live.startsAt);
});
test('manual live uses the current version without a preliminary load',async()=>{
 let loads=0;const result={version:8,state:{publication:target}};
 assert.equal(await savePublicationChange(baseline,target,{version:()=>7,load:async()=>{loads++;},send:async(version,action)=>{assert.equal(version,7);assert.equal(action.publication.status,'LIVE');return result;}}),result);
 assert.equal(loads,0);
});
test('unrelated auction updates are rebased and go live saves without losing other settings',async()=>{
 const calls=[],latest={version:9,state:{publication:{...baseline,announcement:'Welcome'}}};
 const result=await savePublicationChange(baseline,target,{version:()=>7,load:async()=>latest,send:async(version,action)=>{calls.push({version,action});if(calls.length===1)throw conflict();return {version:10,state:{publication:action.publication}};}});
 assert.equal(calls.length,2);assert.equal(calls[1].version,9);assert.equal(result.state.publication.status,'LIVE');assert.equal(result.state.publication.announcement,'Welcome');
});
test('already live after a scheduled transition succeeds without a second write',async()=>{
 let sends=0;const latest={version:9,state:{publication:target}};
 assert.equal(await savePublicationChange(baseline,target,{version:()=>7,load:async()=>latest,send:async()=>{sends++;throw conflict();}}),latest);assert.equal(sends,1);
});
test('a conflicting admin status change is not overwritten',async()=>{
 let sends=0;
 await assert.rejects(savePublicationChange(baseline,target,{version:()=>7,load:async()=>({version:9,state:{publication:{...baseline,status:'COMPLETE'}}}),send:async()=>{sends++;throw conflict();}}),/another admin/);assert.equal(sends,1);
});
test('network failures are not retried as they may already have committed',async()=>{
 let sends=0,loads=0;
 await assert.rejects(savePublicationChange(baseline,target,{version:()=>7,load:async()=>{loads++;},send:async()=>{sends++;throw Error('Disconnected');}}),/Disconnected/);assert.equal(sends,1);assert.equal(loads,0);
});

test('edits preserve fields received while the settings form was open before the first write',async()=>{
 const result=await savePublicationChange(baseline,target,{version:()=>9,current:()=>({...baseline,announcement:'Latest message'}),load:async()=>{throw Error('Unnecessary read');},send:async(version,action)=>({version:version+1,state:{publication:action.publication}})});
 assert.equal(result.state.publication.status,'LIVE');assert.equal(result.state.publication.announcement,'Latest message');
});
