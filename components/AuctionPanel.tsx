'use client';

import type {ChangeEvent,FormEvent,SelectHTMLAttributes} from 'react';
import {toError} from '../lib/types';
import type {Admin,LoginProfile,AuctionState,AuctionSnapshot,TeamStats,Team,Player,PlayerDraft,NewPlayerDraft,RulesDraft,AuctionAction,AuctionConfig,Category,Publication} from '../lib/types';
type Tab='stage'|'squads'|'master'|'backup';
type Notification={message:string;tone:'info'|'success'|'error';id:number};
type Modal={title:string;message:string;type?:'delete'|'reset';action:(confirmation:string)=>void|Promise<unknown>};
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import SplLogo from './SplLogo';
import PlayerPhoto from './PlayerPhoto';
import TeamLogo from './TeamLogo';
import {connectAuctionSocket} from '../lib/auction-socket';
import SquadScroll from './SquadScroll';
import {AdminRefresh} from '../lib/admin-refresh';
import {loadAdminBootstrap} from '../lib/admin-bootstrap';
import {savePublicationChange} from '../lib/publication-save';
import {BidSyncScheduler} from '../lib/bid-sync';
import {BidDraftManager,bidBlockReason} from '../lib/bid-draft';
import EditableTeamLogo from './EditableTeamLogo';
import { prioritizeJaneradhar } from '../lib/teams';
import { CATEGORIES, capKey } from '../lib/auction';
import { loadAuction, sendAction, downloadAuction, getAdminSession, loginAdmin, logoutAdmin, editPlayerWithPhoto, uploadTeamLogo } from '../lib/api';

const fmt = (n:number|string) => Number(n).toLocaleString('en-IN');
function Categories({ value, onChange, all = false, ...props }:Omit<SelectHTMLAttributes<HTMLSelectElement>,'onChange'|'value'>&{value:Category|'ALL';onChange:(event:ChangeEvent<HTMLSelectElement>)=>void;all?:boolean}) {
  return <select aria-label="Player category" value={value} onChange={onChange} {...props}>{all && <option value="ALL">All Categories</option>}{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select>;
}
function PlayerFields({ player, setPlayer }:{player:PlayerDraft;setPlayer:(player:PlayerDraft)=>void}) {
  return <><label>Player Name<input required value={player.name} onChange={e => setPlayer({ ...player, name: e.target.value })} /></label><label>Category<input value={player.category} readOnly aria-readonly="true" className="read-only-field"/></label><label>Base Price<input required type="number" min="1" step="1" value={player.basePrice} onChange={e => setPlayer({ ...player, basePrice: e.target.value })} /></label></>;
}
export default function AuctionPanel() {
  const [admin, setAdmin] = useState<Admin|null>(null);
  const bootstrapController = useRef<AbortController|null>(null);
  const bootstrapLoading = useRef(true);
  const [loginProfile,setLoginProfile] = useState<LoginProfile|null>(null);
  const [loginName, setLoginName] = useState(''), [loginPassword, setLoginPassword] = useState(''), [loginError, setLoginError] = useState('');
  const adminRef = useRef<Admin|null>(null);
  const [publicationDraft, setPublicationDraft] = useState<Publication|null>(null);
  const publicationBaseline = useRef<Publication|null>(null);
  const latestPublication = useRef<Publication|null>(null);
  const [state, setState] = useState<AuctionState|null>(null), [historyCount, setHistoryCount] = useState(0), [redoCount,setRedoCount] = useState(0);
  const [serverStats, setServerStats] = useState<Record<string,TeamStats>>({}), [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(''), [legacyAvailable, setLegacyAvailable] = useState(false);
  const version = useRef(0), pending = useRef(false), settingsVersion = useRef(0), editVersion = useRef(0);
  const [bidServiceReady,setBidServiceReady]=useState(false);
  const [ready, setReady] = useState(false), [saveStatus, setSaveStatus] = useState('Connecting…');
  const [tab, setActiveTab] = useState<Tab>('stage'), [category, setCategory] = useState<Category|'ALL'>('ALL');
  function setTab(next:Tab) {
    if(!['stage','squads','master','backup'].includes(next))return;
    setActiveTab(next);
    const url=new URL(window.location.href);url.hash=next;
    if(window.location.hash!==url.hash)window.history.pushState(null,'',url);
  }
  useEffect(()=>{
    const restoreTab=()=>{
      const next=window.location.hash.slice(1);
      setActiveTab(next==='stage'||next==='squads'||next==='master'||next==='backup'?next:'stage');
    };
    restoreTab();
    window.addEventListener('popstate',restoreTab);
    window.addEventListener('hashchange',restoreTab);
    return ()=>{window.removeEventListener('popstate',restoreTab);window.removeEventListener('hashchange',restoreTab);};
  },[]);
  const [search, setSearch] = useState(''), [masterCategory, setMasterCategory] = useState<Category|'ALL'>('ALL'), [status, setStatus] = useState('ALL');
  const [modal, setModal] = useState<Modal|null>(null), [editing, setEditing] = useState<PlayerDraft|null>(null), [notification, setNotification] = useState<Notification|null>(null);
  const notice=notification?.message || '';
  const notificationId=useRef(0);
  function setNotice(message:string, tone:Notification['tone']='info') {setNotification(message ? {message,tone,id:++notificationId.current} : null);}
  useEffect(()=>{
    if(!notification)return;
    const timer=setTimeout(()=>setNotification(null),5000);
    return ()=>clearTimeout(timer);
  },[notification]);
  const [photoOnly,setPhotoOnly] = useState(false);
  const [editPhoto,setEditPhoto] = useState<File|null>(null), [editPhotoPreview,setEditPhotoPreview] = useState('');
  const [deleteText,setDeleteText] = useState('');
  const editPhotoInput = useRef<HTMLInputElement>(null);
  const [newPlayer, setNewPlayer] = useState<NewPlayerDraft>({ name: '', category: 'Batsman', basePrice: '' });
  const [settings, setSettings] = useState<RulesDraft|null>(null), [customBid, setCustomBid] = useState('');
  const csvInput = useRef<HTMLInputElement>(null), jsonInput = useRef<HTMLInputElement>(null), dialogRef = useRef<HTMLDivElement>(null);
  const adminRefresh=useRef<AdminRefresh|null>(null);
  const bidSyncScheduler=useRef<BidSyncScheduler|null>(null);
  const bidManagerRef=useRef<BidDraftManager|null>(null);
  if(!bidManagerRef.current)bidManagerRef.current=new BidDraftManager({
    adminId:()=>adminRef.current?.id || null,
    storage:()=>typeof window!=='undefined'?window.localStorage:null,
    send:sendAction,
    onView:(snapshot,dirty)=>{
      version.current=snapshot.version;latestPublication.current=snapshot.state.publication;setState(snapshot.state);setServerStats(snapshot.stats);setBidServiceReady(!!snapshot.capabilities?.bidSync && !!snapshot.capabilities?.atomicFinalization);
      setHistoryCount(snapshot.historyCount);setRedoCount(snapshot.redoCount || 0);
      setSaveStatus(dirty?'● Saving bid…':'● Saved to server');
      bidSyncScheduler.current?.changed(dirty?bidManagerRef.current?.pendingKey || null:null);
    },
    onConflict:message=>setNotice(message,'error'),
    onStorageError:()=>setNotice('Browser storage is unavailable. Keep this page open until the bid syncs.','error'),
  });
  const bidManager=bidManagerRef.current;
  useEffect(()=>{
    const scheduler=new BidSyncScheduler({
      sync:async()=>{try{const result=await bidManager.synchronize();if(result)setLoadError('');}finally{void adminRefresh.current?.resume();}},
      canSync:()=>!pending.current && !!adminRef.current && bidManager.supportsBids,
      onError:async cause=>{
        const error=toError(cause);setSaveStatus('● Bid pending · reconnecting…');
        if(error.status===401)expireSession();
        else {if(error.status!==409)setNotice('Bid save failed. Your pending bid is kept on this device.','error');await refresh();}
      },
    });
    bidSyncScheduler.current=scheduler;
    scheduler.changed(bidManager.pendingKey);
    scheduler.setEnabled(!!adminRef.current && !pending.current && bidManager.supportsBids);
    return ()=>{scheduler.dispose();bidSyncScheduler.current=null;};
  },[]);
  useEffect(()=>{bidSyncScheduler.current?.setEnabled(!!admin?.id && !busy && bidServiceReady);},[admin?.id,busy,bidServiceReady]);
  useEffect(() => {
    if (!editPhoto) { setEditPhotoPreview(''); return; }
    const url=URL.createObjectURL(editPhoto);setEditPhotoPreview(url);
    return ()=>URL.revokeObjectURL(url);
  }, [editPhoto]);
  useEffect(()=>{if(!editing)setEditPhoto(null);},[editing?.id]);
  function accept(snapshot:AuctionSnapshot) {
    bidManager.accept(snapshot);
    setReady(true);setLoadError('');
  }
  function expireSession() {
    bidManager.clear();adminRef.current=null;setAdmin(null);setState(null);setReady(false);
    setSettings(null);setEditing(null);setModal(null);setPublicationDraft(null);
    setNotice('');setLoginError('Your session expired. Sign in again.');
  }
  async function refresh() {
    try { await bidManager.waitForSync().catch(()=>null);accept(await loadAuction()); }
    catch (cause) { const error=toError(cause); if(error.status===401){expireSession();return false;} setLoadError(error.message); setSaveStatus('● Server unavailable'); return false; }
    return true;
  }
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    bootstrapController.current=controller;
    bootstrapLoading.current=true;
    try { setLegacyAvailable(!!localStorage.getItem('spl_season2_auction_v1')); } catch {}
    async function initialize() {
      try {
        const result=await loadAdminBootstrap(()=>getAdminSession(controller.signal),()=>loadAuction(controller.signal),identity=>{
          if(cancelled || controller.signal.aborted)return;
          adminRef.current=identity.admin;setAdmin(identity.admin);setLoginProfile(identity.loginProfile || null);
        });
        if(cancelled || controller.signal.aborted)return;
        if(result.snapshot)accept(result.snapshot);
        else if(result.error){const error=toError(result.error);if(error.status===401)expireSession();else{setLoadError(error.message);setSaveStatus('● Server unavailable');}}
      } catch(cause) { const error=toError(cause);if(!cancelled && !controller.signal.aborted)setLoginError(error.message);}
      finally {if(!cancelled && bootstrapController.current===controller){bootstrapLoading.current=false;void adminRefresh.current?.resume();}}
    }
    void initialize();
    return () => { cancelled = true;controller.abort(); };
  }, []);
  useEffect(()=>{
    if(!admin?.id)return;
    const controller=new AbortController();
    const refreshQueue=new AdminRefresh({
      version:()=>version.current,
      blocked:()=>bootstrapLoading.current || pending.current || bidManager.isSyncing,
      load:()=>loadAuction(controller.signal),
      accept,
      error:cause=>{const error=toError(cause);if(error.status===401)expireSession();else{setLoadError(error.message);setSaveStatus('● Reconnecting…');}},
    });
    adminRefresh.current=refreshQueue;
    const disconnect=connectAuctionSocket(snapshot=>refreshQueue.receive(snapshot),()=>{});
    return ()=>{refreshQueue.stop();if(adminRefresh.current===refreshQueue)adminRefresh.current=null;disconnect();controller.abort();};
  },[admin?.id]);
  useEffect(() => {
    if (!modal && !editing) return;
    const previous = document.activeElement instanceof HTMLElement?document.activeElement:null;
    dialogRef.current?.querySelector<HTMLElement>('input:not([hidden]):not(:disabled),button:not(:disabled),select:not(:disabled)')?.focus();
    function key(e:KeyboardEvent) {
      if (e.key === 'Escape') { setModal(null); setEditing(null); }
      if (e.key === 'Tab') {
        const items = dialogRef.current?.querySelectorAll<HTMLElement>('input:not([hidden]):not(:disabled),button:not(:disabled),select:not(:disabled)');
        if (!items?.length) return;
        if (e.shiftKey && document.activeElement === items[0]) { e.preventDefault(); items[items.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === items[items.length - 1]) { e.preventDefault(); items[0].focus(); }
      }
    }
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); previous?.focus(); };
  }, [modal, !!editing]);
  async function mutate(send:()=>Promise<AuctionSnapshot>, successMessage='Changes saved.',waitForBid=true) {
    if (pending.current) return false;
    pending.current = true;bidSyncScheduler.current?.setEnabled(false); setBusy(true); setSaveStatus('● Saving…');
    try { if(waitForBid)await bidManager.waitForSync();accept(await send()); setNotice(successMessage,'success'); return true; }
    catch (cause) { const error=toError(cause);
      setNotice(error.status===409?'Auction updated elsewhere. Please try again with the latest state.':error.message,'error'); setSaveStatus('● Action not saved');
      if(error.status===401)expireSession();
      if (error.status === 409) { await refresh(); setSettings(null); setEditing(null); }
      return false;
    } finally { pending.current = false; setBusy(false);void adminRefresh.current?.resume(); }
  }
  function dispatch(action:AuctionAction, expectedVersion?:number) { return mutate(()=>sendAction(expectedVersion ?? version.current,action),({selectPlayer:'Player selected.',randomPlayer:'Player selected.',setBid:'Bid updated.',resetBid:'Bid reset.',selectTeam:'Leading team updated.',sell:'Player sold.',unsold:'Player marked unsold.',requeue:'Unsold players returned to the pool.',addPlayer:'Player added.',editPlayer:'Player updated.',deletePlayer:'Player permanently deleted.',releasePlayer:'Player released.',undo:'Last action undone.',redo:'Action restored.',resetResults:'Auction results reset.',restore:'Backup restored.',settings:'Settings saved.',setPublication:'Public auction status updated.'} satisfies Partial<Record<AuctionAction['type'],string>> as Partial<Record<AuctionAction['type'],string>>)[action.type] || 'Changes saved.'); }
  async function changeTeamLogo(team:Team,file:File) {
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15*1024*1024) {
      setNotice('Choose a JPEG, PNG or WebP logo up to 15 MB.','error');return;
    }
    await mutate(async()=>{
      const expectedVersion=version.current;
      const result=await uploadTeamLogo(expectedVersion,team.id,file);
      // Keep an unsaved name/rules draft while applying the freshly saved logo.
      if(settingsVersion.current===expectedVersion) {
        const savedTeam=result.state.teams.find(item=>item.id===team.id);
        setSettings(previous=>previous?{...previous,teams:previous.teams.map(item=>item.id===team.id?{...item,logoUrl:savedTeam?.logoUrl}:item)}:previous);
        settingsVersion.current=result.version;
      }
      return result;
    },'Team logo updated.');
  }
  function requestResetResults() {
    setDeleteText('');
    const expectedVersion=version.current;
    setModal({title:'Reset bids and results',message:'Return all sold and unsold players to the available pool and clear current bids? Player details, teams and rules will be kept.',type:'reset',action:confirmation=>dispatch({type:'resetResults',confirmation},expectedVersion)});
  }
  function requestDelete(player:Player) {
    setDeleteText('');const expectedVersion=version.current;
    setModal({title:'Permanently delete player',message:`Delete ${player.name}?${player.status==='SOLD'?' The team purse will be refunded.':''} This player will also be removed from undo history.`,type:'delete',action:confirmation=>dispatch({type:'deletePlayer',id:player.id,confirmation},expectedVersion)});
  }
  function openPlayerEditor(player:Player, onlyPhoto = false) {
    setPhotoOnly(onlyPhoto);editVersion.current=version.current;setEditPhoto(null);setEditing({...player});setNotice('');
  }
  function selectEditPhoto(event:ChangeEvent<HTMLInputElement>) {
    const file=event.target.files?.[0] || null;
    if(file && (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size>15*1024*1024)) {setNotice('Choose a JPEG, PNG or WebP image up to 15 MB.');setEditPhoto(null);event.target.value='';return;}
    setEditPhoto(file);setNotice('');
  }
  function teamStats(_state:AuctionState, id:string) { return serverStats[id]; }
  function blockReason(currentState:AuctionState, id:string) { const player=currentState.players.find(p=>p.id===currentState.currentPlayerId);return player?bidBlockReason(serverStats[id],player.category,currentState.currentBid):'Select a player first.'; }
  function confirmHistory(type:'undo'|'redo') {
    const expectedVersion=version.current;
    confirmAction(type==='undo'?'Undo last action?':'Redo last action?',
      type==='undo'?'Are you sure you want to undo the last auction action?':'Are you sure you want to restore the last undone action?',
      async()=>{if(await dispatch({type},expectedVersion)){setSettings(null);setPublicationDraft(null);}});
  }
  function confirmAction(title:string, message:string, action:Modal['action']) { setModal({ title, message, action }); }
  async function choose(id:string|null) { if (await dispatch({ type: 'selectPlayer', id })) setCustomBid(''); }
  function localBidChange(change:()=>void) {try {change();}catch(cause){setNotice(toError(cause).message,'error');}}
  function changeBid(value:number) {localBidChange(()=>bidManager.setAmount(value));}
  async function finish(sold:boolean) {
    if (await mutate(()=>bidManager.finalize(sold?'sell':'unsold'),sold?'Player sold.':'Player marked unsold.',false)) setNotice(sold ? 'Player sold. The team squad and purse have been updated.' : 'Player marked unsold.');
  }
  function addPlayer(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    confirmAction('Confirm Add Player', `Add ${newPlayer.name.trim()} (${newPlayer.category}) at ${fmt(newPlayer.basePrice)} points?`, async () => {
      if (await dispatch({ type: 'addPlayer', player: { ...newPlayer, basePrice: Number(newPlayer.basePrice) } })) setNewPlayer({ name: '', category: 'Batsman', basePrice: '' });
    });
  }
  async function saveEdit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if(!editing)return;
    const fields={name:editing.name,category:editing.category,basePrice:Number(editing.basePrice)};
    const saved=editPhoto ? await mutate(()=>editPlayerWithPhoto(editVersion.current,editing.id,fields,editPhoto)) : await dispatch({type:'editPlayer',id:editing.id,player:fields},editVersion.current);
    if(saved){setEditing(null);setEditPhoto(null);setNotice('Player updated successfully.');}
  }
  async function importCSV() {
    const file = csvInput.current?.files?.[0]; if (!file) return setNotice('Select a CSV file first.');
    try { if (file.size > 1_000_000) throw Error('CSV file must be smaller than 1 MB.'); if (await dispatch({ type: 'importCSV', csv: await file.text() })) { csvInput.current!.value = ''; setNotice('Players imported on the server.'); } }
    catch (cause) { const error=toError(cause); setNotice(error.message); }
  }
  async function restore() {
    const file = jsonInput.current?.files?.[0]; if (!file) return setNotice('Select a JSON backup first.');
    try {
      if (file.size > 1_000_000) throw Error('Backup file must be smaller than 1 MB.');
      const next = JSON.parse(await file.text());
      confirmAction('Restore Backup', 'Replace the server auction with this backup? This updates the auction for every connected device.', async () => {
        if (await dispatch({ type: 'restore', state: next })) { setSettings(null); setNotice('Backup restored on the server.'); }
      });
    } catch (cause) { const error=toError(cause); setNotice(`Could not read backup: ${error.message}`); }
  }
  async function migrateBrowser() {
    try {
      const previous = JSON.parse(localStorage.getItem('spl_season2_auction_v1') || 'null');
      if (!previous) return setNotice('No browser auction found.');
      confirmAction('Import Browser Auction', 'Replace the server auction with the auction saved in this browser? The original browser copy will be kept.', async () => {
        if (await dispatch({ type: 'restore', state: previous })) { setLegacyAvailable(false); setSettings(null); setNotice('Browser auction imported to the backend.'); }
      });
    } catch { setNotice('The old browser auction could not be read. Try restoring a JSON backup.'); }
  }
  async function exportFile(kind:'backup'|'report') { try { await downloadAuction(kind); setNotice(kind==='backup'?'Backup downloaded.':'Report exported.','success'); } catch (cause) { const error=toError(cause); setNotice(error.message,'error'); } }
  function saveRules(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const config:AuctionConfig={totalPurse:Number(rules.config.totalPurse),capBatsman:Number(rules.config.capBatsman),capAllRounder:Number(rules.config.capAllRounder),capBowler:Number(rules.config.capBowler)};
    confirmAction('Confirm Settings Save', 'Save the auction rules and team names on the server?', async () => {
      if (await dispatch({ type: 'settings', config, teams: rules.teams }, settings ? settingsVersion.current : version.current)) { setSettings(null); setNotice('Settings saved.'); }
    });
  }
  function updatePublication<K extends keyof Publication>(field:K, value:Publication[K]) {
    if (!publicationDraft) publicationBaseline.current = {...state!.publication};
    const next={ ...(publicationDraft || state!.publication), [field]: value };
    if(field==='status' && value==='UPCOMING' && next.startsAt && Date.parse(next.startsAt)<=Date.now())next.startsAt=null;
    setPublicationDraft(next);
  }
  function localDateInput(value:string|null) {
    if (!value) return '';
    const date = new Date(value);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0,16);
  }
  async function savePublication(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const publication = publicationDraft || state!.publication;
    const baseline=publicationDraft ? publicationBaseline.current || state!.publication : state!.publication;
    if (await mutate(()=>savePublicationChange(baseline,publication,{version:()=>version.current,current:()=>latestPublication.current || baseline,send:sendAction,load:loadAuction}), 'Public auction status updated.')) {
      setPublicationDraft(null); setNotice('Public auction status updated. Connected viewers will receive the update automatically.');
    }
  }
  async function signIn(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); if(pending.current)return;pending.current=true;setBusy(true);setLoginError('');
    bootstrapController.current?.abort();
    try { const result=await loginAdmin(loginName,loginPassword);adminRef.current=result.admin;setAdmin(result.admin);setLoginPassword('');await refresh(); }
    catch(cause){const error=toError(cause);setLoginError(error.message);}
    finally{pending.current=false;setBusy(false);void adminRefresh.current?.resume();}
  }
  async function signOut() {
    if(pending.current)return;pending.current=true;setBusy(true);
    try { await bidManager.waitForSync();if(bidManager.supportsBids)await bidManager.synchronize();await logoutAdmin();bidManager.clear();adminRef.current=null;setAdmin(null);setState(null);setReady(false);setSettings(null);setEditing(null);setModal(null);setNotice(''); }
    catch(cause){const error=toError(cause);setNotice(error.message);}
    finally {pending.current=false;setBusy(false);}
  }
  if (!admin) return <main className="login-page"><section className="card login-card"><Link className="login-public-link" href="/">← Back to the public auction</Link><span className="eyebrow">SPL SEASON 2</span><h1>{loginProfile?.displayName ? `Welcome, ${loginProfile.displayName}` : 'Auction admin'}</h1><p>Sign in to manage players, teams and live bidding.</p><form onSubmit={signIn}><label>Email or phone<input required placeholder="Email address or phone number" autoComplete="username" value={loginName} onChange={e=>setLoginName(e.target.value)} disabled={busy}/></label><label>Password<input required type="password" autoComplete="current-password" value={loginPassword} onChange={e=>setLoginPassword(e.target.value)} disabled={busy}/></label>{loginError&&<div className="alert-box" role="alert">{loginError}</div>}<button className="btn btn-primary" disabled={busy}>{busy?'Signing in…':'Sign in'}</button></form></section></main>;
  if (!ready || !state) return <main><div className="card"><h2>{loadError ? 'Backend connection needed' : 'Loading auction…'}</h2><p role="status">{loadError || 'Getting teams and players from the server.'}</p>{loadError && <button className="btn btn-primary" onClick={refresh}>Retry connection</button>}</div></main>;
  const displayTeams = prioritizeJaneradhar(state.teams);
  const current = state.players.find(p => p.id === state.currentPlayerId);
  const available = state.players.filter(p => p.status === 'AVAILABLE');
  const pool = available.filter(p => category === 'ALL' || p.category === category);
  const visible = state.players.filter(p => p.name.toLowerCase().includes(search.toLowerCase()) && (masterCategory === 'ALL' || p.category === masterCategory) && (status === 'ALL' || p.status === status));
  const auctionLive=state.publication.status==='LIVE' && bidServiceReady;
  const phaseReason=!bidServiceReady?'The auction service needs an update before bids can be saved.':auctionLive?'':state.publication.status==='COMPLETE'?'Auction completed. Bidding is closed.':'Auction upcoming. Bidding opens when the auction goes live.';
  const totalCap = CATEGORIES.reduce((sum,c) => sum + state.config[capKey[c]], 0);
  const rules = settings || { config: state.config, teams: state.teams };
  function updateRules(next:RulesDraft) { if(!settings)settingsVersion.current=version.current;setSettings(structuredClone(next)); }
  return <fieldset className={`application-controls ${tab==='master'?'players-page':''}`} disabled={busy} aria-busy={busy}>
    <div className="admin-sticky-navigation">
    <header className="site-header">
      <div className="header-inner">
        <div className="brand"><Link className="admin-brand-link" href="/" aria-label="Semapur Premier League home"><SplLogo inverse /></Link></div>
        <div className="header-tools"><Link className="signout-button" href="/">Public website ↗</Link><button className="signout-button admin-signout" onClick={signOut}>Sign out · {admin.displayName || admin.username}</button><span className="save-badge" role="status">{saveStatus}</span><details className="tools-menu"><summary>Save & export <span aria-hidden="true">⌄</span></summary><div className="tools-popover" onClick={e=>{if(e.target instanceof Element && e.target.closest('button'))e.currentTarget.closest('details')?.removeAttribute('open');}}><button onClick={async()=>{if(await refresh())setNotice('Auction reloaded from the backend. Every successful change is saved automatically.');}}>Refresh from server</button><button onClick={()=>exportFile('backup')}>Download JSON backup</button><button onClick={()=>exportFile('report')}>Export CSV report</button></div></details></div>
      </div>
    </header>
    <nav className="navigation" aria-label="Auction sections"><div className="tabs">{([['stage','Live auction'],['squads','Team squads'],['master','Players'],['backup','Settings']] as const).map(([id,label])=><button key={id} className={`tab-btn ${tab===id?'active':''}`} aria-current={tab===id?'page':undefined} onClick={()=>{setTab(id);if(id==='backup'){settingsVersion.current=version.current;setSettings(structuredClone({config:state.config,teams:state.teams}));}}}>{label}</button>)}</div></nav>
    </div>
    <main>
      <div className="page-heading"><div><p className="eyebrow">SPL / {tab==='stage'?'AUCTION ROOM':tab==='squads'?'SQUADS':tab==='master'?'PLAYER POOL':'SETTINGS'}</p><h2>{tab==='stage'?'The auction room':tab==='squads'?'Your teams, at a glance':tab==='master'?'Player directory':'Auction settings'}</h2><p className="page-description">{tab==='stage'?'Select a player, place a bid, build your squad.':tab==='squads'?'Every signing and every squad in one place.':tab==='master'?'Manage the players taking part in Season 2.':'Manage team names, auction rules and backups.'}</p></div><div className="history-actions"><button className="btn btn-outline undo-button" disabled={!historyCount||busy} onClick={()=>confirmHistory('undo')}>↶ Undo</button><button className="btn btn-outline undo-button" disabled={!redoCount||busy} onClick={()=>confirmHistory('redo')}>↷ Redo</button></div></div>
      {tab==='backup'&&<section className="publication-panel"><div className="publication-heading"><div><span className="eyebrow">PUBLIC WEBSITE</span><h3>What your fans see</h3></div><span className={`publication-status ${(state.publication?.status||'UPCOMING').toLowerCase()}`}>{({UPCOMING:'Upcoming',LIVE:'Live now',COMPLETE:'Complete'})[state.publication?.status||'UPCOMING']}</span></div><form onSubmit={savePublication}><fieldset disabled={busy} style={{border:0,padding:0,margin:0,minWidth:0}}><div className="publication-fields"><label>Auction status<select value={(publicationDraft||state.publication).status} onChange={e=>updatePublication('status',e.target.value as Publication['status'])}><option value="UPCOMING">Upcoming</option><option value="LIVE">Live</option><option value="COMPLETE">Complete</option></select></label><label>Scheduled start (your local time)<input type="datetime-local" value={localDateInput((publicationDraft||state.publication).startsAt)} onChange={e=>updatePublication('startsAt',e.target.value?new Date(e.target.value).toISOString():null)}/></label><label>Public announcement<input type="text" maxLength={300} placeholder="Optional message for spectators" value={(publicationDraft||state.publication).announcement} onChange={e=>updatePublication('announcement',e.target.value)}/></label><button className="btn btn-primary" disabled={busy} aria-busy={busy}>{busy ? 'Saving status…' : 'Update public page'}</button></div></fieldset><p className="publication-note">Switching back to Upcoming clears an expired start time. Set a future start for automatic activation, or start the auction manually. Set Complete when the auction ends.</p></form></section>}
      {tab==='stage'&&<div className="auction-summary"><div><span className="summary-value">{available.length}<small> / {state.players.length}</small></span><span className="summary-label">Players remaining</span></div><div><span className="summary-value">{state.players.filter(p=>p.status==='SOLD').length}</span><span className="summary-label">Players sold</span></div><div><span className="summary-value">{fmt(state.config.totalPurse)}<small> pts</small></span><span className="summary-label">Purse per team</span></div><div><span className="summary-value">{totalCap}<small> players</small></span><span className="summary-label">Squad size · {state.config.capBatsman} BAT / {state.config.capAllRounder} AR / {state.config.capBowler} BOWL</span></div></div>}
      {loadError && <div className="alert-box" role="alert">{loadError} Changes are not saved until the server responds.</div>}
      {notification && <div key={notification.id} className={`admin-toast ${notification.tone}`} role={notification.tone==='error'?'alert':'status'} aria-atomic="true"><span>{notice}</span><button type="button" aria-label="Dismiss notification" onClick={()=>setNotice('')}>×</button></div>}
      {tab==='stage' && <>
        <div className="stage-grid">
          <section className="card player-card"><div className="card-title"><span>01 / On the block</span><span className="quiet-label">{pool.length} in this pool</span></div>
            <div className="player-spotlight"><PlayerPhoto player={current} size={340} eager className="player-photo-spotlight"/><div className="player-name-big">{current?.name || 'Who’s next?'}</div><div className="player-badge">{current?.category.toUpperCase() || 'UP NEXT'}</div><div className="base-price-tag">Base Price: {fmt(current?.basePrice||0)} pts</div></div>
            <div className="player-selector-bar"><Categories all value={category} onChange={e=>setCategory(e.target.value as Category|'ALL')}/><select style={{flex:1}} aria-label="Select next player" disabled={!auctionLive} value={pool.some(p=>p.id===state.currentPlayerId)?state.currentPlayerId || '':''} onChange={e=>choose(e.target.value)}><option value="">-- Select Next Player --</option>{pool.map(p=><option key={p.id} value={p.id}>{p.name} [{p.category}] - Base: {p.basePrice}</option>)}</select></div>
            <div className="player-selector-bar"><button className="btn btn-primary" style={{flex:1,justifyContent:'center'}} disabled={!auctionLive} onClick={()=>dispatch({type:'randomPlayer',category})}>Pick a random player</button><button className="btn btn-outline" onClick={()=>{const unsold=state.players.filter(p=>p.status==='UNSOLD');if(!unsold.length)return setNotice('No unsold players.');confirmAction('Re-auction unsold',`Return ${unsold.length} unsold players to the available pool?`,()=>dispatch({type:'requeue'}));}}>Re-auction unsold</button></div>
          </section>
          <section className="card bidding-card"><div className="card-title"><span>02 / Place your bid</span><span className="rule-badge">Purse protection on</span></div>{!auctionLive&&<p className="auction-phase-notice" role="status">{phaseReason}</p>}<fieldset className="bidding-controls" disabled={!auctionLive||busy}><div className="bid-display"><div><div className="stat-label">CURRENT BID</div><div className="bid-amount" aria-live="polite">{fmt(state.currentBid)}</div></div><div style={{textAlign:'right'}}><div className="stat-label">HIGHEST BIDDER</div><div style={{fontSize:'1.3rem',fontWeight:800}}>{state.teams.find(t=>t.id===state.selectedTeamId)?.name||'None Selected'}</div></div></div>
            <div className="quick-bids">{[100,200,500,1000,2000].map(n=><button key={n} disabled={!current} onClick={()=>localBidChange(()=>bidManager.increase(n))}>+{n}</button>)}<form onSubmit={e=>{e.preventDefault();changeBid(Number(customBid));}} style={{display:'flex',gap:7}}><input type="number" aria-label="Custom bid" placeholder="Custom Bid" style={{width:125}} value={customBid} onChange={e=>setCustomBid(e.target.value)} min={current?.basePrice||1} required/><button disabled={!current}>Set</button></form><button onClick={()=>localBidChange(()=>bidManager.reset())} style={{color:'var(--danger)'}}>Reset Bid</button></div>
            <p className="field-heading">Choose a team <span>Limits update automatically</span></p><div className="team-bid-grid">{displayTeams.map(t=>{const stats=teamStats(state,t.id),reason=phaseReason || (stats.needed===0?'Squad limit reached.':blockReason(state,t.id)),limitMessage=reason.replace('Squad is full.','Squad limit reached.').replace(' quota is full.',' limit reached.');return <div key={t.id} className={`team-choice ${reason?'has-limit':''}`} tabIndex={reason?0:undefined} aria-label={reason?`${t.name}: ${limitMessage}`:undefined}><button disabled={!current||!!reason||busy} title={limitMessage||'Select this team'} className={`team-select-btn franchise-${state.teams.findIndex(team=>team.id===t.id) % 7} ${state.selectedTeamId===t.id?'selected':''} ${reason?'blocked':''}`} onClick={()=>localBidChange(()=>bidManager.selectTeam(t.id))}><span className="bid-team-identity"><TeamLogo team={t} size={42}/><span className="t-btn-name">{t.name}</span></span><span className="t-btn-max">Max Bid: <b style={{color:reason?'var(--danger)':'var(--gold)'}}>{fmt(stats.activeMax)}</b> ({stats.bought.length}/{stats.totalCap})</span>{((current&&reason)||stats.needed===0)&&<span className="team-limit-message">{limitMessage}</span>}</button>{reason&&<span className="team-limit-tooltip" aria-hidden="true">{limitMessage}</span>}</div>;})}</div><div className="action-row"><button className="btn btn-success" disabled={!current} onClick={()=>finish(true)}>SOLD</button><button className="btn btn-danger" disabled={!current} onClick={()=>finish(false)}>UNSOLD</button></div>
          </fieldset></section>
        </div>
        <section className="team-overview"><div className="section-heading"><div><p className="eyebrow">THE FRANCHISES</p><h3>Team overview</h3></div><button className="text-button" onClick={()=>setTab('squads')}>View full squads <span aria-hidden="true">→</span></button></div><div className="teams-strip">{displayTeams.map(t=>{const stats=teamStats(state,t.id);return <article className={`team-card franchise-${state.teams.findIndex(team=>team.id===t.id) % 7}`} key={t.id}><div className="team-identity"><TeamLogo team={t} size={80} className="overview-team-logo"/><div><h4>{t.name}</h4><p>{stats.bought.length} of {stats.totalCap} players signed</p></div></div><div className="team-finance"><span className="stat-label">Purse left</span><strong>{fmt(stats.remainingPurse)}<small> pts</small></strong></div><div className="team-finance"><span className="stat-label">Max bid</span><strong>{fmt(stats.activeMax)}</strong></div><div className="team-quota">{CATEGORIES.map((c,i)=><span key={c} title={c}><b>{['BAT','AR','BOWL'][i]}</b> {stats.counts[c]}/{state.config[capKey[c]]}</span>)}</div><div className="squad-progress" role="progressbar" aria-label={`${t.name} squad filled`} aria-valuenow={stats.bought.length} aria-valuemin={0} aria-valuemax={stats.totalCap}><span style={{width:`${stats.totalCap?Math.min(100,stats.bought.length/stats.totalCap*100):0}%`}}/></div></article>;})}</div></section>
      </>}
      {tab==='squads'&&<div className="squad-detail-grid">{displayTeams.map(t=>{const s=teamStats(state,t.id);return <details className={`card squad-card squad-accordion franchise-${state.teams.findIndex(team=>team.id===t.id) % 7}`} key={t.id}><summary className="squad-card-summary"><span className="card-title"><span className="squad-team-heading"><TeamLogo team={t} size={80}/><span>{t.name}</span></span><span className="squad-purse">{fmt(s.remainingPurse)} left</span></span><span className="squad-counts">BAT: {s.counts.Batsman}/{state.config.capBatsman} · AR: {s.counts['All-Rounder']}/{state.config.capAllRounder} · BOWL: {s.counts.Bowler}/{state.config.capBowler} · {s.bought.length}/{s.totalCap} players</span><span className="squad-toggle-label"><span className="squad-when-closed">View all {s.bought.length} players</span><span className="squad-when-open">Hide players</span><span className="squad-chevron" aria-hidden="true">⌄</span></span></summary><SquadScroll className="table-wrap" role="region" aria-label={`${t.name} players, scroll to see more`}><table><thead><tr><th>#</th><th>Player</th><th>Category</th><th>Price</th></tr></thead><tbody>{s.bought.map((p,i)=><tr key={p.id}><td>{i+1}</td><td><div className="player-name-cell"><PlayerPhoto player={p}/><b>{p.name}</b></div></td><td>{p.category}</td><td style={{color:'var(--gold)'}}>{fmt(p.soldPrice)}</td></tr>)}{!s.bought.length&&<tr><td colSpan={4} style={{textAlign:'center',color:'var(--muted)'}}>No players purchased yet</td></tr>}</tbody></table></SquadScroll></details>;})}</div>}
      {tab==='master'&&<>
        <details className="card player-management" style={{marginBottom:18}}><summary>Add players or import CSV <span aria-hidden="true">+</span></summary><div className="management-content"><form className="form-inline" onSubmit={addPlayer}><input aria-label="New player name" placeholder="Player Name" required value={newPlayer.name} onChange={e=>setNewPlayer({...newPlayer,name:e.target.value})} style={{flex:1,minWidth:180}}/><Categories value={newPlayer.category} onChange={e=>setNewPlayer({...newPlayer,category:e.target.value as Category})}/><input aria-label="New player base price" type="number" placeholder="Base Price (e.g. 500)" required min="1" value={newPlayer.basePrice} onChange={e=>setNewPlayer({...newPlayer,basePrice:e.target.value})} style={{width:170}}/><button className="btn btn-success">+ Add Player</button></form><div className="form-inline" style={{borderTop:'1px solid var(--border)',paddingTop:12,marginBottom:0}}><label htmlFor="csv-import">Extra CSV Import:</label><input id="csv-import" ref={csvInput} type="file" accept=".csv"/><button className="btn btn-primary" onClick={importCSV}>Append CSV Players</button><span style={{fontSize:'.75rem',color:'var(--muted)'}}>Columns: Name,Category,Base Price</span></div></div></details>
        <section className="card players-directory"><div className="card-title">SPL Season 2 Master Player Pool</div><div className="form-inline"><input aria-label="Search players" placeholder="Search player name..." value={search} onChange={e=>setSearch(e.target.value)} style={{flex:1,minWidth:200}}/><Categories all value={masterCategory} onChange={e=>setMasterCategory(e.target.value as Category|'ALL')}/><select aria-label="Player status" value={status} onChange={e=>setStatus(e.target.value)}><option value="ALL">All Status</option>{['AVAILABLE','SOLD','UNSOLD'].map(s=><option key={s}>{s}</option>)}</select></div><SquadScroll visibleRows={4} className="table-wrap" role="region" aria-label="Players, scroll after four rows to see more"><table><thead><tr>{['#','Player Name','Category','Base Price','Status','Sold To','Sold Price','Actions'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{visible.map((p,i)=><tr key={p.id}><td>{i+1}</td><td><div className="player-name-cell"><PlayerPhoto player={p} onEdit={()=>openPlayerEditor(p,true)}/><b>{p.name}</b></div></td><td>{p.category}</td><td>{fmt(p.basePrice)}</td><td><span className={`status-pill ${p.status==='SOLD'?'st-sold':p.status==='UNSOLD'?'st-unsold':'st-avail'}`}>{p.status}</span></td><td>{state.teams.find(t=>t.id===p.soldTo)?.name||'-'}</td><td>{fmt(p.soldPrice)}</td><td><div style={{display:'flex',gap:5}}><button className="btn btn-outline" onClick={()=>openPlayerEditor(p)}>Edit</button>{p.status==='SOLD'&&<button className="btn btn-warning" onClick={()=>confirmAction('Release Player',`Return ${p.name} to the available pool and refund the team?`,()=>dispatch({type:'releasePlayer',id:p.id}))}>Release</button>}<button className="btn btn-danger" onClick={()=>requestDelete(p)}>Delete</button></div></td></tr>)}{!visible.length&&<tr><td colSpan={8} style={{textAlign:'center'}}>No players found</td></tr>}</tbody></table></SquadScroll></section>
      </>}
      {tab==='backup'&&<>
        {legacyAvailable && <div className="alert-box">An auction saved in this browser is available. <button className="btn btn-outline" onClick={migrateBrowser}>Import browser auction to server</button></div>}
        <div className="alert-box"><b>Double-Backup Protection Active:</b> Every successful change is saved on the backend and shared with connected browsers. Download JSON backups for an extra copy.</div>
        <div className="stage-grid"><section className="card"><div className="card-title">SPL Rules, Category Quotas & Team Names</div><form onSubmit={saveRules}><div className="settings-grid">{([['totalPurse','Total Purse'],['capBatsman','Batsman Cap'],['capAllRounder','All-Rounder Cap'],['capBowler','Bowler Cap']] as const).map(([k,label])=><label key={k}>{label}<input required type="number" min={k==='totalPurse'?1:0} value={rules.config[k]} onChange={e=>updateRules({...rules,config:{...rules.config,[k]:e.target.value}})}/></label>)}</div>{rules.teams.map(t=><div className="team-name-input" key={t.id}><EditableTeamLogo team={t} size={72} disabled={busy} onUpload={changeTeamLogo}/><input required aria-label={`Team name ${t.id}`} value={t.name} onChange={e=>updateRules({...rules,teams:rules.teams.map(x=>x.id===t.id?{...x,name:e.target.value}:x)})}/></div>)}<button className="btn btn-primary">Save Settings & Team Names</button></form></section>
          <section className="card"><div className="card-title">Restore Auction Backup</div><p style={{color:'var(--muted)',marginBottom:16}}>Choose a previously downloaded JSON backup to restore the full auction, teams and rules.</p><div className="form-inline"><input aria-label="JSON backup file" type="file" accept=".json" ref={jsonInput}/><button className="btn btn-primary" onClick={restore}>Restore JSON Backup</button></div><hr style={{border:'none',borderTop:'1px solid var(--border)',margin:'24px 0'}}/><div className="card-title">Reset Auction Data</div><p style={{color:'var(--muted)',marginBottom:16}}>Reset bids and results while keeping your player list, teams and rules.</p><div className="form-inline"><button className="btn btn-warning" onClick={requestResetResults}>Reset Bids & Results Only</button></div></section></div>
      </>}
    </main>
    {(modal||editing)&&<div className="modal-overlay" onClick={e=>{if(e.target===e.currentTarget){setModal(null);setEditing(null);}}}><div className="modal" role="dialog" aria-modal="true" aria-labelledby="dialog-title" ref={dialogRef}>{editing?<form onSubmit={saveEdit}><h2 id="dialog-title">{photoOnly?'Change player photo':'Edit Player'}</h2><div className="edit-photo-preview">{editPhotoPreview?<button type="button" className="editable-player-photo" onClick={()=>editPhotoInput.current?.click()} aria-label="Choose a different player photo"><img src={editPhotoPreview} alt="Selected player photo preview"/><span className="photo-edit-badge">Change photo</span></button>:<PlayerPhoto player={editing} size={144} onEdit={()=>editPhotoInput.current?.click()}/>}<input ref={editPhotoInput} type="file" accept="image/jpeg,image/png,image/webp" onChange={selectEditPhoto} hidden aria-label="Player photo upload"/></div><p className="photo-upload-hint">Tap the photo to replace it · JPEG, PNG or WebP, up to 15 MB.</p><>{!photoOnly&&<PlayerFields player={editing} setPlayer={setEditing}/>}</>{editPhoto&&!photoOnly&&<button type="button" className="text-button" onClick={()=>{setEditPhoto(null);if(editPhotoInput.current)editPhotoInput.current.value='';}}>Keep the current photo</button>}<div className="modal-actions"><button type="button" className="btn btn-outline" onClick={()=>setEditing(null)}>Cancel</button><button className="btn btn-primary" disabled={photoOnly&&!editPhoto}>{busy?(editPhoto?'Uploading…':'Saving…'):(photoOnly?'Save photo':'Save Changes')}</button></div></form>:modal?<><h2 id="dialog-title">{modal.title}</h2><p style={{whiteSpace:'pre-line',lineHeight:1.6}}>{modal.message}</p>{['delete','reset'].includes(modal.type || '')&&<label className="delete-confirm-label">Type <strong>{modal.type==='reset'?'RESET':'DELETE'}</strong> to confirm<input autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} value={deleteText} onChange={e=>setDeleteText(e.target.value)} placeholder={modal.type==='reset'?'RESET':'DELETE'} aria-label={modal.type==='reset'?'Type RESET to reset bids and results':'Type DELETE to permanently delete this player'}/></label>}<div className="modal-actions"><button className="btn btn-outline" onClick={()=>setModal(null)}>Cancel</button><button className={`btn ${modal.type==='delete'?'btn-danger':'btn-primary'}`} disabled={busy||(modal.type==='delete'&&deleteText!=='DELETE')||(modal.type==='reset'&&deleteText!=='RESET')} onClick={()=>{const action=modal.action;setModal(null);action(deleteText);}}>{modal.type==='delete'?'Delete permanently':modal.type==='reset'?'Reset bids and results':'Yes, Confirm'}</button></div></>:null}</div></div>}
  </fieldset>;
}
