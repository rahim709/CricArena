import type { NextConfig } from 'next';
import {networkInterfaces} from 'node:os';

function localDevHosts():string[] {
  if(process.env.NODE_ENV!=='development')return [];
  try {return Object.values(networkInterfaces()).flatMap(items=>items?.filter(item=>item.family==='IPv4').map(item=>item.address) || []);}
  catch {return [];}
}
const nextConfig:NextConfig = {
  // The dev server binds to all interfaces; allow this machine's loopback and LAN hosts.
  allowedDevOrigins:['localhost','127.0.0.1',...localDevHosts()],
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'" },
    ] }];
  },
};
export default nextConfig;
