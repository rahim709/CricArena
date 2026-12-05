// Browsers calculate Sec-Fetch-Site from the public URL, before proxy rewrites.
export function trustedOrigin(request:Request) {
  const value=request.headers.get('origin');
  if(!value)return request.headers.get('sec-fetch-site')!=='cross-site';
  let origin;try{origin=new URL(value);}catch{return false;}
  if(!['http:','https:'].includes(origin.protocol)||origin.origin!==value)return false;
  const configured=(process.env.ADMIN_ALLOWED_ORIGINS || '').split(',').map(item=>item.trim()).filter(Boolean);
  if(configured.includes(value))return true;
  if(request.headers.get('sec-fetch-site')==='cross-site')return false;
  if(request.headers.get('sec-fetch-site')==='same-origin')return true;
  if(value===new URL(request.url).origin)return true;
  // Host retains the browser-facing authority when the internal URL is rewritten.
  return origin.host===request.headers.get('host');
}
