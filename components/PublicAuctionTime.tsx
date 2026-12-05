'use client';
import {useEffect,useState} from 'react';

function useNow() {
  const [now,setNow]=useState<number|null>(null);
  useEffect(()=>{setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),1000);return ()=>clearInterval(timer);},[]);
  return now;
}
export function AuctionCountdown({startsAt}:{startsAt:string}) {
  const now=useNow();
  if(now===null)return null;
  const difference=Math.max(0,new Date(startsAt).getTime()-now);
  const seconds=Math.floor(difference/1000);
  const text=difference?`${Math.floor(seconds/86400)}d ${Math.floor(seconds/3600)%24}h ${Math.floor(seconds/60)%60}m ${seconds%60}s`:'Scheduled time reached. Connecting to the live auction…';
  return <div className="public-countdown"><span>COUNTDOWN TO THE SCHEDULED START</span><strong>{text}</strong></div>;
}
export function LastSynced({error,lastUpdate}:{error:boolean;lastUpdate:number|null}) {
  const now=useNow();
  return <span>{error?'Feed reconnecting':lastUpdate && now?`Last synced ${Math.max(0,Math.floor((now-lastUpdate)/1000))}s ago`:'Official auction tracker'}</span>;
}
