import { t, type Locale } from '@/lib/catalog';

export function VisitQuestions({ locale }: { locale: Locale }) {
  const questions = [
    [t(locale, 'إزاي أشتري القطعة؟', 'How do I buy a piece?'),
      t(locale, 'اختار القطعة وافتح صفحة المحل لمعرفة العنوان والاتجاهات. الشراء والدفع بيتمّوا في المحل.', 'Choose a piece and open its store page for the address and directions. Buy and pay at the store.')],
    [t(locale, 'إزاي أتأكد إن مقاسي موجود؟', 'How do I check my size is available?'),
      t(locale, 'راجع المقاسات في صفحة القطعة، وتواصل مع المحل قبل الزيارة لتأكيد اللون والمقاس والسعر الحالي.', 'Check the sizes on the product page and contact the store to confirm the colour, size and current price before visiting.')],
    [t(locale, 'إزاي أقارن بين القطع؟', 'How do I compare pieces?'),
      t(locale, 'اضغط على «قارن» في قطعتين أو ثلاث، وبعدها اختار «اعرض المقارنة». لاستبدال قطعة، احذفها من شريط المقارنة أولًا.', 'Select Compare on two or three pieces, then Show comparison. Remove a piece from the bar to make room for another.')],
  ];
  return (
    <section className="cc-visit-faq" aria-labelledby="cc-faq-title">
      <h2 id="cc-faq-title">{t(locale, 'أسئلة قبل الزيارة', 'Before your visit')}</h2>
      <details>
        <summary>{t(locale, 'إزاي أستخدم الموقع؟', 'How do I use the site?')}</summary>
        <ol className="cc-visit-steps">
          <li>{t(locale, 'ابحث عن قطعة أو محل أو منطقة، وحدّد المقاس والسعر المناسبين ليك.', 'Search for a piece, store or area. Filter by your size and budget.')}</li>
          <li>{t(locale, 'اختار «قارن» على قطعتين أو ثلاث، وبعدها «اعرض المقارنة».', 'Select Compare on two or three pieces, then Show comparison.')}</li>
          <li>{t(locale, 'افتح صفحة المحل عشان تعرف العنوان والاتجاهات، واتأكد من السعر والمقاس قبل ما تروح.', 'Open the store page for the address and directions. Confirm the price and size before visiting.')}</li>
          <li>{t(locale, 'زور المحل وجرّب القطعة. الشراء والدفع في المحل مباشرة.', 'Visit the store to try on the piece. Buy and pay directly at the store.')}</li>
        </ol>
      </details>
      {questions.map(([question, answer]) => (
        <details key={question}><summary>{question}</summary><p>{answer}</p></details>
      ))}
      <details>
        <summary>{t(locale, 'عندي محل. إزاي أنضم؟', 'How can I list my store?')}</summary>
        <p><a href={`/${locale}/join-store`}>{t(locale, 'قدّم طلب انضمام المحل', 'Apply to list your store')}</a>
          {t(locale, '، وبعد المراجعة والموافقة تقدر تضيف منتجاتك.', '. Once approved, you can add your products.')}</p>
      </details>
    </section>
  );
}
