import {availableSocketConfig} from '../../../../lib/socket-config';
export const dynamic='force-dynamic';
export function GET(request:Request) {return availableSocketConfig(request);}
