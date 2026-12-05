export function socketConfig(request:Request,base=process.env.BACKEND_URL || 'http://127.0.0.1:4000') {
  try {
    const target=new URL(base.trim());
    if(!['http:','https:'].includes(target.protocol) || target.username || target.password)throw Error('Invalid backend URL');
    const browser=new URL(request.url);
    if(['localhost','127.0.0.1','[::1]'].includes(target.hostname)) {
      const host=request.headers.get('host');
      const publicHost=host?new URL(browser.protocol+'//'+host).hostname:browser.hostname;
      if(!['localhost','127.0.0.1','[::1]'].includes(publicHost))target.hostname=publicHost;
    }
    target.protocol=target.protocol==='https:'?'wss:':'ws:';
    target.pathname=target.pathname.replace(/\/$/,'')+'/api/auction/socket';
    target.search='';target.hash='';
    return Response.json({url:target.toString()},{headers:{'Cache-Control':'no-store'}});
  } catch {return Response.json({error:'Configure a valid BACKEND_URL for the auction service.'},{status:503});}
}

// Verify the running service, rather than assuming a newer frontend means a newer backend.
export async function availableSocketConfig(request:Request,base=process.env.BACKEND_URL || 'http://127.0.0.1:4000',fetcher:typeof fetch=fetch) {
  const config=socketConfig(request,base);
  if(!config.ok)return config;
  try {
    const target=new URL(base.trim());
    target.pathname=target.pathname.replace(/\/$/,'')+'/api/auction/capabilities';
    target.search='';target.hash='';
    const response=await fetcher(target.toString(),{cache:'no-store',signal:AbortSignal.timeout(5000)});
    const capabilities:unknown=response.ok?await response.json():null;
    if(!capabilities || typeof capabilities!=='object' || !('websocket' in capabilities) || capabilities.websocket!==true) {
      return Response.json({error:'The running backend does not support live sockets. Update and restart CricArena-Backend, then restart the frontend.',retryAfter:30},{status:503,headers:{'Cache-Control':'no-store','Retry-After':'30'}});
    }
    return config;
  } catch {
    return Response.json({error:'The auction backend is starting or unavailable.',retryAfter:5},{status:503,headers:{'Cache-Control':'no-store','Retry-After':'5'}});
  }
}
