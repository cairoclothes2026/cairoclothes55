import { notFound } from 'next/navigation';
import { legalUrl } from '@/lib/legal';
import { localizedAlternates } from '@/lib/site-seo';
import { DeletionRequest } from './DeletionRequest';
import styles from './guide.module.css';

type Props = { params: Promise<{ locale: string }> };

const title = { ar: 'كيفية حذف حسابك', en: 'How to delete your account' };
const support = 'cairoclothes2026@gmail.com';

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  return {
    title: title[locale],
    description: locale === 'ar'
      ? 'خطوات حذف حساب المتسوق أو التاجر في كايرو كلوثز، وطريقة طلب الحذف إذا تعذّر تسجيل الدخول.'
      : 'Delete a Cairo Clothes shopper or merchant account, or request help by email if you cannot sign in.',
    alternates: localizedAlternates(locale, `/${locale}/delete-account`),
  };
}

export default async function DeleteAccountGuide({ params }: Props) {
  const { locale } = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  const ar = locale === 'ar';
  const subject = ar ? 'طلب حذف حساب كايرو كلوثز' : 'Cairo Clothes account deletion request';

  return <main className="cc-legal-page" dir={ar ? 'rtl' : 'ltr'} lang={locale}>
    <article className={`cc-legal-document ${styles.guide}`}>
      <p className="cc-legal-eyebrow">CAIRO CLOTHES · {ar ? 'مساعدة الحساب' : 'ACCOUNT HELP'}</p>
      <h1>{title[locale]}</h1>
      <p className="cc-legal-intro">{ar
        ? 'فتح هذه الصفحة لا يحذف حسابك. يمكنك تأكيد الحذف من داخل حسابك أو طلب المساعدة بالبريد.'
        : 'Opening this page does not delete your account. You can confirm deletion in your account or ask for help by email.'}</p>
      <nav className="cc-legal-links" aria-label={ar ? 'خيارات الدخول والمساعدة' : 'Sign-in and support'}>
        <a href={`/${locale}/login`}>{ar ? 'تسجيل الدخول' : 'Sign in'}</a>
        <a href="#deletion-help">{ar ? 'تعذّر عليك الدخول؟' : 'Can’t sign in?'}</a>
      </nav>

      <section>
        <h2>{ar ? 'افتح قسم حذف الحساب' : 'Find the Delete account section'}</h2>
        <p>{ar
          ? 'للمتسوق، افتح «حسابي» وانزل إلى أسفل بيانات الحساب.'
          : 'As a shopper, open “My account” and scroll to the end of your account details.'}</p>
        <p>{ar
          ? 'للتاجر، افتح «إدارة المحل» ثم «بيانات المحل» واختر «تغيير كلمة مرور الحساب». ستجد قسم الحذف أسفل النافذة، من غير ما تغيّر كلمة المرور. لو لسه بتسجّل محلك، القسم موجود أسفل صفحة الانضمام.'
          : 'As a merchant, open “Store dashboard”, then “Store details” and “Change account password”. Scroll to the bottom of the window. You do not need to change your password. If you are still setting up your store, look at the bottom of the store application page.'}</p>
        <nav className="cc-legal-links" aria-label={ar ? 'مكان إعدادات حسابك' : 'Account settings by role'}>
          <a href={`/${locale}/account`}>{ar ? 'حسابي' : 'My account'}</a>
          <a href={`/${locale}/store-dashboard`}>{ar ? 'إدارة المحل' : 'Store dashboard'}</a>
          <a href={`/${locale}/join-store`}>{ar ? 'صفحة الانضمام' : 'Store application'}</a>
        </nav>
      </section>

      <section>
        <h2>{ar ? 'راجع ما سيُحذف' : 'Review what will be deleted'}</h2>
        <p>{ar
          ? 'اختر «حذف الحساب نهائيًا» لعرض التفاصيل. يشمل الحذف بيانات الحساب وتسجيل الدخول، ومفضلات المتسوق، وصفحات المحلات التي يملكها التاجر وحده بمنتجاتها وصورها. إذا كان المحل مشتركًا فقد نحتاج إلى مراجعة الطلب.'
          : 'Select “Permanently delete account” to review the details. Deletion covers your sign-in and account details, shopper favorites and any stores you own alone, including their pages, products and images. Shared stores may require review.'}</p>
        <p>{ar
          ? 'عند اكتمال الحذف نزيل ما يربطك بسجلات اختياراتك الجديدة، باستثناء الحد الأدنى اللازم لنزاع قائم أو التزام موثّق حتى ينتهي سببه. تظل السجلات السابقة لتحديث ٢٧ ديسمبر ٢٠٢٦ معزولة مؤقتًا بوصول مقيّد لحين تحديد مدة الاحتفاظ بها.'
          : 'Once deletion is complete, we remove links to you from new records of your choices, except for the minimum needed until a dispute or documented obligation ends. Records from before the 27 December 2026 update remain isolated with restricted access pending a retention decision.'}</p>
        <div className="cc-legal-links">
          <a href={legalUrl(locale, 'privacy')}>{ar ? 'إشعار الخصوصية' : 'Privacy Notice'}</a>
        </div>
      </section>

      <section>
        <h2>{ar ? 'أكّد الحذف النهائي' : 'Confirm permanent deletion'}</h2>
        <p>{ar
          ? 'إذا طُلب منك تسجيل الدخول من جديد، سجّل الدخول وارجع إلى قسم الحذف. حدّد مربع التأكيد ثم اضغط «حذف الحساب نهائيًا». لا يمكن التراجع عن الحذف. إذا توقفت العملية، اختر «متابعة الحذف» لإكمالها.'
          : 'If prompted, sign in again and return to the deletion section. Tick the confirmation box and select “Permanently delete account”. You cannot undo this. If the process is interrupted, choose “Continue deletion” to finish.'}</p>
      </section>

      <aside className={styles.help} id="deletion-help" tabIndex={-1} aria-labelledby="deletion-help-title">
        <h2 id="deletion-help-title">{ar ? 'طلب الحذف بالبريد' : 'Request deletion by email'}</h2>
        <p>{ar
          ? 'لو تعذّر عليك الدخول، راسلنا من بريدك المسجّل إن أمكن. نحتاج إلى التحقق من ملكية الحساب قبل الحذف. لا ترسل كلمة المرور أو رمز التحقق.'
          : 'If you cannot sign in, contact us from your registered email address if possible. We need to verify account ownership before deletion. Never send your password or verification code.'}</p>
        <a href={`mailto:${support}?subject=${encodeURIComponent(subject)}`} dir="ltr">{support}</a>
        <DeletionRequest key={locale} locale={locale} support={support} subject={subject} />
      </aside>
    </article>
  </main>;
}
