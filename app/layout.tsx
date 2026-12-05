import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { headers } from 'next/headers';

export async function generateMetadata():Promise<Metadata> {
  const requestHeaders=await headers();
  const host=requestHeaders.get('x-forwarded-host')?.split(',')[0].trim() || requestHeaders.get('host') || 'localhost:3000';
  const protocol=requestHeaders.get('x-forwarded-proto')?.split(',')[0].trim()==='https'?'https':'http';
  let metadataBase;
  try {metadataBase=new URL(process.env.SITE_URL || `${protocol}://${host}`);}catch{metadataBase=new URL('http://localhost:3000');}
  return {
    metadataBase,
    title:'Semapur Premier League (SPL) - Live Auction Panel',
    description:'SPL Season 2 live player auction, team squads and purse tracker.',
    openGraph:{title:'Semapur Premier League | SPL Season 2',description:'Every bid. Every big signing. Follow the SPL auction and team squads.',siteName:'Semapur Premier League',type:'website'},
    twitter:{card:'summary_large_image',title:'SPL Season 2 — Semapur Premier League',description:'Every bid. Every big signing.'},
  };
}
export default function RootLayout({ children }:{children:ReactNode}) { return <html lang="en"><body>{children}</body></html>; }
