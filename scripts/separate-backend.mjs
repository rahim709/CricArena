import {rename,stat,cp,rm,mkdtemp} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const source=fileURLToPath(new URL('../backend',import.meta.url));
const target=fileURLToPath(new URL('../../CricArena-Backend',import.meta.url));
try {
  if(!(await stat(source)).isDirectory())throw Error('Backend source is not a directory.');
  try {await stat(target);throw Error('CricArena-Backend already exists. Refusing to overwrite it.');}
  catch(error) {if(error.code!=='ENOENT')throw error;}
  if(process.argv.includes('--check'))console.log('Ready to move backend to '+target+' with its Git history and environment files.');
  else {
    try {await rename(source,target);}
    catch(error) {
      if(error.code!=='EXDEV')throw error;
      // Cross-filesystem moves require a complete copy before removing the source.
      const staging=await mkdtemp(join(dirname(target),'.CricArena-Backend-'));
      try {
        const copy=join(staging,'backend');
        await cp(source,copy,{recursive:true,errorOnExist:true,force:false,preserveTimestamps:true,verbatimSymlinks:true});
        await rename(copy,target);
        await rm(source,{recursive:true});
      } finally {await rm(staging,{recursive:true,force:true});}
    }
    console.log('Backend moved to '+target+'. Git history, environment files and dependencies were preserved.');
    console.log('You can still run npm run dev:all from the CricArena frontend folder.');
  }
} catch(error) {
  console.error('Backend move could not complete:',error.code || error.message);
  process.exitCode=1;
}
