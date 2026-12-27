import type { FormEvent } from 'react';

// React's pending state may not have painted yet when another submit arrives.
// Scope the lock to the actual form so unrelated panels still work.
const pending = new WeakSet<HTMLFormElement>();

export async function submitOnce(
  event: FormEvent<HTMLFormElement>,
  save: (event: FormEvent<HTMLFormElement>) => Promise<void>,
) {
  event.preventDefault();
  const form = event.currentTarget;
  if (pending.has(form)) return;
  pending.add(form);
  try {
    await save(event);
  } finally {
    pending.delete(form);
  }
}

// Report cross-field errors at the input, with the same native UI used for
// required fields. Don't leave a stale constraint if the other field changes.
export function reportFieldError(form: HTMLFormElement, selector: string, message: string) {
  const control = form.querySelector<HTMLInputElement | HTMLSelectElement>(selector);
  if (!control || !control.isConnected || control.disabled) return;
  control.focus();
  control.setCustomValidity(message);
  control.reportValidity();
  control.setCustomValidity('');
}
