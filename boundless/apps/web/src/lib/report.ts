export const REPORT_KINDS = ['user', 'server', 'bug', 'other'] as const;
export interface ReportInput { kind: string; targetId: string; reason: string; contact: string }
export type ReportErrors = Partial<Record<'kind' | 'targetId' | 'reason' | 'contact', true>>;

/** Shared by the form (instant feedback) and the API route (the real check). The bot API checks again. */
export function validateReport(i: ReportInput): ReportErrors {
  const e: ReportErrors = {};
  if (!(REPORT_KINDS as readonly string[]).includes(i.kind)) e.kind = true;
  if (i.targetId.trim() !== '' && !/^\d{17,20}$/.test(i.targetId.trim())) e.targetId = true;
  const r = i.reason.trim();
  if (r.length < 10 || r.length > 2000) e.reason = true;
  if (i.contact.trim().length > 200) e.contact = true;
  return e;
}
