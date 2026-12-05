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
  const documentation=join(directory,'README.md');
  try {
    const content=await readFile(documentation,'utf8');
    let updated=content;
    updated=updated.replace("Keep `BACKEND_API_TOKEN` identical in backend `.env` and Next.js `.env.local`; this protects the server-to-server connection in addition to the admin session.","The deployed server does not require a shared API token. The frontend needs only BACKEND_URL; admin sessions remain mandatory for protected endpoints.");
    updated=updated.replace("All routes except `/health` also require the configured server-to-server token, if set. The Next.js proxy supplies it; the browser never sees it.","No shared API token is required by the deployed server. Admin sessions still protect private state, exports and mutations.");
    updated=updated.replace(", even when the server token is configured","");
    updated=updated.replace(" It still uses the configured server-to-server token through the Next.js proxy."," It is available through the Next.js proxy without a shared API token.");
    if(updated!==content)await writeFile(documentation,updated);
  } catch(error) {if(error.code!=='ENOENT')throw error;}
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
