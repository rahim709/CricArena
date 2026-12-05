import {toError} from './types.ts';
import type {RouteContext} from './types.ts';
import { trustedOrigin } from './request-origin.ts';
import { corsResponse, preflight } from './cors.ts';
// Imported by server route handlers only; secrets never reach client components.
export async function proxyBackend(request:Request, context:RouteContext, family:'auction'|'auth' = 'auction') {
  if (request.method === 'OPTIONS') return preflight(request);
  if(request.method==='POST' && !trustedOrigin(request)) return Response.json({error:'Cross-origin changes are not allowed.'},{status:403});
  const respond = (response:Response) => corsResponse(request, response);
  const { path = [] } = await context.params;
  const suffix = path.join('/');
  const valid = family === 'auth'
    ? (request.method === 'GET' && suffix === 'session') || (request.method === 'POST' && ['login','logout'].includes(suffix))
    : (request.method === 'GET' && (['','public','backup','report'].includes(suffix) || /^photos\/[a-zA-Z0-9_-]+$/.test(suffix) || /^team-logos\/[a-zA-Z0-9_-]+-[a-f0-9]{16}\.(png|jpeg|webp)$/.test(suffix))) || (request.method === 'POST' && ['actions','player-edit','team-logo'].includes(suffix));
  if (!valid) return respond(Response.json({ error: 'Endpoint not found.' }, { status: 404 }));
  try {
    const imageEdit = family === 'auction' && ['player-edit','team-logo'].includes(suffix);
    const imageRead=family==='auction' && (suffix.startsWith('photos/') || suffix.startsWith('team-logos/'));
    const headers:Record<string,string> = { 'Content-Type': imageEdit ? (request.headers.get('content-type') || '') : 'application/json' };
    if (request.headers.has('cookie')) headers.Cookie = request.headers.get('cookie')!;
    const base = (process.env.BACKEND_URL?.trim() || 'http://127.0.0.1:4000').replace(/\/$/, '');
    const target=new URL(base);
    if(!['http:','https:'].includes(target.protocol))return respond(Response.json({error:'The backend URL is not configured correctly.'},{status:503}));
    if(process.env.VERCEL && (!process.env.BACKEND_URL?.trim() || ['localhost','127.0.0.1','[::1]'].includes(target.hostname)))return respond(Response.json({error:'Set BACKEND_URL to your deployed backend URL in the frontend environment.'},{status:503}));
    let body:BodyInit|undefined;
    if (request.method === 'POST') {
      const maxBytes=imageEdit ? 16*1024*1024 : family==='auth' ? 4096 : 2_000_000;
      const chunks:Buffer[]=[];let size=0;
      if(request.body) {
        const reader=request.body.getReader();
        try {
          while(true) {
            const {done,value}=await reader.read();if(done)break;
            size+=value.byteLength;
            if(size>maxBytes){await reader.cancel();return respond(Response.json({error:'Request is too large.'},{status:413}));}
            chunks.push(Buffer.from(value));
          }
        } finally {reader.releaseLock();}
      }
      body=imageEdit ? Buffer.concat(chunks) : Buffer.concat(chunks).toString('utf8');
    }
    let upstream:Response|undefined, responseBody:ArrayBuffer|undefined;
    const attempts=request.method==='GET'?2:1;
    for(let attempt=0;attempt<attempts;attempt++) {
      try {
        upstream=await fetch(`${base}/api/${family}${suffix ? `/${suffix}` : ''}${imageRead?new URL(request.url).search:''}`, {method:request.method,headers,body,cache:'no-store',signal:AbortSignal.timeout(imageEdit?60000:imageRead?30000:request.method==='GET'?10000:45000)});
        if(attempt+1<attempts && [502,503,504].includes(upstream.status)) {await upstream.body?.cancel();continue;}
        if(imageRead && upstream.ok)break;
        responseBody=await upstream.arrayBuffer();
        break;
      } catch(error) {
        if(attempt+1===attempts)throw error;
      }
    }
    if(!upstream || (!responseBody && !(imageRead && upstream.ok)))throw Error('No backend response.');
    const responseHeaders = new Headers({ 'Cache-Control': 'no-store' });
    for (const key of ['content-type','content-disposition','set-cookie','x-content-type-options','content-security-policy']) if (upstream.headers.has(key)) responseHeaders.set(key, upstream.headers.get(key)!);
    if ((suffix.startsWith('photos/') || suffix.startsWith('team-logos/')) && upstream.ok && upstream.headers.has('cache-control')) responseHeaders.set('Cache-Control',upstream.headers.get('cache-control')!);
    return respond(new Response(imageRead && upstream.ok?upstream.body:responseBody, { status: upstream.status, headers: responseHeaders }));
  } catch(cause) {
    const error=toError(cause);
    console.error('Auction backend request failed:',(error.cause && typeof error.cause==='object' && 'code' in error.cause ? error.cause.code : error.name) || 'NetworkError',request.method,family);
    const message=request.method==='POST'
      ? 'Could not confirm the action with the server. Refresh the auction to check whether it was saved before trying again.'
      : 'The auction server is temporarily unavailable. Reconnecting—please try again shortly.';
    return respond(Response.json({error:message},{status:503,headers:{'Retry-After':'3'}}));
  }
}
