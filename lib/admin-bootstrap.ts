import type {AdminSession,AuctionSnapshot} from './types.ts';
// Both routes enforce their own authorization. Parallel reads avoid a second network round trip.
export async function loadAdminBootstrap(session:()=>Promise<AdminSession>,auction:()=>Promise<AuctionSnapshot>,onSession?:(identity:AdminSession)=>void) {
  const auctionResult=auction().then(value=>({value,error:null}),error=>({value:null,error}));
  const identity=await session();
  onSession?.(identity);
  if(!identity.admin)return {session:identity,snapshot:null,error:null};
  const result=await auctionResult;
  return {session:identity,snapshot:result.value,error:result.error};
}
