import {readFile,writeFile,copyFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
export async function enableFastReads(directory){
 const file=join(directory,'src/mongo-store.js');let source=await readFile(file,'utf8');
 const suite=join(directory,'tests/all.js'),tests=await readFile(suite,'utf8');
 await copyFile(fileURLToPath(new URL('./fast-reads.test.js',import.meta.url)),join(directory,'tests/fast-reads.test.js'));
 if(!tests.includes("'./fast-reads.test.js'"))await writeFile(suite,tests+"\nimport './fast-reads.test.js';\n");
 if(!source.includes('async load(session, publicOnly=false')){
 const start=source.indexOf('  async load(session) {'),end=source.indexOf('    const order =',start);
 if(start<0 || end<0)throw Error('Unrecognized store load layout');
 source=source.slice(0,start)+`  async load(session, publicOnly=false) {
    const metaOptions={...(session?{session}:{}),...(publicOnly?{projection:{history:0,future:0}}:{})};
    const rowOptions={...(session?{session}:{}),projection:{_id:0}};
    const queries=[
      ()=>this.db.collection('auctions').findOne({_id:'main'},metaOptions),
      ()=>this.db.collection('players').find({},rowOptions).toArray(),
      ()=>this.db.collection('teams').find({},rowOptions).toArray(),
    ];
    // The MongoDB driver forbids parallel operations within one transaction.
    const [meta,players,teams]=session
      ? [await queries[0](),await queries[1](),await queries[2]()]
      : await Promise.all(queries.map(query=>query()));
    if(!meta)throw Error('Auction has not been initialized. Run npm run db:seed.');
`+source.slice(end);
 source=source.replace('history: meta.history,','history: meta.history || [],');
 source=source.replace('  async read() {\n    return this.transaction(async session => {\n      const document=await this.load(session);',`  async read(publicOnly=false) {
    const current=await this.load(undefined,publicOnly);
    const publication=current.state.publication;
    if(publication.status!=='UPCOMING' || !publication.startsAt || Date.parse(publication.startsAt)>Date.now())return current;
    return this.transaction(async session => {
      const document=await this.load(session,publicOnly);`);
 source=source.replace('  async sync(collectionName,','  async readPublic() {return this.read(true);}\n  async sync(collectionName,');
 await writeFile(file,source);
 }
 const apiFile=join(directory,'src/api.js'),api=await readFile(apiFile,'utf8');
 await writeFile(apiFile,api.replace('publicSnapshot(await store.read())','publicSnapshot(await (store.readPublic?store.readPublic():store.read()))'));
 const sockets=join(directory,'src/auction-websocket.js'),hub=await readFile(sockets,'utf8');
 await writeFile(sockets,hub.replace('publicSnapshot(await this.store.read())','publicSnapshot(await (this.store.readPublic?this.store.readPublic():this.store.read()))'));
}
