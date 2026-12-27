'use client';

import { useEffect, useState } from 'react';
import { isAuthRateLimit } from './auth-feedback';

// Local retry hint only. The provider remains authoritative and may require
// a longer wait. Never persist the address, credentials or a user identifier.
export function useAuthCooldown(locale: 'ar' | 'en') {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!seconds) return;
    const timer = setTimeout(() => setSeconds(value => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);
  return {
    waiting: seconds > 0,
    label: locale === 'ar' ? `حاول بعد ${seconds} ث` : `Try again in ${seconds}s`,
    onFailure(reason: unknown) {
      if (isAuthRateLimit(reason)) setSeconds(30);
    },
    onEmailSent() { setSeconds(60); },
  };
}
