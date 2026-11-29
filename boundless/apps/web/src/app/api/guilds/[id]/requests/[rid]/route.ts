import * as h from '@/lib/api/handlers';
import { run } from '@/lib/api/run';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = async (req: Request, ctx: { params: Promise<{ id: string; rid: string }> }) => { const { id, rid } = await ctx.params; return run((d) => h.requestGet(d, req, id, rid)); };
