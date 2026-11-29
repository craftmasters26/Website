import * as h from '@/lib/api/handlers';
import { run } from '@/lib/api/run';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
import type { GuildParams } from '@/lib/api/run';
export const GET = async (req: Request, ctx: GuildParams) => { const { id } = await ctx.params; return run((d) => h.guildConfig(d, req, id)); };
