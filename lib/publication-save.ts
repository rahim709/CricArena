import type {AuctionSnapshot,Publication,AuctionAction} from './types.ts';
import {toError} from './types.ts';

type Dependencies={
  version:()=>number;
  current?:()=>Publication;
  send:(version:number,action:AuctionAction)=>Promise<AuctionSnapshot>;
  load:()=>Promise<AuctionSnapshot>;
};
const fields=['status','startsAt','announcement'] as const;
// Retry only explicit version conflicts. Never repeat an ambiguous failed write.
export async function savePublicationChange(baseline:Publication,target:Publication,dependencies:Dependencies) {
  if(baseline.status!=='UPCOMING' && target.status==='UPCOMING' && target.startsAt && Date.parse(target.startsAt)<=Date.now())
    target={...target,startsAt:null};
  const changed=fields.filter(field=>baseline[field]!==target[field]);
  function merge(current:Publication) {
    if(changed.some(field=>current[field]!==baseline[field] && current[field]!==target[field])) {
      throw Object.assign(Error('The auction status or schedule was changed by another admin. Review the latest settings before saving.'),{status:409});
    }
    const publication={...current};
    for(const field of changed)Object.assign(publication,{[field]:target[field]});
    return publication;
  }
  let version=dependencies.version(),publication=merge(dependencies.current?.() || baseline);
  for(let attempt=0;;attempt++) {
    try{return await dependencies.send(version,{type:'setPublication',publication});}
    catch(cause) {
      if(toError(cause).status!==409 || attempt>=2)throw cause;
      const latest=await dependencies.load(),current=latest.state.publication;
      if(changed.every(field=>current[field]===target[field]))return latest;
      // Preserve fields the administrator did not edit, including a scheduled live transition.
      publication=merge(current);
      version=latest.version;
    }
  }
}
