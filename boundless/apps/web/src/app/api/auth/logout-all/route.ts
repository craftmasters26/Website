import * as h from '@/lib/api/handlers';
import { run } from '@/lib/api/run';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const POST = (req: Request) => run((d) => h.authLogoutAll(d, req));
