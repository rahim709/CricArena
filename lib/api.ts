import type {Admin, AdminSession, AuctionAction, AuctionSnapshot, PlayerFields, PublicSnapshot} from './types.ts';
import {prepareImageUpload} from './image-upload.ts';

async function read<T>(response:Response):Promise<T> {
  let body:unknown;
  try {body=await response.json();}
  catch {throw Object.assign(new Error(response.ok?'The server returned an unreadable response. Please refresh.':'The auction server is temporarily unavailable. Please try again shortly.'),{status:response.ok?502:response.status});}
  if(!response.ok) {
    const message=body && typeof body==='object' && 'error' in body && typeof body.error==='string'?body.error:'Auction request failed.';
    throw Object.assign(new Error(message),{status:response.status});
  }
  return body as T;
}
export async function loadAuction(signal?:AbortSignal) { return read<AuctionSnapshot>(await fetch('/api/auction',{cache:'no-store',signal})); }
export async function sendAction(version:number,action:AuctionAction) {
  return read<AuctionSnapshot>(await fetch('/api/auction/actions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({version,action})}));
}
export async function downloadAuction(kind:'backup'|'report') {
  const response=await fetch(`/api/auction/${kind}`,{cache:'no-store'});
  if(!response.ok)await read<never>(response);
  const url=URL.createObjectURL(await response.blob());
  const link=document.createElement('a');link.href=url;
  link.download=`SPL_Season2_${kind}_${new Date().toISOString().slice(0,10)}.${kind==='report'?'csv':'json'}`;
  link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export async function getAdminSession(signal?:AbortSignal) {
  return read<AdminSession>(await fetch('/api/auth/session',{cache:'no-store',credentials:'same-origin',signal}));
}
export async function loginAdmin(username:string,password:string) {
  return read<{admin:Admin}>(await fetch('/api/auth/login',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password})}));
}
export async function logoutAdmin() {return read<{ok:boolean}>(await fetch('/api/auth/logout',{method:'POST',credentials:'same-origin'}));}
export async function loadPublicAuction(signal?:AbortSignal) {return read<PublicSnapshot>(await fetch('/api/auction/public',{cache:'no-store',signal}));}
export async function editPlayerWithPhoto(version:number,id:string,player:PlayerFields,image:File) {
  image=await prepareImageUpload(image);
  const form=new FormData();for(const [key,value] of Object.entries({version,id,...player}))form.set(key,String(value));form.set('image',image);
  return read<AuctionSnapshot>(await fetch('/api/auction/player-edit',{method:'POST',body:form,credentials:'same-origin'}));
}
export async function uploadTeamLogo(version:number,id:string,image:File) {
  image=await prepareImageUpload(image,640);
  const form=new FormData();form.set('version',String(version));form.set('id',id);form.set('image',image);
  return read<AuctionSnapshot>(await fetch('/api/auction/team-logo',{method:'POST',body:form,credentials:'same-origin'}));
}
