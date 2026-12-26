'use client';

import { MapPin } from 'lucide-react';
import type { Area, Locale } from '@/lib/catalog';
import './area-select.css';

type Props = {
  id: string;
  className: string;
  locale: Locale;
  areas: Area[];
  value: string;
  onChange: (area: string) => void;
};

export function AreaSelect({ id, className, locale, areas, value, onChange }: Props) {
  const ar = locale === 'ar';
  return (
    <div className={`cc-area ${className}`}>
      <MapPin size={16} aria-hidden="true" />
      <select id={id} value={value} onChange={event => onChange(event.currentTarget.value)}
        aria-label={ar ? 'المكان المحدد أو منطقة البحث' : 'Detected place or search area'}>
        <option value="all">{ar ? 'كل القاهرة' : 'All Cairo'}</option>
        {areas.map(area => <option key={area.id} value={area.id}>{area[locale]}</option>)}
      </select>
    </div>
  );
}
