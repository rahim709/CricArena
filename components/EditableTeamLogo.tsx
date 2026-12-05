'use client';

import type {Team} from '../lib/types';
import { useRef } from 'react';
import TeamLogo from './TeamLogo';

export default function EditableTeamLogo({team,size=80,disabled=false,onUpload,className=''}:{team:Team;size?:number;disabled?:boolean;onUpload:(team:Team,file:File)=>void|Promise<void>;className?:string}) {
  const input=useRef<HTMLInputElement>(null);
  return <span className="editable-team-logo" onClick={event=>event.stopPropagation()} onKeyDown={event=>event.stopPropagation()}>
    <button type="button" disabled={disabled} className="team-logo-edit-button" title="Change team logo" aria-label={`Change ${team.name} logo`} onClick={()=>input.current?.click()}>
      <TeamLogo team={team} size={size} className={className}/>
      <span className="team-logo-edit-badge"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m16 3 5 5-12 12-6 1 1-6Z"/><path d="m14 5 5 5"/></svg><span>Edit</span></span>
    </button>
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={disabled} aria-label={`Upload ${team.name} logo`} onChange={event=>{const file=event.target.files?.[0];event.target.value='';if(file)onUpload(team,file);}}/>
  </span>;
}
