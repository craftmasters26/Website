import * as h from '@/lib/api/handlers';
import { run } from '@/lib/api/run';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
/** The signed-in person's servers: those with Boundless and those it can be added to. */
export const GET = (req: Request) => run((d) => h.guildsList(d, req));
