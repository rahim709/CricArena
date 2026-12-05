import {enableLiveControls} from './enable-live-controls.mjs';
import {readFile,writeFile,copyFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join,resolve} from 'node:path';

export async function enableBidBatching(directory) {
  await enableLiveControls(directory);
  const file=join(directory,'src/actions.js'),source=await readFile(file,'utf8');
  if(!source.includes('function applyBidDraft(')) {
    const helper=`function applyBidDraft(state,bid) {
  if(state.publication?.status!=='LIVE')fail('Bidding is available only while the auction is live.');
  if(!bid || typeof bid.playerId!=='string' || bid.playerId!==state.currentPlayerId)fail('The current player changed. Review the auction before bidding.');
  const player=state.players.find(p=>p.id===bid.playerId && p.status==='AVAILABLE');
  if(!player)fail('Select an available player first.');
  const amount=integer(bid.amount,player.basePrice);
  if(bid.teamId!==null && (typeof bid.teamId!=='string' || !state.teams.some(t=>t.id===bid.teamId)))fail('Invalid bidding team.');
  state.currentBid=amount;state.selectedTeamId=bid.teamId;
  if(bid.teamId) {const reason=blockReason(state,bid.teamId);if(reason)fail(reason);}
}
`;
    let next=source.replace('export function applyAction(document, action) {',helper+'export function applyAction(document, action) {');
    next=next.replace("    case 'setBid': {","    case 'syncBid': applyBidDraft(state,action.bid); break;\n    case 'setBid': {");
    next=next.replace("    case 'sell': {","    case 'sell': {\n      if(action.bid) {applyBidDraft(state,action.bid);Object.assign(previous,{currentBid:state.currentBid,selectedTeamId:state.selectedTeamId});}");
    next=next.replace("    case 'unsold': Object.assign(current(), { status: 'UNSOLD', soldTo: null, soldPrice: 0 }); Object.assign(state, clear); break;","    case 'unsold':\n      if(action.bid) {applyBidDraft(state,action.bid);Object.assign(previous,{currentBid:state.currentBid,selectedTeamId:state.selectedTeamId});}\n      Object.assign(current(), { status: 'UNSOLD', soldTo: null, soldPrice: 0 }); Object.assign(state, clear); break;");
    if(next===source || !next.includes("case 'syncBid'") || !next.includes("case 'sell': {\n      if(action.bid)"))throw Error('Unexpected action layout; update was not applied.');
    await writeFile(file,next);
  }
  const actions=await readFile(file,'utf8');
  if(!actions.includes("case 'finalizeBid':")) {
    const finalize=`    case 'finalizeBid': {
      if(!['SOLD','UNSOLD'].includes(action.result))fail('Choose Sold or Unsold.');
      applyBidDraft(state,action.bid);
      Object.assign(previous,{currentBid:state.currentBid,selectedTeamId:state.selectedTeamId});
      const player=current();
      if(action.result==='SOLD' && !state.selectedTeamId)fail('Select the buying team first.');
      Object.assign(player,{status:action.result,soldTo:action.result==='SOLD'?state.selectedTeamId:null,soldPrice:action.result==='SOLD'?state.currentBid:0});
      Object.assign(state,clear);break;
    }
`;
    if(!actions.includes("    case 'syncBid':"))throw Error('Missing syncBid action.');
    await writeFile(file,actions.replace("    case 'syncBid':",finalize+"    case 'syncBid':"));
  }
  const apiFile=join(directory,'src/api.js'),api=await readFile(apiFile,'utf8');
  if(!api.includes("'finalizeBid'")) {
    const updated=api.replace(/\[(?:'syncBid',)?'selectTeam','setBid','resetBid','sell','unsold'\]/,"['syncBid','finalizeBid','selectTeam','setBid','resetBid','sell','unsold']");
    if(updated!==api)await writeFile(apiFile,updated);
  }
  await copyFile(fileURLToPath(new URL('./bid-batching.test.js',import.meta.url)),join(directory,'tests/bid-batching.test.js'));
  const all=join(directory,'tests/all.js'),suite=await readFile(all,'utf8');
  if(!suite.includes("'./bid-batching.test.js'"))await writeFile(all,suite+"\nimport './bid-batching.test.js';\n");
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
 const root=fileURLToPath(new URL('../',import.meta.url));let backend=fileURLToPath(new URL('../../CricArena-Backend/',import.meta.url));
 try{await stat(join(backend,'package.json'));}catch{backend=join(root,'backend');}
 try{await enableBidBatching(backend);console.log('Batched bid sync and atomic Sold/Unsold enabled. Restart/redeploy the backend.');}
 catch(error){console.error('Could not apply bid batching:',error.code || error.message);process.exitCode=1;}
}
