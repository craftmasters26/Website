import type { MetadataRoute } from 'next';
import { BASE_PATH } from '@/lib/basePath';
import { SITE_URL } from '@/lib/site';

export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: '*', allow: '/', disallow: [`${BASE_PATH}/api/`, `${BASE_PATH}/design`, `${BASE_PATH}/*/dashboard`, `${BASE_PATH}/*/staff`] }], sitemap: `${SITE_URL}${BASE_PATH}/sitemap.xml`, host: SITE_URL };
}
