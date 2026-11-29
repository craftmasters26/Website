import * as h from '@/lib/api/handlers';
import { run } from '@/lib/api/run';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = async (req: Request, ctx: { params: Promise<{ id: string; resource: string }> }) => { const { id, resource } = await ctx.params; return run((d) => h.guildResource(d, req, id, resource)); };
