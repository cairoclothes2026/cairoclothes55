import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { PasswordRecovery } from '@/components/PasswordRecovery';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { recoveryCookie, recoveryFormId, recoverySession } from '@/lib/recovery-session';
import { isAuthRateLimit } from '@/lib/auth-feedback';

export default async function ResetPassword({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ auth?: string | string[] }>;
}) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  if (locale !== 'ar' && locale !== 'en') notFound();

  // A failed exchange must never reuse a marker from another open recovery tab.
  const marker = query.auth === undefined ? (await cookies()).get(recoveryCookie)?.value : undefined;
  let formId: string | undefined;
  let limited = query.auth === 'limited';
  if (marker) {
    try {
      const { auth } = await createSupabaseServerClient();
      const { data: { user }, error } = await auth.getUser();
      if (error) throw error;
      if (user && (await recoverySession(auth, user.id)) === marker) {
        formId = await recoveryFormId(marker);
      }
    } catch (error) {
      limited = isAuthRateLimit(error);
    }
  }
  return <PasswordRecovery locale={locale} formId={formId} mode={formId ? 'reset' : limited ? 'limited' : 'invalid'} />;
}
