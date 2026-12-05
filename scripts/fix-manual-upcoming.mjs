import {readFile,writeFile,copyFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join,resolve} from 'node:path';

export async function fixManualUpcoming(directory) {
  const file=join(directory,'src/actions.js'),source=await readFile(file,'utf8');
  const original="    case 'setPublication': state.publication = validatePublication(action.publication); break;";
  if(!source.includes('A manual return to Upcoming must not reuse an expired automatic start.')) {
    if(!source.includes(original))throw Error('Unexpected publication action layout; no changes made.');
    const replacement=`    case 'setPublication': {
      const publication=validatePublication(action.publication);
      // A manual return to Upcoming must not reuse an expired automatic start.
      if(state.publication.status!=='UPCOMING' && publication.status==='UPCOMING' && publication.startsAt && Date.parse(publication.startsAt)<=Date.now())publication.startsAt=null;
      state.publication=publication;break;
    }`;
    await writeFile(file,source.replace(original,replacement));
  }
  await copyFile(fileURLToPath(new URL('./manual-upcoming.test.js',import.meta.url)),join(directory,'tests/manual-upcoming.test.js'));
  const suite=join(directory,'tests/all.js'),tests=await readFile(suite,'utf8');
  if(!tests.includes("'./manual-upcoming.test.js'"))await writeFile(suite,tests+"\nimport './manual-upcoming.test.js';\n");
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  let directory=fileURLToPath(new URL('../../CricArena-Backend/',import.meta.url));
  try {await stat(join(directory,'package.json'));}catch{directory=fileURLToPath(new URL('../backend/',import.meta.url));}
  await fixManualUpcoming(directory);
  console.log('Manual Upcoming status fix applied. Restart/redeploy the backend.');
}
