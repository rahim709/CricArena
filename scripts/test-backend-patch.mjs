import {spawnSync} from 'node:child_process';
import {prepareLocalBackend} from './prepare-local-backend.mjs';
try {
 const {runtime}=await prepareLocalBackend();
 const result=spawnSync(process.execPath,['tests/all.js'],{cwd:runtime,stdio:'inherit'});
 process.exitCode=result.status || (result.error?1:0);
} catch(error) {console.error(error.message);process.exitCode=1;}
