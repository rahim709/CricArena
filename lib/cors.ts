import { trustedOrigin } from './request-origin.ts';
// Public feeds can be read across origins; credentials are limited to this site.
export function corsResponse(request:Request, response:Response) {
  const origin = request.headers.get('origin');
  response.headers.set('Access-Control-Allow-Origin', origin || '*');
  if (origin && trustedOrigin(request)) response.headers.set('Access-Control-Allow-Credentials', 'true');
  response.headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  response.headers.set('Access-Control-Allow-Headers', request.headers.get('access-control-request-headers') || 'Content-Type, Authorization');
  response.headers.set('Access-Control-Expose-Headers', 'Content-Disposition');
  response.headers.set('Access-Control-Max-Age', '600');
  response.headers.set('Vary', 'Origin, Access-Control-Request-Headers');
  return response;
}
export function preflight(request:Request) { return corsResponse(request, new Response(null, { status: 204 })); }
