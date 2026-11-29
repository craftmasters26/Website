import type { Metadata } from 'next';
import { BASE_PATH } from '@/lib/basePath';
import type { ReactNode } from 'react';
import { RootShell } from '@/components/RootShell';

export const metadata: Metadata = { title: 'Boundless design system', robots: { index: false, follow: false }, icons: { icon: `${BASE_PATH}/favicon.svg` } };

export default function DesignLayout({ children }: { children: ReactNode }) {
  return <RootShell lang="en">{children}</RootShell>;
}
