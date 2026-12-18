import { NextResponse, type NextRequest } from 'next/server';
import { recoveryCookie, recoveryPath, recoverySession } from '@/lib/recovery-session';
import { isAuthRateLimit } from '@/lib/auth-feedback';
import { SOCIAL_AUTH_PROVIDERS } from '@/lib/auth-providers';
import { createSupabaseServerClient } from '@/lib/supabase-server';

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const code = query.getAll('code').length === 1 && !query.has('error') && !query.has('error_code') ? query.get('code') : null;
  const requestedPath = query.getAll('next').length === 1 ? query.get('next') : null;
  const allowedPaths = new Set([
    '/ar/join-store', '/en/join-store', '/ar/admin', '/en/admin',
    '/ar/store-dashboard', '/en/store-dashboard', '/ar/account', '/en/account',
    '/ar/reset-password', '/en/reset-password',
    '/ar/auth/continue', '/en/auth/continue',
  ]);
  let safePath = '/ar/login';
  if (requestedPath?.startsWith('/') && !requestedPath.startsWith('//') && !requestedPath.includes('\\')) {
    try {
      const requested = new URL(requestedPath, request.nextUrl.origin);
      const isContinue = requested.pathname === '/ar/auth/continue' || requested.pathname === '/en/auth/continue';
      const validContinueParams = [...requested.searchParams.keys()].every((key) =>
        ['emailOtp', 'googleOtp', 'accountType', 'legalIntent'].includes(key) && requested.searchParams.getAll(key).length === 1,
      ) && !(requested.searchParams.has('emailOtp') && requested.searchParams.has('googleOtp'));
      const validAccountType = !requested.searchParams.has('accountType') || ['customer', 'merchant'].includes(requested.searchParams.get('accountType') ?? '');
      const validGoogleOtp = !requested.searchParams.has('googleOtp') || requested.searchParams.get('googleOtp') === '1';
      const otpProvider = requested.searchParams.get('emailOtp');
      const validOtpProvider = otpProvider === null || SOCIAL_AUTH_PROVIDERS.some((provider) => provider.id === otpProvider && provider.emailOtpOnSignupFor?.length);
      if (requested.origin === request.nextUrl.origin && allowedPaths.has(requested.pathname) && !requested.hash) {
        const intent = requested.searchParams.get('legalIntent');
        const validIntent = intent === null || /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(intent);
        if (isContinue && validContinueParams && validAccountType && validGoogleOtp && validOtpProvider && validIntent) {
          safePath = `${requested.pathname}${requested.search}`;
        } else if (!isContinue && !requested.search) {
          safePath = requested.pathname;
        }
      }
    } catch {
      // Fall back to the safe login page for malformed or external redirect targets.
    }
  }
  // External returns open in Arabic. Scope the recovery cookie to the final page.
  safePath = safePath.replace(/^\/en\//, '/ar/');
  const destination = new URL(safePath, request.nextUrl.origin);
  const redirect = () => NextResponse.redirect(destination, {
    headers: { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' },
  });

  try {
    if (code) {
      const supabase = await createSupabaseServerClient();
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) throw error;
      if (safePath !== recoveryPath) return redirect();
      if ('redirectType' in data && data.redirectType === 'recovery' && data.user && data.session) {
        const session = await recoverySession(supabase.auth, data.user.id, data.session.access_token);
        if (session) {
          const response = redirect();
          response.cookies.set(recoveryCookie, session, {
            httpOnly: true, secure: destination.protocol === 'https:', sameSite: 'lax',
            path: recoveryPath, maxAge: 600,
          });
          return response;
        }
      }
    }
  } catch (error) {
    if (isAuthRateLimit(error) && safePath === recoveryPath) {
      destination.searchParams.set('auth', 'limited');
      return redirect();
    }
  }

  destination.searchParams.set('auth', 'error');
  return redirect();
}
