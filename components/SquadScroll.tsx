'use client';

// @refresh reset
// Remount after development edits so old effect dependency lists are discarded.

import type {HTMLAttributes} from 'react';
import { useEffect, useRef } from 'react';

export default function SquadScroll({as:Tag='div',children,className='',visibleRows=2,...props}:HTMLAttributes<HTMLElement>&{as?:'div'|'ul';visibleRows?:number}) {
  const container=useRef<HTMLElement|null>(null);
  useEffect(()=>{
    const element=container.current;
    if(!element)return;
    const rows=Array.from(element.querySelectorAll(Tag==='ul'?':scope > li':'tbody > tr')).slice(0,visibleRows);
    const measure=()=>{
      if(!rows.length)return;
      const first=element.getBoundingClientRect();
      const last=rows.at(-1)!.getBoundingClientRect();
      element.style.maxHeight=Math.ceil(last.bottom-first.top+element.scrollTop+2)+'px';
    };
    measure();
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(measure);
    rows.forEach(row=>observer?.observe(row));
    window.addEventListener('resize',measure);
    return ()=>{observer?.disconnect();window.removeEventListener('resize',measure);};
  },[children,Tag,visibleRows]);
  return <Tag {...props} ref={(element:HTMLDivElement|HTMLUListElement|null)=>{container.current=element;}} className={`squad-scroll ${className}`} tabIndex={0}>{children}</Tag>;
}
