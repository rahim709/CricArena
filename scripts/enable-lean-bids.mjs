import {readFile,writeFile,copyFile} from 'node:fs/promises';
import {join} from 'node:path';
export async function enableLeanBids(directory) {
  await copyFile(new URL('./lean-bids.test.js',import.meta.url),join(directory,'tests/lean-bids.test.js'));
  const suite=join(directory,'tests/all.js'),tests=await readFile(suite,'utf8');
  if(!tests.includes("'./lean-bids.test.js'"))await writeFile(suite,tests+"\nimport './lean-bids.test.js';\n");
  const file=join(directory,'src/mongo-store.js');
  const source=await readFile(file,'utf8');
  if(source.includes('const bidFields='))return;
  const marker='const updateDocument={$set:set};';
  if(!source.includes(marker))throw Error('Unrecognized Mongo store layout; lean bid patch was not applied.');
  await writeFile(file,source.replace(marker,`// Bid changes leave settings, ordering and undo history untouched.
      const bidFields={currentBid:next.state.currentBid,selectedTeamId:next.state.selectedTeamId,version:next.version,future:[],updatedAt:set.updatedAt};
      const updateDocument={$set:actor.actionType==='syncBid'?bidFields:set};`));
}
