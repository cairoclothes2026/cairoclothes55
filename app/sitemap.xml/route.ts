import { sitemapResponse } from '@/lib/sitemap';

export const dynamic = 'force-dynamic';

export async function GET() {
  return sitemapResponse();
}
