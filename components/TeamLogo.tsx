'use client';
import type { Team } from '../lib/types';
import Image from 'next/image';
import { useState } from 'react';
export default function TeamLogo({ team, size = 64, className = '' }:{team?:Team|null;size?:number;className?:string}) {
  const [failed, setFailed] = useState<string|null>(null);
  const source = team?.id === 't1' && team?.logoUrl === '/assets/teams/t1-prakash-enterprises.png' ? '/assets/teams/t1-prakash-enterprises-original.svg' : team?.logoUrl;
  if (!source || failed === source) return <span className={`team-logo team-logo-fallback ${className}`} role="img" aria-label={`${team?.name || 'Team'} logo`} style={{width:size,height:size}}>{(team?.name || 'Team').split(' ').filter(Boolean).slice(0,2).map(word => word[0]).join('').toUpperCase()}</span>;
  return <Image unoptimized={source.startsWith('/api/auction/team-logos/')} className={`team-logo ${className}`} src={source} width={size} height={size} alt={`${team?.name} logo`} onError={() => setFailed(source)} />;
}
