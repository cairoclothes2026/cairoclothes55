const reducedMotion = '(prefers-reduced-motion: reduce)';

// Only animate changes made by a person, never restoration from sessionStorage.
// Replacing a selection or changing the motion setting cancels this pulse.
export function pulseComparisonCount(count: HTMLSpanElement) {
  const reduce = window.matchMedia(reducedMotion);
  if (reduce.matches || !count.animate) return;
  const pulse = count.animate([
    { transform: 'scale(1)' }, { transform: 'scale(1.09)', offset: .38 }, { transform: 'scale(1)' },
  ], { duration: 200, easing: 'ease-out' });
  const clear = () => {
    reduce.removeEventListener('change', clear);
    pulse.cancel();
  };
  reduce.addEventListener('change', clear);
  pulse.onfinish = clear;
  return clear;
}

export function pulseHeart(button: HTMLButtonElement) {
  if (window.matchMedia(reducedMotion).matches) return;
  const heart = button.querySelector('svg');
  heart?.animate?.([
    { transform: 'scale(1)' }, { transform: 'scale(1.16)', offset: .4 }, { transform: 'scale(1)' },
  ], { duration: 240, easing: 'ease-out' });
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
  const start = photo.top + photo.height / 2 > 0 ? photo : button.getBoundingClientRect();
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
  const flight = thumb.animate([
    { transform: 'translate(0,0) scale(.88)', opacity: .95 },
    { transform: `translate(${dx * .48}px,${dy * .42 - 16}px) scale(.8)`, opacity: .9 },
    { transform: `translate(${dx}px,${dy}px) scale(.28)`, opacity: 0 },
  ], { duration: 380, easing: 'cubic-bezier(.25,.45,.35,1)' });
  const clear = () => {
    reduce.removeEventListener('change', clear);
    flight.cancel();
    thumb.remove();
  };
  reduce.addEventListener('change', clear);
  flight.onfinish = clear;
  return clear;
}
