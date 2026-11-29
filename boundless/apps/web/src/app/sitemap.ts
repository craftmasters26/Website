import type { MetadataRoute } from 'next';
import { docsSitemapEntries } from '@/lib/docs/model';
import { sitemapEntries } from '@/lib/seo';

export default function sitemap(): MetadataRoute.Sitemap {
  return [...sitemapEntries(), ...docsSitemapEntries()].map(({ url, changeFrequency, priority, alternates }) => ({ url, changeFrequency, priority, alternates }));
}
