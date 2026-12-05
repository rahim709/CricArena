'use client';
import type { Player } from '../lib/types';
import Image from 'next/image';
import { useState } from 'react';
const fallback = '/assets/players/default-player.svg';
function PhotoSources({ sources, name, size, className, eager }:{sources:string[];name?:string;size:number;className?:string;eager?:boolean}) {
  const [index, setIndex] = useState(0);
  // Uploaded images are served by our API; avoid an extra production optimizer fetch.
  return <Image unoptimized={sources[index].startsWith('/api/auction/photos/')} loading={eager?'eager':'lazy'} fetchPriority={eager?'high':undefined} className={`player-photo ${className || ''}`} src={sources[index]} width={size} height={size} alt={name ? `${name} — player portrait` : 'Cricket player'} onError={() => { if (index < sources.length - 1) setIndex(index + 1); }} />;
}
export default function PlayerPhoto({ player, size = 160, className = '', onEdit, eager = false }:{player?:Pick<Player,'id'|'name'|'photo'>|null;size?:number;className?:string;onEdit?:()=>void;eager?:boolean}) {
  const photo = player?.photo;
  const remote = photo?.source === 'provided' && photo?.storagePath && player?.id ? `/api/auction/photos/${encodeURIComponent(player.id)}?v=${photo.revision || '1'}` : null;
  const sources = [...new Set([remote, photo?.localPath, fallback].filter((source):source is string=>typeof source==='string' && source.length>0))];
  const portrait = <PhotoSources key={sources.join('|')} sources={sources} name={player?.name} size={size} className={className} eager={eager} />;
  return onEdit ? <button type="button" className="editable-player-photo" onClick={onEdit} aria-label={`Change ${player?.name || 'player'} photo`}>{portrait}<span className="photo-edit-badge"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m8 5 2-2h4l2 2h4v15H4V5h4Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/><circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.8"/></svg>Change photo</span></button> : portrait;
}
