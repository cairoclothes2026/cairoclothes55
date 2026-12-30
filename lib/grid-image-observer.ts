// Grid thumbnails use the same viewport and margin, even across successive pages.
const pending = new Map<Element, () => void>();
let observer: IntersectionObserver | undefined;

function stopWatching(image: Element) {
  pending.delete(image);
  observer?.unobserve(image);
  if (!pending.size) {
    observer?.disconnect();
    observer = undefined;
  }
}

export function watchGridImage(image: Element, onVisible: () => void) {
  if (typeof IntersectionObserver === 'undefined') {
    const timer = setTimeout(onVisible, 0);
    return () => clearTimeout(timer);
  }
  observer ??= new IntersectionObserver((entries, active) => {
    if (active !== observer) return;
    for (const { target, isIntersecting } of entries) {
      const reveal = pending.get(target);
      if (!isIntersecting || !reveal) continue;
      stopWatching(target);
      reveal();
    }
  }, { rootMargin: '360px 0px' });
  pending.set(image, onVisible);
  observer.observe(image);
  return () => {
    if (pending.get(image) === onVisible) stopWatching(image);
  };
}
