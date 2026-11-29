import { cache } from 'react';
import { notFound, redirect } from 'next/navigation';
import { getPageSession } from '../auth/server';
import type { Locale } from '../i18n';
import { localeFrom } from '../page';
import { pagePath } from '../site';
import { createStaffApi, type StaffApi } from './api';
import { isStaffUser } from './ids';

export interface StaffPage { locale: Locale; actor: string; csrf: string; api: StaffApi; base: string }

/** One gate for every staff page: signed in, and on the allow-list. Anyone else gets the ordinary 404 page. Cached per request. */
export const loadStaffPage = cache(async (lang: string): Promise<StaffPage> => {
  const locale = await localeFrom(Promise.resolve({ lang }));
  const base = pagePath(locale, 'staff');
  const s = await getPageSession();
  if (!s) return redirect(`/api/auth/login?returnTo=${encodeURIComponent(base)}`);
  if (!isStaffUser(s.session.userId)) return notFound();
  return { locale, actor: s.session.userId, csrf: s.session.csrf, api: createStaffApi(), base };
});
