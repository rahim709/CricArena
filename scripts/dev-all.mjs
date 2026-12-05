import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {backendSource} from './prepare-local-backend.mjs';
const require=createRequire(import.meta.url);
const root=fileURLToPath(new URL('../',import.meta.url));
const source=await backendSource();
let configuredPort;
try{configuredPort=(await readFile(source+'/.env','utf8')).match(/^\s*PORT\s*=\s*["']?(\d+)/m)?.[1];}catch{/* Hosting environment may supply all variables. */}
const port=String(process.env.DEV_BACKEND_PORT || configuredPort || 4000);
if(!/^\d+$/.test(port)||Number(port)<1||Number(port)>65535)throw Error('Invalid backend port.');
const frontendPort=String(process.env.DEV_FRONTEND_PORT || 3000);
async function ensureFree(value) {
 if(!/^\d+$/.test(value)||Number(value)<1||Number(value)>65535)throw Error('Invalid development port.');
 await new Promise((resolve,reject)=>{
  const probe=createServer();
  probe.once('error',error=>reject(Error(error.code==='EADDRINUSE'?'Port '+value+' is occupied. Stop the older auction servers, then restart.':'Cannot open local port '+value+': '+error.code)));
  probe.listen(Number(value),'0.0.0.0',()=>probe.close(resolve));
 });
}
try{
 if(Number(port)===Number(frontendPort))throw Error('Frontend and backend must use different ports. Use DEV_FRONTEND_PORT=3000 and DEV_BACKEND_PORT=4000.');
 await ensureFree(port);await ensureFree(frontendPort);
}
catch(error){console.error(error.message);process.exit(1);}
let backend;
try {backend={runtime:source,environment:source+'/.env'};}
catch(error){console.error('Cannot prepare local auction services:',error.message);process.exit(1);}
const children=[
 spawn(process.execPath,['--trace-warnings','--watch','--env-file-if-exists='+backend.environment,'src/server.js'],{cwd:backend.runtime,env:{...process.env,PORT:port,HOST:process.env.DEV_BACKEND_HOST || '0.0.0.0',NODE_ENV:'development',COOKIE_SECURE:'false'},stdio:'inherit'}),
 spawn(process.execPath,['--trace-warnings',require.resolve('next/dist/bin/next'),'dev','--webpack','--hostname','0.0.0.0','--port',frontendPort],{cwd:root,env:{...process.env,BACKEND_URL:'http://127.0.0.1:'+port},stdio:'inherit'}),
];
console.log('Frontend: http://localhost:'+frontendPort+' · Backend: http://localhost:'+port);
let stopping=false;
function stop(code=0) {
 if(stopping)return;stopping=true;process.exitCode=code;
 for(const child of children)if(child.exitCode===null)child.kill('SIGTERM');
}
for(const child of children) {
 child.on('error',error=>{console.error('Could not start development service:',error.code);stop(1);});
 child.on('exit',(code,signal)=>{if(!stopping){console.error('A development service stopped. Stop old frontend/backend processes before restarting.');stop(code || (signal?1:0));}});
}
process.on('SIGINT',()=>stop());
process.on('SIGTERM',()=>stop());
