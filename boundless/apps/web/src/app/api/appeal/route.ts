import { createLimiter, validateAppeal } from '@/lib/appeal';
import { handleIntake } from '@/lib/intake';

export const runtime = 'nodejs';
const allow = createLimiter(5, 60 * 60 * 1000);

/** Blacklist appeals go to the bot API (/v1/appeals) and are answered in the staff panel. */
export const POST = (request: Request) => handleIntake(request, {
  path: '/v1/appeals', allow,
  parse: (raw) => {
    const input = { userId: String(raw.userId ?? ''), serverId: String(raw.serverId ?? ''), reason: String(raw.reason ?? '') };
    const errors = validateAppeal(input);
    if (Object.keys(errors).length > 0) return { ok: false, fields: errors as Record<string, true> };
    return { ok: true, payload: { userId: input.userId.trim(), serverId: input.serverId.trim() || null, reason: input.reason.trim() } };
  },
  embed: (p) => ({ title: 'Blacklist appeal', description: String(p.reason ?? ''), fields: [{ name: 'User ID', value: String(p.userId), inline: true }, { name: 'Server ID', value: String(p.serverId ?? 'none'), inline: true }] }),
});
