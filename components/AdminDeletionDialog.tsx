'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { Locale } from '@/lib/catalog';

type Props = {
  locale: Locale;
  names: string[];
  kind: 'shopper' | 'store';
  includesOwner?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export function AdminDeletionDialog({ locale, names, kind, includesOwner, onCancel, onConfirm }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const warningId = useId();
  const [input, setInput] = useState('');
  const tx = (ar: string, en: string) => locale === 'ar' ? ar : en;
  const word = tx('حذف', 'DELETE');
  const confirmed = input.trim() === word;

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog ref={dialog} className="admin-deletion-dialog" aria-labelledby={titleId} aria-describedby={warningId}
      onCancel={(event) => { event.preventDefault(); onCancel(); }}>
      <form onSubmit={(event) => {
        event.preventDefault();
        if (confirmed) onConfirm();
      }}>
        <h2 id={titleId}>{tx('تفاصيل الحذف النهائي', 'Permanent deletion details')}</h2>
        <p>{tx('السجلات المحددة', 'Selected records')}</p>
        <ul>{names.map((name, index) => <li key={index}><bdi>{name}</bdi></li>)}</ul>
        <h3>{tx('ما سيُحذف', 'What will be deleted')}</h3>
        <ul>
          {kind === 'store' ? <>
            <li>{tx('المحلات المحددة وطلباتها ومنتجاتها وصورها وعضوياتها.', 'The selected stores, their applications, products, images, and memberships.')}</li>
            {includesOwner && <li>{tx('حساب المالك وبيانات دخوله لكل محل مرتبط بمالك. يتوقف الحذف إذا كان المالك يمتلك محلًا آخر.', 'The owner’s account and sign-in details for each store with an owner. Deletion is blocked if the owner has another store.')}</li>}
          </> : <>
            <li>{tx('حساب المتسوق في الموقع وبياناته ومفضلته.', 'The shopper’s site account, details, and favorites.')}</li>
            <li>{tx('جلسات الدخول وارتباط طرق تسجيل الدخول بهذا الحساب.', 'Sign-in sessions and login methods linked to this site account.')}</li>
          </>}
          {(kind === 'shopper' || includesOwner) && <li>{tx('تُحذف الإثباتات الجديدة المرتبطة بالحساب عند اكتمال الحذف، باستثناء الحد الأدنى المعزول لسبب موثّق قائم.', 'New evidence linked to the account is deleted when account deletion is complete, except for the minimum evidence set aside for a documented, ongoing reason.')}</li>}
        </ul>
        <h3>{tx('ما سيبقى', 'What will stay')}</h3>
        <ul>
          {(kind === 'shopper' || includesOwner) && <li>{tx('تظل سجلات الإصدارات السابقة معزولة ومقيّدة مؤقتًا حتى بعد حذف الحساب، لحين تحديد مدة الاحتفاظ بها.', 'Records from earlier versions remain isolated with restricted access after account deletion pending a retention decision.')}</li>}
          <li>{tx('المحلات والحسابات الأخرى خارج نطاق الحذف.', 'Other stores and accounts outside the deletion.')}</li>
          <li>{tx('حسابات Google وFacebook الأصلية خارج الموقع.', 'The original Google and Facebook accounts outside the site.')}</li>
        </ul>
        <p id={warningId}>{tx('لا يمكن استعادة السجل بعد هذا الحذف.', 'The deleted record cannot be restored.')}</p>
        <label>
          {tx(`اكتب «${word}» للتأكيد`, `Type ${word} to confirm`)}
          <input value={input} onChange={(event) => setInput(event.target.value)} autoComplete="off" spellCheck={false} dir="auto" />
        </label>
        <div className="admin-review-actions">
          <button className="outline-btn" type="button" onClick={onCancel}>{tx('إلغاء', 'Cancel')}</button>
          <button className="primary-btn admin-deletion-submit" type="submit" disabled={!confirmed}>
            {tx('تأكيد الحذف النهائي', 'Confirm permanent deletion')}
          </button>
        </div>
      </form>
    </dialog>
  );
}
