import { useEffect, useRef, useState } from 'react';
import { t, type Locale } from '@/lib/catalog';

const examples = {
  ar: ['قميص', 'سويت شيرت', 'بنطلون', 'جاكيت'],
  en: ['Shirt', 'Sweatshirt', 'Trousers', 'Jacket'],
};

// Measure prefixes within the full, shaped text; splitting Arabic into spans breaks its joins.
function animateExample(span: HTMLSpanElement, word: string, rtl: boolean) {
  const text = document.createTextNode(word + '...');
  span.replaceChildren(text);
  const bounds = span.getBoundingClientRect();
  const range = document.createRange();
  range.setStart(text, 0);
  const stops = [100];
  for (let i = 1; i < text.length; i++) {
    range.setEnd(text, i);
    const prefix = range.getBoundingClientRect();
    const remaining = rtl ? prefix.left - bounds.left : bounds.right - prefix.right;
    stops.push(Math.min(stops[i - 1], Math.max(0, remaining / (bounds.width || 1) * 100)));
  }
  stops.push(0);

  const writeMs = 140;
  const eraseMs = 100;
  const holdMs = 1100;
  const eraseStart = text.length * writeMs + holdMs;
  const duration = eraseStart + text.length * eraseMs;
  function frame(hidden: number, time: number): Keyframe {
    const clipPath = rtl ? `inset(-0.3em 0 -0.3em ${hidden}%)` : `inset(-0.3em ${hidden}% -0.3em 0)`;
    return { offset: time / duration, clipPath };
  }

  const keys = stops.map((hidden, i) => frame(hidden, i * writeMs));
  for (let i = text.length; i >= 0; i--) {
    keys.push(frame(stops[i], eraseStart + (text.length - i) * eraseMs));
  }
  return span.animate(keys, { duration, delay: 300, easing: 'linear', fill: 'both' });
}

type Props = {
  id: string;
  locale: Locale;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  describedBy?: string;
};

export function SearchExampleInput({ id, locale, value, onChange, disabled, describedBy }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const exampleRef = useRef<HTMLSpanElement>(null);
  const [focused, setFocused] = useState(false);
  const idle = !disabled && !focused && !value;

  useEffect(() => {
    const input = inputRef.current;
    const span = exampleRef.current;
    const parent = input?.parentElement;
    if (!idle || !input || !span || !parent || !span.animate || !window.IntersectionObserver) return;
    const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');
    let visible = false;
    let animation: Animation | undefined;
    const words = examples[locale];

    const play = (index: number) => {
      animation?.cancel();
      parent.dataset.animating = '';
      animation = animateExample(span, words[index], locale === 'ar');
      animation.onfinish = () => play((index + 1) % words.length);
    };
    const stop = () => {
      if (animation) {
        animation.onfinish = null;
        animation.cancel();
        animation = undefined;
      }
      delete parent.dataset.animating;
    };
    const sync = () => {
      if (!visible || document.hidden || !motion.matches) stop();
      else if (!animation) play(0);
    };

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(input);
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      stop();
      observer.disconnect();
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [idle, locale]);

  const prompt = t(locale, 'ابحث عن قطعة أو محل...', 'Search pieces or stores…');
  return (
    <span className="cc-query-input">
      <input ref={inputRef} id={id} type="search" value={value} disabled={disabled}
        aria-label={t(locale, 'ابحث عن قطعة أو محل', 'Search for a piece or a store')}
        aria-describedby={describedBy} enterKeyHint="search" autoComplete="off"
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        onChange={event => onChange(event.target.value)} placeholder={prompt} />
      <span ref={exampleRef} className="cc-query-example" aria-hidden="true" />
    </span>
  );
}
