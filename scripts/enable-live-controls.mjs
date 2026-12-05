import {readFile,writeFile,copyFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join,resolve} from 'node:path';

export async function enableLiveControls(directory) {
  const file=join(directory,'src/api.js'),source=await readFile(file,'utf8');
  if(!source.includes('Bidding is available only while the auction is live.')) {
    const original='          try { return applyAction(document, body.action); }';
    if(!source.includes(original))throw Error('Unexpected API layout; no changes made.');
    const replacement=`          try {
            if(['selectPlayer','randomPlayer','syncBid','finalizeBid','selectTeam','setBid','resetBid','sell','unsold'].includes(body.action.type) && document.state.publication?.status!=='LIVE')throw Error('Bidding is available only while the auction is live.');
            return applyAction(document, body.action);
          }`;
    await writeFile(file,source.replace(original,replacement));
  }
  const api=await readFile(file,'utf8');
  const guarded=api.replace(/\[(?:'syncBid',)?(?:'finalizeBid',)?'selectTeam','setBid','resetBid','sell','unsold'\]/,"['selectPlayer','randomPlayer','syncBid','finalizeBid','selectTeam','setBid','resetBid','sell','unsold']");
  if(guarded!==api)await writeFile(file,guarded);
  // Sale/bidding fixtures must explicitly start Live now.
  const apiTests=join(directory,'tests/api.test.js'),tests=await readFile(apiTests,'utf8');
  let nextTests=tests;
  if(!tests.includes("const seed = initialState();seed.publication.status='LIVE';"))nextTests=tests.replace("  const store = await new AuctionStore(dir).open()", "  const seed = initialState();seed.publication.status='LIVE';\n  await writeFile(join(dir,'auction.json'),JSON.stringify({version:0,state:seed,history:[],future:[]}));\n  const store = await new AuctionStore(dir).open()");
  nextTests=nextTests.replace("assert.deepEqual(store.read().state, initialState());","assert.deepEqual(store.read().state, {...initialState(),publication:{...initialState().publication,status:'LIVE'}});");
  if(nextTests!==tests)await writeFile(apiTests,nextTests);
  const publicTests=join(directory,'tests/public.test.js'),publicText=await readFile(publicTests,'utf8');
  let nextPublic=publicText;
  const setup="await write({type:'selectPlayer',id:'spl_1'},cookie);await write({type:'setBid',value:1200},cookie);await write({type:'selectTeam',id:'t1'},cookie);";
  if(nextPublic.includes(setup))nextPublic=nextPublic.replace(setup,"await write({type:'selectPlayer',id:'spl_1'},cookie);").replace("  const live=await getPublic();","  await write({type:'setBid',value:1200},cookie);await write({type:'selectTeam',id:'t1'},cookie);\n  const live=await getPublic();");
  if(nextPublic.includes("  await write({type:'selectPlayer',id:'spl_1'},cookie);\n  assert.equal((await getPublic()).currentPlayer,null);")) {
    nextPublic=nextPublic.replace("  await write({type:'selectPlayer',id:'spl_1'},cookie);\n  assert.equal((await getPublic()).currentPlayer,null);","  assert.equal((await getPublic()).currentPlayer,null);");
    nextPublic=nextPublic.replace("  await write({type:'setBid',value:1200},cookie);","  await write({type:'selectPlayer',id:'spl_1'},cookie);\n  await write({type:'setBid',value:1200},cookie);");
  }
  if(nextPublic!==publicText)await writeFile(publicTests,nextPublic);
  for(const filename of ['admin.test.js','security-team-edit.test.js']) {
    const path=join(directory,'tests',filename),content=await readFile(path,'utf8');
    const updated=content.replace(/action:\{type:'selectPlayer',id:'spl_1'\}/g,"action:{type:'setPublication',publication:{status:'LIVE',startsAt:null,announcement:''}}");
    if(updated!==content)await writeFile(path,updated);
  }
  await copyFile(fileURLToPath(new URL('./live-controls.test.js',import.meta.url)),join(directory,'tests/live-controls.test.js'));
  const all=join(directory,'tests/all.js'),suite=await readFile(all,'utf8');
  if(!suite.includes("'./live-controls.test.js'"))await writeFile(all,suite+"\nimport './live-controls.test.js';\n");
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
 const root=fileURLToPath(new URL('../',import.meta.url));let backend=fileURLToPath(new URL('../../CricArena-Backend/',import.meta.url));
 try{await stat(join(backend,'package.json'));}catch{backend=join(root,'backend');}
 try{await enableLiveControls(backend);console.log('Team selection and bidding now require Live status.');}
 catch(error){console.error('Could not apply Live-only controls:',error.code || error.message);process.exitCode=1;}
}
