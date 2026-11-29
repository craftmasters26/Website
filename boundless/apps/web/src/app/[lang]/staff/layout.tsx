import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { PageBody } from '@/components/marketing/Page';
import { loadStaffPage } from '@/lib/staff/server';

export const metadata: Metadata = { title: 'Staff', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const TABS = [['', 'Appeals'], ['reports', 'Reports'], ['sources', 'Social sources'], ['announcements', 'Announcements']] as const;

export default async function StaffLayout({ children, params }: { children: ReactNode; params: Promise<{ lang: string }> }) {
  const { base } = await loadStaffPage((await params).lang);
  return (
    <>
      <header className="mx-auto max-w-page px-5 pb-6 pt-12"><h1 className="text-step-3">Staff</h1><p className="mt-2 text-muted">Internal tools. English only. Every action is recorded with your Discord id.</p>
        <nav aria-label="Staff sections" className="mt-6 flex flex-wrap gap-2">{TABS.map(([slug, label]) => (<a key={label} href={slug ? `${base}/${slug}` : base} className="rounded-control border border-line px-4 py-2 hover:bg-surface-2">{label}</a>))}</nav></header>
      <PageBody>{children}</PageBody>
    </>
  );
}
