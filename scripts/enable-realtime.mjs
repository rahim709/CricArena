// Compatibility command: the supported real-time transport is now WebSocket.
import {enableWebSocket} from './enable-websocket.mjs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
export const enableRealtime=enableWebSocket;
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
 const {spawnSync}=await import('node:child_process');
 const result=spawnSync(process.execPath,[fileURLToPath(new URL('./enable-websocket.mjs',import.meta.url))],{stdio:'inherit'});
 process.exitCode=result.status || (result.error?1:0);
}
