import { createLimiter } from '@/lib/appeal';
import { handleIntake } from '@/lib/intake';
import { validateReport } from '@/lib/report';

export const runtime = 'nodejs';
const allow = createLimiter(5, 60 * 60 * 1000);

/** Reports (a user, a server, a bug) go to the bot API (/v1/reports) and are handled in the staff panel. */
export const POST = (request: Request) => handleIntake(request, {
  path: '/v1/reports', allow,
  parse: (raw) => {
    const input = { kind: String(raw.kind ?? ''), targetId: String(raw.targetId ?? ''), reason: String(raw.reason ?? ''), contact: String(raw.contact ?? '') };
    const errors = validateReport(input);
    if (Object.keys(errors).length > 0) return { ok: false, fields: errors as Record<string, true> };
    return { ok: true, payload: { kind: input.kind, targetId: input.targetId.trim() || null, reason: input.reason.trim(), contact: input.contact.trim() || null } };
  },
  embed: (p) => ({ title: 'Report', description: String(p.reason ?? ''), fields: [{ name: 'Kind', value: String(p.kind), inline: true }, { name: 'Target ID', value: String(p.targetId ?? 'none'), inline: true }, { name: 'Contact', value: String(p.contact ?? 'none given'), inline: true }] }),
});
