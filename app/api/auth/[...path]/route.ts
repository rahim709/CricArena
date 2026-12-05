import { proxyBackend } from '../../../../lib/backend-proxy.ts';
import type { RouteContext } from '../../../../lib/types.ts';
const handler = (request:Request, context:RouteContext) => proxyBackend(request, context, 'auth');
export const GET = handler;
export const POST = handler;
export const OPTIONS = handler;
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const maxDuration = 90;
