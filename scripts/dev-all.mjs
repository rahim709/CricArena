import {existsSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const root=fileURLToPath(new URL('../',import.meta.url));
const siblingBackend=fileURLToPath(new URL('../../CricArena-Backend/',import.meta.url));
const backend=existsSync(siblingBackend+'package.json')?siblingBackend:root+'backend';
const children=[
 spawn(process.execPath,['--watch','--env-file-if-exists=.env','src/server.js'],{cwd:backend,stdio:'inherit'}),
 spawn(process.execPath,[require.resolve('next/dist/bin/next'),'dev','--webpack','--hostname','0.0.0.0'],{cwd:root,stdio:'inherit'}),
];
let stopping=false;
function stop(code=0) {
 if(stopping)return;stopping=true;process.exitCode=code;
 for(const child of children)if(child.exitCode===null)child.kill('SIGTERM');
}
for(const child of children) {
 child.on('error',error=>{console.error('Could not start development service:',error.code);stop(1);});
 child.on('exit',(code,signal)=>{if(!stopping){console.error('A development service stopped. Shutting down both services.');stop(code || (signal?1:0));}});
}
process.on('SIGINT',()=>stop());
process.on('SIGTERM',()=>stop());
