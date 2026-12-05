import { proxyBackend } from '../../../../lib/backend-proxy.ts';
export const GET = proxyBackend;
export const POST = proxyBackend;
export const OPTIONS = proxyBackend;
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const maxDuration = 90;
