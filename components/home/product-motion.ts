const reducedMotion = '(prefers-reduced-motion: reduce)';
const pulses = new WeakMap<HTMLButtonElement, () => void>();

export function stopHeart(button: HTMLButtonElement) {
  pulses.get(button)?.();
}

export function pulseHeart(button: HTMLButtonElement) {
  stopHeart(button);
  const reduce = window.matchMedia(reducedMotion);
  if (reduce.matches || !button.isConnected) return;
  const heart = button.querySelector('svg');
  if (!heart?.animate) return;
  const pulse = heart.animate([
    { transform: 'scale(1)' },
    { transform: 'scale(1.04,.93)', offset: .18 },
    { transform: 'scale(1.13,1.17)', offset: .48 },
    { transform: 'scale(.99,.98)', offset: .82 },
    { transform: 'scale(1)' },
  ], { duration: 240, easing: 'ease-out' });
  const clear = () => {
    if (pulses.get(button) !== clear) return;
    pulses.delete(button);
    reduce.removeEventListener('change', clear);
    pulse.cancel();
  };
  pulses.set(button, clear);
  reduce.addEventListener('change', clear);
  pulse.onfinish = pulse.oncancel = clear;
}

// Run after the selection commits so the first addition has a real target.
// Draw the decoded image once without issuing a second photo request.
export function flyToComparison(button: HTMLButtonElement) {
  const reduce = window.matchMedia(reducedMotion);
  if (reduce.matches || !button.isConnected || button.getAttribute('aria-pressed') !== 'true') return;
  const image = button.closest('.cc-card')?.querySelector<HTMLImageElement>('.cc-card-media img:not([data-cc-waiting])');
  const count = button.closest('.cc-home')?.querySelector('.cc-compare-count');
  if (!count || !image?.complete || !image.naturalWidth || !image.naturalHeight) return;

  const thumb = document.createElement('canvas');
  if (!thumb.animate) return;
  const ctx = thumb.getContext('2d');
  if (!ctx) return;
  thumb.width = thumb.height = 96;
  const size = Math.min(image.naturalWidth, image.naturalHeight);
  ctx.drawImage(image, (image.naturalWidth - size) / 2, (image.naturalHeight - size) / 2, size, size, 0, 0, 96, 96);
  const photo = image.getBoundingClientRect();
  const center = photo.top + photo.height / 2;
  const start = center > 0 && center < window.innerHeight ? photo : button.getBoundingClientRect();
  const end = count.getBoundingClientRect();
  const x = start.left + start.width / 2;
  const y = start.top + start.height / 2;
  const dx = end.left + end.width / 2 - x;
  const dy = end.top + end.height / 2 - y;
  thumb.className = 'cc-compare-thumb';
  thumb.setAttribute('aria-hidden', 'true');
  thumb.style.left = x - 24 + 'px';
  thumb.style.top = y - 24 + 'px';
  document.body.append(thumb);
  // Sample a shallow arc toward the middle of the viewport. The compositor
  // runs the whole flight without frame callbacks or further layout reads.
  const bend = Math.min(32, Math.hypot(dx, dy) * .14);
  const side = x < window.innerWidth / 2 ? 1 : -1;
  const path = Array.from({ length: 9 }, (_, index) => {
    const t = index / 8;
    const lift = 4 * t * (1 - t) * bend;
    return {
      transform: `translate(${dx * t + side * lift * .6}px,${dy * t - lift}px) scale(${.88 - .6 * t * t})`,
      opacity: Math.min(.95, (1 - t) * 3),
    };
  });
  const flight = thumb.animate(path, { duration: 380, easing: 'cubic-bezier(.25,.45,.35,1)' });
  const clear = () => {
    reduce.removeEventListener('change', clear);
    flight.cancel();
    thumb.remove();
  };
  reduce.addEventListener('change', clear);
  flight.onfinish = clear;
  flight.oncancel = clear;
  return clear;
}
