import './admin-refresh.test.mjs';
import './shutdown.test.mjs';
import './admin-bootstrap.test.mjs';
import './public-sale.test.mjs';
import './image-upload.test.mjs';
import './publication-save.test.mjs';
import './auction-socket.test.mjs';
import './bid-sync.test.mjs';
import './bid-draft.test.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { GET, POST } from '../app/api/auction/[[...path]]/route.ts';
import { loadAuction, sendAction } from '../lib/api.ts';
const context = path => ({ params: Promise.resolve({ path }) });

test('proxy routes actions through BACKEND_URL without requiring an API token', async t => {
  const originalFetch = globalThis.fetch, originalURL = process.env.BACKEND_URL, originalToken = process.env.BACKEND_API_TOKEN;
  t.after(() => { globalThis.fetch = originalFetch; if (originalURL === undefined) delete process.env.BACKEND_URL; else process.env.BACKEND_URL = originalURL; if (originalToken === undefined) delete process.env.BACKEND_API_TOKEN; else process.env.BACKEND_API_TOKEN = originalToken; });
  process.env.BACKEND_URL = 'http://private-backend:4000'; process.env.BACKEND_API_TOKEN = 'private-test-token';
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'http://private-backend:4000/api/auction/actions');
    assert.equal(options.headers.Authorization, undefined);
    assert.equal(options.cache, 'no-store'); assert.deepEqual(JSON.parse(options.body), { version: 1, action: { type: 'undo' } });
    return Response.json({ version: 2, historyCount: 0 });
  };
  const response = await POST(new Request('http://frontend.local/api/auction/actions', { method: 'POST', headers: { Origin: 'http://frontend.local' }, body: JSON.stringify({ version: 1, action: { type: 'undo' } }) }), context(['actions']));
  assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store'); assert.equal(response.headers.get('authorization'), null);
  assert.deepEqual(await response.json(), { version: 2, historyCount: 0 });
});
test('proxy rejects cross-origin writes and permits same-origin writes', async t => {
  const original = globalThis.fetch; t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async () => Response.json({ ok: true });
  for (const origin of ['http://192.168.1.20:3000', 'https://auction.example.test', 'https://another.example.test']) {
    const response = await POST(new Request('http://internal-frontend:3000/api/auction/actions', { method: 'POST', headers: { Origin: origin }, body: '{}' }), context(['actions']));
    assert.equal(response.status, 403);
  }
  assert.equal((await POST(new Request('https://auction.example.test/api/auction/actions',{method:'POST',headers:{Origin:'https://auction.example.test'},body:'{}'}),context(['actions']))).status,200);
  assert.equal((await GET(new Request('http://frontend.local/api/auction/unknown'), context(['unknown']))).status, 404);
  assert.equal((await GET(new Request('http://frontend.local/api/auction/actions'), context(['actions']))).status, 404);
});
test('proxy preserves backend conflicts, downloads, and connection errors', async t => {
  const original = globalThis.fetch; t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async () => Response.json({ error: 'Newer version available.' }, { status: 409 });
  const conflict = await POST(new Request('http://frontend.local/api/auction/actions', { method: 'POST', body: '{}' }), context(['actions']));
  assert.equal(conflict.status, 409);
  globalThis.fetch = async () => new Response('csv-data', { headers: { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="report.csv"' } });
  const download = await GET(new Request('http://frontend.local/api/auction/report'), context(['report']));
  assert.match(download.headers.get('content-disposition'), /attachment/); assert.equal(await download.text(), 'csv-data');
  globalThis.fetch = async () => { throw Error('unreachable'); };
  const unavailable = await GET(new Request('http://frontend.local/api/auction'), context([])); assert.equal(unavailable.status, 503);
});
test('frontend client reads API data and transmits versioned actions', async t => {
  const original = globalThis.fetch; t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async (url, options) => {
    if (options.method === 'POST') { assert.equal(url, '/api/auction/actions'); assert.deepEqual(JSON.parse(options.body), { version: 4, action: { type: 'sell' } }); return Response.json({ version: 5 }); }
    assert.equal(url, '/api/auction'); assert.equal(options.cache, 'no-store'); return Response.json({ version: 4 });
  };
  assert.deepEqual(await loadAuction(), { version: 4 }); assert.deepEqual(await sendAction(4, { type: 'sell' }), { version: 5 });
});
test('frontend client exposes actionable API errors and conflict status', async t => {
  const original = globalThis.fetch; t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async () => Response.json({ error: 'Auction changed on another device.' }, { status: 409 });
  await assert.rejects(sendAction(1, { type: 'sell' }), e => e.status === 409 && /another device/.test(e.message));
});

test('auth proxy forwards session cookies and login Set-Cookie without exposing server credentials', async t => {
  const { POST: login, GET: session } = await import('../app/api/auth/[...path]/route.ts');
  const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
  globalThis.fetch=async(url,options)=>{
    if(url.endsWith('/login'))return new Response(JSON.stringify({admin:{username:'admin'}}),{headers:{'Content-Type':'application/json','Set-Cookie':'cricarena_session=test-cookie; HttpOnly; SameSite=Lax; Path=/'}});
    assert.equal(options.headers.Cookie,'cricarena_session=test-cookie');return Response.json({admin:{username:'admin'}});
  };
  const response=await login(new Request('http://frontend.local/api/auth/login',{method:'POST',body:JSON.stringify({username:'admin',password:'test-only'})}),context(['login']));
  assert.match(response.headers.get('set-cookie'),/HttpOnly/);
  const current=await session(new Request('http://frontend.local/api/auth/session',{headers:{cookie:'cricarena_session=test-cookie'}}),context(['session']));
  assert.equal((await current.json()).admin.username,'admin');
});

test('both API families answer preflight without contacting the backend', async t => {
  const { OPTIONS: auction } = await import('../app/api/auction/[[...path]]/route.ts');
  const { OPTIONS: auth } = await import('../app/api/auth/[...path]/route.ts');
  const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});globalThis.fetch=async()=>{throw Error('Must not call backend for preflight');};
  for (const handler of [auction, auth]) {
    const response=await handler(new Request('http://internal.local/api/auth/login',{method:'OPTIONS',headers:{Origin:'https://phone.example.test','Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type, x-request-id'}}),context(['login']));
    assert.equal(response.status,204);assert.equal(response.headers.get('access-control-allow-origin'),'https://phone.example.test');assert.match(response.headers.get('access-control-allow-headers'),/x-request-id/);assert.equal(response.headers.get('access-control-allow-credentials'),null);
  }
});

test('public auction endpoint is proxied and readable without an admin session', async t => {
  const {loadPublicAuction}=await import('../lib/api.ts');
  const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
  globalThis.fetch=async(url,options)=>{
    assert.ok(url.endsWith('/api/auction/public'));assert.equal(options.method===undefined||options.method==='GET',true);
    return Response.json({publication:{status:'LIVE'},currentBid:1200,teams:[]});
  };
  assert.equal((await loadPublicAuction()).currentBid,1200);
  const response=await GET(new Request('http://frontend.local/api/auction/public'),context(['public']));assert.equal(response.status,200);
  assert.equal((await response.json()).publication.status,'LIVE');
});

test('player photo proxy preserves image bytes and caching without exposing backend credentials',async t=>{
  const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
  globalThis.fetch=async url=>{assert.ok(url.endsWith('/api/auction/photos/spl_49'));return new Response('photo-bytes',{headers:{'Content-Type':'image/jpeg','Cache-Control':'public, max-age=3600','X-Content-Type-Options':'nosniff'}});};
  const response=await GET(new Request('http://frontend.local/api/auction/photos/spl_49'),context(['photos','spl_49']));
  assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'image/jpeg');assert.equal(response.headers.get('cache-control'),'public, max-age=3600');assert.equal(await response.text(),'photo-bytes');
});
test('photo proxy streams bytes without waiting for the full image and preserves its revision',async t=>{
 const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
 let controller;
 globalThis.fetch=async url=>{
  assert.ok(url.endsWith('/api/auction/photos/p1?v=new'));
  return new Response(new ReadableStream({start(value){controller=value;}}),{headers:{'Content-Type':'image/webp','Cache-Control':'public, max-age=3600'}});
 };
 const response=await GET(new Request('http://frontend.local/api/auction/photos/p1?v=new'),context(['photos','p1']));
 assert.equal(response.status,200);
 controller.enqueue(new TextEncoder().encode('image'));controller.close();
 assert.equal(await response.text(),'image');
});

test('photo edit client and proxy preserve multipart boundaries and image bytes',async t=>{
  const {editPlayerWithPhoto}=await import('../lib/api.ts');
  const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
  const image=new File([new Uint8Array([255,216,255,224])],'photo.jpeg',{type:'image/jpeg'});
  globalThis.fetch=async(url,options)=>{
    assert.equal(url,'/api/auction/player-edit');assert.equal(options.body instanceof FormData,true);assert.equal(options.headers,undefined);
    assert.equal(options.body.get('version'),'7');assert.equal(options.body.get('image').name,'photo.jpeg');return Response.json({version:8});
  };
  assert.equal((await editPlayerWithPhoto(7,'spl_49',{name:'Bowler',category:'Bowler',basePrice:900},image)).version,8);
  const form=new FormData();form.set('image',image);form.set('id','spl_49');form.set('version','7');
  globalThis.fetch=async(url,options)=>{
    assert.ok(url.endsWith('/api/auction/player-edit'));assert.match(options.headers['Content-Type'],/^multipart\/form-data; boundary=/);
    const parsed=await new Request('http://backend.local',{method:'POST',headers:{'Content-Type':options.headers['Content-Type']},body:options.body}).formData();
    assert.equal(parsed.get('image').size,4);assert.equal(parsed.get('id'),'spl_49');return Response.json({version:8});
  };
  const response=await POST(new Request('http://frontend.local/api/auction/player-edit',{method:'POST',body:form}),context(['player-edit']));assert.equal(response.status,200);
});

test('proxy rejects oversized streamed bodies before forwarding',async t=>{
 const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});let calls=0;
 globalThis.fetch=async()=>{calls++;return Response.json({});};
 const result=await POST(new Request('http://frontend.local/api/auction/actions',{method:'POST',body:'x'.repeat(2_000_001)}),context(['actions']));
 assert.equal(result.status,413);assert.equal(calls,0);
});
test('proxy forwards team logo multipart uploads and public image reads',async t=>{
 const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
 const form=new FormData();form.set('id','t1');form.set('version','0');form.set('image',new Blob(['photo'],{type:'image/jpeg'}),'logo.jpeg');
 globalThis.fetch=async(url,options)=>{
  assert.match(url,/team-logo$/);assert.match(options.headers['Content-Type'],/^multipart\/form-data; boundary=/);
  const body=await new Request(url,{method:'POST',headers:{'content-type':options.headers['Content-Type']},body:options.body}).formData();
  assert.equal(body.get('id'),'t1');assert.equal(await body.get('image').text(),'photo');return Response.json({version:1});
 };
 assert.equal((await POST(new Request('http://frontend.local/api/auction/team-logo',{method:'POST',body:form}),context(['team-logo']))).status,200);
 globalThis.fetch=async()=>new Response('image',{headers:{'content-type':'image/jpeg','cache-control':'public, max-age=3600'}});
 const response=await GET(new Request('http://frontend.local/api/auction/team-logos/t1-aaaaaaaaaaaaaaaa.jpeg'),context(['team-logos','t1-aaaaaaaaaaaaaaaa.jpeg']));
 assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/3600/);
});

test('proxy accepts browser same-origin requests after internal URL rewrites',async t=>{
 const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});let calls=0;
 globalThis.fetch=async()=>{calls++;return Response.json({ok:true});};
 for(const headers of [
  {origin:'https://auction.example.test','sec-fetch-site':'same-origin'},
  {origin:'http://192.168.1.20:3000',host:'192.168.1.20:3000'},
  {origin:'https://auction.example.test',host:'auction.example.test'},
 ]) {
  const response=await POST(new Request('http://internal:3000/api/auction/actions',{method:'POST',headers,body:'{}'}),context(['actions']));
  assert.equal(response.status,200);assert.equal(response.headers.get('access-control-allow-credentials'),'true');
 }
 assert.equal(calls,3);
 const blocked=await POST(new Request('http://internal:3000/api/auction/actions',{method:'POST',headers:{origin:'https://attacker.test',host:'auction.example.test','sec-fetch-site':'cross-site'},body:'{}'}),context(['actions']));
 assert.equal(blocked.status,403);assert.equal(calls,3);
});
test('explicitly configured frontend origins receive credentialed CORS',async t=>{
 const previous=process.env.ADMIN_ALLOWED_ORIGINS,original=globalThis.fetch;
 t.after(()=>{globalThis.fetch=original;if(previous===undefined)delete process.env.ADMIN_ALLOWED_ORIGINS;else process.env.ADMIN_ALLOWED_ORIGINS=previous;});
 process.env.ADMIN_ALLOWED_ORIGINS='https://frontend.example.test';
 globalThis.fetch=async()=>Response.json({ok:true});
 const response=await POST(new Request('https://api.example.test/api/auction/actions',{method:'POST',headers:{origin:'https://frontend.example.test','sec-fetch-site':'cross-site'},body:'{}'}),context(['actions']));
 assert.equal(response.status,200);assert.equal(response.headers.get('access-control-allow-credentials'),'true');
});

test('proxy retries transient read failures and gateway errors once',async t=>{
 const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});let calls=0;
 globalThis.fetch=async(_url,options)=>{
  calls++;assert.equal(options.method,'GET');assert.ok(options.signal instanceof AbortSignal);
  if(calls===1)throw Object.assign(Error('Socket closed'),{cause:{code:'UND_ERR_SOCKET'}});
  return Response.json({version:3});
 };
 assert.deepEqual(await (await GET(new Request('http://frontend.local/api/auction'),context([]))).json(),{version:3});
 assert.equal(calls,2);calls=0;
 globalThis.fetch=async()=>{calls++;return calls===1?new Response('Waking up',{status:503}):Response.json({version:4});};
 assert.equal((await GET(new Request('http://frontend.local/api/auction'),context([]))).status,200);assert.equal(calls,2);
});
test('proxy never retries ambiguous writes or explicit conflicts',async t=>{
 const original=globalThis.fetch,log=console.error;t.after(()=>{globalThis.fetch=original;console.error=log;});console.error=()=>{};
 let calls=0;globalThis.fetch=async()=>{calls++;throw Error('Connection lost after send');};
 const response=await POST(new Request('http://frontend.local/api/auction/actions',{method:'POST',body:'{}'}),context(['actions']));
 assert.equal(response.status,503);assert.equal(calls,1);assert.match((await response.json()).error,/check whether it was saved/);
 calls=0;globalThis.fetch=async()=>{calls++;return Response.json({error:'Conflict'},{status:409});};
 assert.equal((await POST(new Request('http://frontend.local/api/auction/actions',{method:'POST',body:'{}'}),context(['actions']))).status,409);assert.equal(calls,1);
});
test('Vercel deployments report missing backend configuration without calling localhost',async t=>{
 const previous={VERCEL:process.env.VERCEL,BACKEND_URL:process.env.BACKEND_URL},original=globalThis.fetch;
 t.after(()=>{globalThis.fetch=original;for(const [key,value] of Object.entries(previous))if(value===undefined)delete process.env[key];else process.env[key]=value;});
 process.env.VERCEL='1';delete process.env.BACKEND_URL;let calls=0;
 globalThis.fetch=async()=>{calls++;throw Error('Must not use localhost');};
 const result=await GET(new Request('https://website.test/api/auction'),context([]));
 assert.equal(result.status,503);assert.match((await result.json()).error,/BACKEND_URL/);assert.equal(calls,0);
});
test('frontend reports upstream non-JSON failures with the HTTP status',async t=>{
 const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
 globalThis.fetch=async()=>new Response('<html>Service unavailable</html>',{status:503});
 await assert.rejects(loadAuction(),e=>e.status===503&&/temporarily unavailable/.test(e.message));
});
