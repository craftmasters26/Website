import { run } from '@/lib/api/run';
import { createStaffApi } from '@/lib/staff/api';
import { staffAction } from '@/lib/staff/actions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Staff panel actions (decide an appeal, resolve a report, re-enable a source, publish or end an announcement). POST only. */
export const POST = async (req: Request, ctx: { params: Promise<{ path: string[] }> }) => {
  const { path } = await ctx.params;
  return run((d) => staffAction(d, createStaffApi(), req, path));
};
