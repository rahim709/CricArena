import {readFile,writeFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,join} from 'node:path';

export async function disableBackendApiToken(directory) {
  const server=join(directory,'src/server.js');
  const source=await readFile(server,'utf8');
  const next=source.replace(/token:\s*process\.env\.BACKEND_API_TOKEN\s*,\s*/g,'');
  if(next.includes('process.env.BACKEND_API_TOKEN'))throw Error('Unexpected backend token configuration. No source changes were made.');
  if(next!==source)await writeFile(server,next);
  for(const name of ['.env.example','.env.production.example']) {
    const path=join(directory,name);
    try {
      const content=await readFile(path,'utf8');
      const updated=content.split('\n').filter(line=>!/^BACKEND_API_TOKEN=/.test(line)&&!/^# (Set the matching server-to-server secret|Generate a long random secret)/.test(line)).join('\n');
      if(updated!==content)await writeFile(path,updated);
    } catch(error) {if(error.code!=='ENOENT')throw error;}
  }
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const frontend=fileURLToPath(new URL('../',import.meta.url));
  let backend=fileURLToPath(new URL('../../CricArena-Backend/',import.meta.url));
  try {await stat(join(backend,'package.json'));}catch{backend=join(frontend,'backend');}
  try {
    await disableBackendApiToken(backend);
    console.log('Backend API token requirement disabled. Admin sessions and permissions remain required. Restart/redeploy the backend.');
  } catch(error) {console.error('Backend configuration was not completed:',error.code || error.message);process.exitCode=1;}
}
