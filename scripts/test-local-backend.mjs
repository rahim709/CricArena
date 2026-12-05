import {spawnSync} from 'node:child_process';
import {backendSource} from './prepare-local-backend.mjs';
const result=spawnSync('npm',['test'],{cwd:await backendSource(),stdio:'inherit'});
process.exitCode=result.status || (result.error?1:0);
