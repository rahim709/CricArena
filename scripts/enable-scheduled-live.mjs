import {readFile,writeFile,copyFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join,resolve} from 'node:path';

export async function enableScheduledLive(directory) {
  const file=join(directory,'src/mongo-store.js');
  const source=await readFile(file,'utf8');
  if(!source.includes("action: 'scheduledLive'")) {
    const original="  async read() { return this.transaction(session => this.load(session)); }";
    if(!source.includes(original))throw Error('Unexpected Mongo store layout; no changes made.');
    const replacement=`  async read() {
    return this.transaction(async session => {
      const document=await this.load(session);
      const publication=document.state.publication;
      const now=new Date();
      // Polling requests also wake serverless deployments; no in-memory timer is needed.
      if(publication.status!=='UPCOMING' || !publication.startsAt || Date.parse(publication.startsAt)>now.getTime())return document;
      const nextPublication={...publication,status:'LIVE'};
      const version=document.version+1;
      const result=await this.db.collection('auctions').updateOne({_id:'main',version:document.version},{$set:{publication:nextPublication,version,future:[],updatedAt:now}},{session});
      if(!result.matchedCount)throw conflict();
      await this.db.collection('auction_events').insertOne({version,adminId:null,username:'system',action: 'scheduledLive',createdAt:now},{session});
      return {...document,version,future:[],state:{...document.state,publication:nextPublication}};
    });
  }`;
    await writeFile(file,source.replace(original,replacement));
  }
  await copyFile(fileURLToPath(new URL('./scheduled-live.test.js',import.meta.url)),join(directory,'tests/scheduled-live.test.js'));
  const suite=join(directory,'tests/all.js'),tests=await readFile(suite,'utf8');
  if(!tests.includes("'./scheduled-live.test.js'"))await writeFile(suite,tests+"\nimport './scheduled-live.test.js';\n");
  const documentation=join(directory,'README.md'),text=await readFile(documentation,'utf8');
  if(!text.includes('## Automatic scheduled start'))await writeFile(documentation,text+"\n## Automatic scheduled start\n\nAn Upcoming auction with a scheduled start automatically becomes Live on the first public or admin read at or after that time. The change is saved atomically in MongoDB and audited as scheduledLive. Viewer polling runs every 12 seconds, so no admin needs to be signed in. Live and Complete auctions are not restarted. A missing or future schedule leaves the auction Upcoming. Serverless deployments need a request to execute the transition; if nobody is viewing, it happens on the next visit.\n");
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const frontend=fileURLToPath(new URL('../',import.meta.url));
  let backend=fileURLToPath(new URL('../../CricArena-Backend/',import.meta.url));
  try{await stat(join(backend,'package.json'));}catch{backend=join(frontend,'backend');}
  try{await enableScheduledLive(backend);console.log('Automatic scheduled start enabled. Restart/redeploy the backend.');}
  catch(error){console.error('Could not apply scheduled-start update:',error.code || error.message);process.exitCode=1;}
}
