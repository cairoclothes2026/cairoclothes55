import { notFound } from 'next/navigation';
import { LegalDocumentPage } from '@/components/LegalDocumentPage';
import { LEGAL_DOCUMENTS, legalUrl } from '@/lib/legal';
import { localizedAlternates } from '@/lib/site-seo';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  const doc = LEGAL_DOCUMENTS['merchant-agreement'];
  return {
    title: doc.title[locale],
    description: doc.intro[locale],
    alternates: localizedAlternates(locale, legalUrl(locale, 'merchant-agreement')),
  };
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  return <LegalDocumentPage locale={locale} documentId="merchant-agreement" />;
}
