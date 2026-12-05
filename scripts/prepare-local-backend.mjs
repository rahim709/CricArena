import {cp,mkdir,readdir,rm,symlink,stat} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {join,resolve,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {enableWebSocket} from './enable-websocket.mjs';
const require=createRequire(import.meta.url);

export async function backendSource() {
  const root=fileURLToPath(new URL('../',import.meta.url));
  const sibling=fileURLToPath(new URL('../../CricArena-Backend/',import.meta.url));
  try{await stat(join(sibling,'package.json'));return sibling;}catch{return join(root,'backend');}
}
export async function prepareLocalBackend({source,runtime}={}) {
  const root=fileURLToPath(new URL('../',import.meta.url));
  source ||=await backendSource();
  runtime ||=join(tmpdir(),'cricarena-backend-'+createHash('sha256').update(root).digest('hex').slice(0,12));
  if(resolve(runtime)===resolve(source))throw Error('The generated runtime must be separate from backend source.');
  await mkdir(runtime,{recursive:true});
  for(const name of ['src','scripts','tests','assets']) {
    await rm(join(runtime,name),{recursive:true,force:true});
    await cp(join(source,name),join(runtime,name),{recursive:true});
  }
  for(const name of ['package.json','package-lock.json','README.md','.env.example']) {
    try {await cp(join(source,name),join(runtime,name));}catch(error){if(error.code!=='ENOENT')throw error;}
  }
  await enableWebSocket(runtime);
  // Link installed dependencies without copying credentials or modifying the source repo.
  await rm(join(runtime,'node_modules'),{recursive:true,force:true});
  await mkdir(join(runtime,'node_modules'),{recursive:true});
  const dependencies=join(source,'node_modules');
  try {
    for(const name of await readdir(dependencies)) {
      if(name.startsWith('.') || name==='ws')continue;
      await symlink(join(dependencies,name),join(runtime,'node_modules',name),'dir');
    }
  } catch(error) {if(error.code==='ENOENT')throw Error('Install backend dependencies with npm install in CricArena-Backend first.');throw error;}
  let ws;
  try{ws=dirname(require.resolve('ws/package.json'));}
  catch{throw Error('Install frontend dependencies with npm install to get WebSocket support.');}
  await symlink(ws,join(runtime,'node_modules/ws'),'dir');
  const environment=join(source,'.env');
  return {source,runtime,environment};
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {const result=await prepareLocalBackend();console.log('Matching local backend prepared at '+result.runtime+'. No secrets copied.');}
  catch(error){console.error(error.message);process.exitCode=1;}
}
