import {enableWebSocket} from './enable-websocket.mjs';
import {enableBidBatching} from './enable-bid-batching.mjs';
import {enableLiveControls} from './enable-live-controls.mjs';
import {enableScheduledLive} from './enable-scheduled-live.mjs';
import {disableBackendApiToken} from './configure-backend.mjs';
import {spawnSync} from 'node:child_process';
import {existsSync,copyFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const frontend=fileURLToPath(new URL('../',import.meta.url));
const sibling=fileURLToPath(new URL('../../CricArena-Backend/',import.meta.url));
const backend=existsSync(join(sibling,'package.json'))?sibling:join(frontend,'backend');
const repositories=[
 {directory:frontend,url:'https://github.com/rahim709/CricArena.git'},
 {directory:backend,url:'https://github.com/rahim709/CricArena-Backend.git'},
];
function git(directory,args,{capture=false,allowFailure=false}={}) {
 const result=spawnSync('git',args,{cwd:directory,stdio:capture?'pipe':'inherit',encoding:'utf8'});
 if(result.error)throw result.error;
 if(result.status!==0&&!allowFailure)throw Error('Git command failed. Check the message above and your GitHub authentication.');
 return {status:result.status,output:capture?(result.stdout || '').trim():''};
}
try {
 if(!existsSync(join(backend,'package.json')))throw Error('Backend folder was not found.');
 if(process.argv.includes('--check')) {
  for(const repository of repositories)console.log(repository.directory+' → '+repository.url);
 } else {
  await disableBackendApiToken(backend);
  await enableScheduledLive(backend);
  await enableLiveControls(backend);
  await enableBidBatching(backend);
  await enableWebSocket(backend);
  copyFileSync(join(frontend,'scripts/backend.gitignore'),join(backend,'.gitignore'));
  copyFileSync(join(frontend,'scripts/backend.production.env.example'),join(backend,'.env.production.example'));
  for(const {directory,url} of repositories) {
   if(git(directory,['rev-parse','--git-dir'],{capture:true,allowFailure:true}).status!==0)git(directory,['init']);
   const remote=git(directory,['remote','get-url','origin'],{capture:true,allowFailure:true}).output;
   if(remote && remote.replace(/\.git$/,'')!==url.replace(/\.git$/,''))throw Error('Origin points to a different repository in '+directory+'. Review it before publishing.');
   if(!remote)git(directory,['remote','add','origin',url]);
   git(directory,['add','.']);
   if(git(directory,['diff','--cached','--quiet'],{capture:true,allowFailure:true}).status===1)git(directory,['commit','-m','Prepare CricArena for deployment']);
   git(directory,['branch','-M','main']);
   git(directory,['push','-u','origin','main']);
  }
  console.log('Both repositories pushed successfully.');
 }
} catch(error) {console.error(error.message);process.exitCode=1;}
