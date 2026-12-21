'use client';
import { usePathname } from 'next/navigation';
import { ErrorState, Button } from '@/components/ui/primitives';
import { getDict, isLocale } from '@/lib/i18n';

export default function DashboardError({ reset }: { error: Error; reset: () => void }) {
  const lang = usePathname().split('/')[1] ?? 'en';
  const t = getDict(isLocale(lang) ? lang : 'en');
  return <div className="mx-auto max-w-page px-4 py-16 sm:px-6"><ErrorState title={t.dash.unavailable} body="" action={<Button variant="primary" onClick={reset}>{t.dash.retry}</Button>} /></div>;
}
