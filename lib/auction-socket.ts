import {loadPublicAuction} from './api.ts';
import type {PublicSnapshot} from './types.ts';

interface Options {
  readSnapshot?:(signal:AbortSignal)=>Promise<PublicSnapshot>;
  getConfig?:()=>Promise<{url:string}>;
  createSocket?:(url:string)=>Pick<WebSocket,'addEventListener'|'close'>;
  schedule?:(callback:()=>void,delay:number)=>ReturnType<typeof setTimeout>;
  cancel?:(timer:ReturnType<typeof setTimeout>)=>void;
}
function isSnapshot(value:unknown):value is PublicSnapshot {
  if(!value || typeof value!=='object')return false;
  const item=value as Record<string,unknown>,publication=item.publication as Record<string,unknown>|undefined;
  return Number.isSafeInteger(item.version) && typeof item.currentBid==='number'
    && !!publication && ['UPCOMING','LIVE','COMPLETE'].includes(String(publication.status))
    && typeof item.totalPlayers==='number' && typeof item.soldCount==='number' && typeof item.availableCount==='number'
    && Array.isArray(item.teams) && item.teams.every(team=>team && typeof team.id==='string' && typeof team.name==='string' && Array.isArray(team.players) && !!team.categoryCounts);
}
export function connectAuctionSocket(
  snapshot:(data:PublicSnapshot)=>void,
  connection:(connected:boolean)=>void,
  options:Options={},
) {
  const schedule=options.schedule || setTimeout,cancel=options.cancel || clearTimeout;
  let stopped=false,source:Pick<WebSocket,'addEventListener'|'close'>|null=null,timer:ReturnType<typeof setTimeout>|null=null;
  let url:string|null=null,failures=0,retryAfter=0,fallbackDelay=2000;
  const controller=new AbortController();
  let deadline:ReturnType<typeof setTimeout>|null=null,fallback:ReturnType<typeof setTimeout>|null=null;
  let fallbackRunning=false,connected=false,generation=0;
  let latestVersion=-1;
  let connectionAttempt=0;
  function deliver(data:PublicSnapshot) {
    if(data.version<latestVersion)return;
    latestVersion=data.version;snapshot(data);
  }
  function clearDeadline(){if(deadline!==null)cancel(deadline);deadline=null;}
  async function catchUp(){
    if(stopped || connected || fallbackRunning)return;
    fallbackRunning=true;const started=generation;
    try {
      const data=await (options.readSnapshot || loadPublicAuction)(controller.signal);
      if(!stopped && !connected && started===generation && isSnapshot(data))deliver(data);
    } catch {/* Keep the last result while the transport retries. */}
    finally {
      fallbackRunning=false;
      if(!stopped && !connected)fallback=schedule(()=>{fallback=null;void catchUp();},fallbackDelay);
    }
  }
  async function connect() {
    if(stopped)return;
    const attempt=++connectionAttempt;
    try {
      if(!url) {
        const config=options.getConfig?await options.getConfig():await fetch('/api/auction/socket-config',{cache:'no-store',signal:controller.signal}).then(async response=>{
          if(!response.ok){fallbackDelay=10000;retryAfter=Math.min(60000,Math.max(1000,Number(response.headers.get('Retry-After') || 5)*1000 || 5000));throw Error('WebSocket configuration unavailable.');}
          return response.json() as Promise<{url:string}>;
        });
        if(stopped || attempt!==connectionAttempt)return;
        const parsed=new URL(config.url);
        if(!['ws:','wss:'].includes(parsed.protocol)||parsed.username||parsed.password)throw Error('Invalid WebSocket URL.');
        url=parsed.toString();fallbackDelay=2000;
      }
      if(stopped || attempt!==connectionAttempt)return;
      const socket=options.createSocket?options.createSocket(url):new WebSocket(url,'cricarena.v1');
      source=socket;
      deadline=schedule(()=>retry(),8000);
      function retry() {
        if(stopped || source!==socket)return;
        clearDeadline();source=null;try{socket.close();}catch{/* A failed handshake is already closed. */}
        reconnect();
      }
      socket.addEventListener('message',event=>{
        if(stopped || source!==socket || typeof event.data!=='string' || event.data.length>2_000_000)return;
        try {
          const message:unknown=JSON.parse(event.data);
          if(!message || typeof message!=='object' || !('type' in message) || message.type!=='snapshot' || !('data' in message) || !isSnapshot(message.data))return;
          clearDeadline();generation++;connected=true;
          if(fallback!==null)cancel(fallback);fallback=null;
          failures=0;connection(true);deliver(message.data);
        } catch {/* Ignore invalid frames without interrupting the auction UI. */}
      });
      socket.addEventListener('close',retry);socket.addEventListener('error',retry);
    } catch {if(!stopped && attempt===connectionAttempt)reconnect();}
  }
  function reconnect() {
    if(stopped || timer!==null)return;
    connected=false;connection(false);failures++;
    if(fallback===null && !fallbackRunning)void catchUp();
    // Recheck capabilities after every failed handshake; an old service may occupy this port.
    url=null;
    timer=schedule(()=>{timer=null;void connect();},Math.max(retryAfter,Math.min(1000*2**Math.min(failures-1,5),15000)));
    retryAfter=0;
  }
  function resume() {
    if(stopped || (typeof document!=='undefined' && document.visibilityState==='hidden'))return;
    generation++;connected=false;connection(false);clearDeadline();
    if(timer!==null)cancel(timer);timer=null;
    const old=source;source=null;try{old?.close();}catch{/* Replace stale suspended sockets. */}
    url=null;failures=0;retryAfter=0;
    if(fallback!==null)cancel(fallback);fallback=null;
    void catchUp();void connect();
  }
  if(typeof window!=='undefined')window.addEventListener('online',resume);
  if(typeof document!=='undefined')document.addEventListener('visibilitychange',resume);
  void connect();
  return ()=>{stopped=true;if(typeof window!=='undefined')window.removeEventListener('online',resume);if(typeof document!=='undefined')document.removeEventListener('visibilitychange',resume);controller.abort();clearDeadline();if(fallback!==null)cancel(fallback);fallback=null;if(timer!==null)cancel(timer);timer=null;const old=source;source=null;try{old?.close();}catch{/* Nothing remains to close. */}};
}
