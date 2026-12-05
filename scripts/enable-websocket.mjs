import {readFile,writeFile,copyFile,rm,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join,resolve} from 'node:path';
import {disableBackendApiToken} from './configure-backend.mjs';
import {enableScheduledLive} from './enable-scheduled-live.mjs';
import {enableFastReads} from './enable-fast-reads.mjs';
import {enableLeanBids} from './enable-lean-bids.mjs';
import {enableShutdown} from './enable-shutdown.mjs';
import {enableFastStart} from './enable-fast-start.mjs';
import {enableBidBatching} from './enable-bid-batching.mjs';

export async function enableWebSocket(directory) {
  await disableBackendApiToken(directory);await enableScheduledLive(directory);await enableBidBatching(directory);
  await copyFile(fileURLToPath(new URL('./auction-websocket.js',import.meta.url)),join(directory,'src/auction-websocket.js'));
  const apiFile=join(directory,'src/api.js');let api=await readFile(apiFile,'utf8');
  api=api.replace("import {auctionEventResponse} from './auction-events.js';\n",'').replace('events = null, ','');
  api=api.split('\n').filter(line=>!line.includes("if(path==='/api/auction/events'")).join('\n');
  if(!api.includes("path==='/api/auction/capabilities'"))api=api.replace("    try {","    if(path==='/api/auction/capabilities' && request.method==='GET')return json({protocol:'cricarena.v2',bidSync:true,atomicFinalization:true,websocket:true});\n    try {");
  await writeFile(apiFile,api);
  const actionFile=join(directory,'src/actions.js');let actions=await readFile(actionFile,'utf8');
  if(!actions.includes('capabilities: { bidSync: true'))actions=actions.replace('return { state, version: document.version,','return { state, capabilities: { bidSync: true, atomicFinalization: true, websocket: true }, version: document.version,');
  await writeFile(actionFile,actions);
  const serverFile=join(directory,'src/server.js');let server=await readFile(serverFile,'utf8');
  server=server.replace("import {AuctionEventHub} from './auction-events.js';\n",'').replace("import {Readable} from 'node:stream';\n",'').replace("import {pipeline} from 'node:stream/promises';\n",'');
  server=server.replace("    const events=new AuctionEventHub(connection.db,store);\n",'').replace('createAPI(store,{events,','createAPI(store,{');
  server=server.replace('return {api,close:async()=>{await events.close();await connection.client.close();}};','return {api,close:()=>connection.client.close()};');
  const old="    if(response.headers.get('content-type')?.startsWith('text/event-stream') && response.body) {\n      outgoing.flushHeaders();\n      try{await pipeline(Readable.fromWeb(response.body),outgoing);}catch(error){if(!outgoing.destroyed)throw error;}\n    } else outgoing.end(Buffer.from(await response.arrayBuffer()));";
  server=server.replace(old,'    outgoing.end(Buffer.from(await response.arrayBuffer()));');
  if(!server.includes("from './auction-websocket.js'")) {
    server="import {AuctionSocketHub} from './auction-websocket.js';\n"+server;
    server=server.replace("    const api=createAPI(store,{","    const sockets=new AuctionSocketHub(connection.db,store);\n    const api=createAPI(store,{");
    server=server.replace("return {api,close:()=>connection.client.close()};","return {api,sockets,close:async()=>{await sockets.close();await connection.client.close();}};");
    server=server.replace('server.requestTimeout =',`server.on('upgrade',async(request,socket,head)=>{
  try {
    const resource=await runtime.ready();
    if(!resource){socket.end('HTTP/1.1 503 Service Unavailable\\r\\nConnection: close\\r\\n\\r\\n');return;}
    resource.sockets.upgrade(request,socket,head);
  } catch {socket.destroy();}
});
server.requestTimeout =`);
    server+="\nexport default server;\n";
  }
  // Publish committed admin changes immediately; MongoDB streams cover other instances and direct edits.
  if(!server.includes('resource?.sockets.changed()'))server=server.replace("    outgoing.writeHead(response.status,", "    if(request.method==='POST' && response.ok && new URL(request.url).pathname.startsWith('/api/auction/')) {\n      const resource=await runtime.ready();resource?.sockets.changed();\n    }\n    outgoing.writeHead(response.status,");
  await writeFile(serverFile,server);
  await enableFastStart(directory);
  await enableFastReads(directory);
  await enableLeanBids(directory);
  await enableShutdown(directory);
  const packageFile=join(directory,'package.json'),manifest=JSON.parse(await readFile(packageFile,'utf8'));
  manifest.dependencies={...manifest.dependencies,ws:'^8.19.0'};await writeFile(packageFile,JSON.stringify(manifest,null,2)+'\n');
  const lockFile=join(directory,'package-lock.json');
  try {
    const lock=JSON.parse(await readFile(lockFile,'utf8'));
    lock.packages[''].dependencies=manifest.dependencies;
    lock.packages['node_modules/ws']=JSON.parse(await readFile(fileURLToPath(new URL('./ws-lock-entry.json',import.meta.url)),'utf8'));
    await writeFile(lockFile,JSON.stringify(lock,null,2)+'\n');
  } catch(error) {if(error.code!=='ENOENT')throw error;}
  const allFile=join(directory,'tests/all.js');let all=await readFile(allFile,'utf8');
  all=all.split('\n').filter(line=>!line.includes("'./auction-events.test.js'")).join('\n');
  if(!all.includes("'./auction-websocket.test.js'"))all+="\nimport './auction-websocket.test.js';\n";
  await writeFile(allFile,all);
  await copyFile(fileURLToPath(new URL('./auction-websocket.test.js',import.meta.url)),join(directory,'tests/auction-websocket.test.js'));
  const documentation=join(directory,'README.md'),text=await readFile(documentation,'utf8');
  let updated=text.replace(/\n## Database change notifications[\s\S]*?(?=\n## |$)/g,'');
  if(!updated.includes('## WebSocket updates'))updated+="\n## WebSocket updates\n\nThe HTTP server upgrades /api/auction/socket using ws and pushes full public snapshots from MongoDB change streams. Sockets are public and read-only; all mutations continue through authenticated HTTP transactions. Snapshot responses declare bidSync and atomicFinalization capabilities, preventing outdated backend/frontend combinations from accepting bids. Connections reconnect and resync automatically. ws is pinned through package-lock.json; run npm ci after updating dependencies. SSE is retired.\n";
  if(updated!==text)await writeFile(documentation,updated);
  await rm(join(directory,'src/auction-events.js'),{force:true});await rm(join(directory,'tests/auction-events.test.js'),{force:true});
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
 const root=fileURLToPath(new URL('../',import.meta.url));let backend=fileURLToPath(new URL('../../CricArena-Backend/',import.meta.url));
 try{await stat(join(backend,'package.json'));}catch{backend=join(root,'backend');}
 try{await enableWebSocket(backend);console.log('WebSockets and the matching bid API installed. Install backend dependencies and restart.');}
 catch(error){console.error('Could not update backend:',error.code || error.message);process.exitCode=1;}
}
