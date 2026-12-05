import {readFile,writeFile,copyFile} from 'node:fs/promises';
import {join} from 'node:path';
export async function enableShutdown(directory){
 const file=join(directory,'src/server.js'),source=await readFile(file,'utf8');
 const old="for (const signal of ['SIGTERM','SIGINT']) process.on(signal, () => server.close(async () => { await runtime.close(); process.exit(0); }));";
 if(!source.includes(old)&&!source.includes('installShutdown(server,runtime)'))throw Error('Unrecognized backend shutdown layout.');
 await copyFile(new URL('./backend-shutdown.js',import.meta.url),join(directory,'src/shutdown.js'));
 if(source.includes(old))await writeFile(file,"import {installShutdown} from './shutdown.js';\n"+source.replace(old,'installShutdown(server,runtime);'));
}
