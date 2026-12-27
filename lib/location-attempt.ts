// A → B → A must invalidate the first A even if the device callback cannot be cancelled.
export function locationAttempt() {
  let serial = 0;
  let pending: AbortController | undefined;
  function cancel() {
    serial++;
    pending?.abort();
    pending = undefined;
  }
  return { cancel, begin(storeId: string) {
    cancel();
    const number = serial;
    pending = new AbortController();
    return { signal: pending.signal, current: (id: string = storeId) => number === serial && id === storeId };
  }};
}
