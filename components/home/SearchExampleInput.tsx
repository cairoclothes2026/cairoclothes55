import { useEffect, useRef, useState } from 'react';
import { t, type Locale } from '@/lib/catalog';

const examples = {
  ar: ['قميص', 'سويت شيرت', 'بنطلون', 'جاكت'],
  en: ['Shirt', 'Sweatshirt', 'Trousers', 'Jacket'],
};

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
  const [focused, setFocused] = useState(false);
  const [example, setExample] = useState<string | null>(null);
  const idle = !disabled && !focused && !value;

  useEffect(() => {
    const input = inputRef.current;
    if (!idle || !input) return;
    const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');
    let visible = false;
    let timer: number;

    function restart() {
      window.clearTimeout(timer);
      setExample(null);
      if (!visible || document.hidden || !motion.matches) return;

      const words = examples[locale];
      let index = 0;
      let length = 0;
      let erasing = false;
      function tick() {
        const word = words[index];
        length += erasing ? -1 : 1;
        setExample(word.slice(0, length));

        let delay = erasing ? 80 : 135;
        if (length === word.length) {
          erasing = true;
          delay = 1100;
        } else if (length === 0) {
          erasing = false;
          index = (index + 1) % words.length;
          delay = 300;
        }
        timer = window.setTimeout(tick, delay);
      }
      timer = window.setTimeout(tick, 450);
    }

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      restart();
    });
    observer.observe(input);
    motion.addEventListener('change', restart);
    document.addEventListener('visibilitychange', restart);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      motion.removeEventListener('change', restart);
      document.removeEventListener('visibilitychange', restart);
    };
  }, [idle, locale]);

  const prompt = t(locale, 'ابحث عن قطعة أو محل...', 'Search pieces or stores…');
  return <input ref={inputRef} id={id} type="search" value={value} disabled={disabled}
    aria-label={t(locale, 'ابحث عن قطعة أو محل', 'Search for a piece or a store')}
    aria-describedby={describedBy} enterKeyHint="search" autoComplete="off"
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    onChange={event => onChange(event.target.value)} placeholder={idle ? example ?? prompt : prompt} />;
}
