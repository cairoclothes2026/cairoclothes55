# خريطة صيانة Cairo Clothes

## أين يبدأ التعديل؟

| المطلوب | مكان المسؤولية | اختبار قريب |
| --- | --- | --- |
| تجميع واجهة الاكتشاف | components/Discovery.tsx | tests/discovery-results.test.mjs |
| البحث ورصيده | lib/use-weekly-search.ts يتحقق من الطول، ثم يجهّز lib/use-discovery-page.ts الصفحة قبل طلب الخصم. واجهة النتائج تنتظر قرار الرصيد. | tests/search-refresh.test.mjs |
| مؤقت الإعدادات وحدود المناطق | lib/search-settings.ts وlib/public-pins.ts | tests/catalog-client-review.test.mjs |
| موضع الرجوع | lib/use-discovery-history.ts يحفظ موضع الكارت. lib/discovery-state.ts يتحقق من الحالة قبل استعادتها. | tests/discovery-results.test.mjs |
| المفضلة | lib/use-saved-pieces.ts للدفعات وlib/saved-pieces-state.ts لطابور الحفظ | tests/favorite-pages.test.mjs |
| قراءة بيانات الكتالوج | lib/catalog-reader.ts لاختيار الحقول، lib/catalog-cache.ts لمشاركة القراءة العامة، lib/catalog-recovery.ts لتحديد ما يُعاد طلبه | tests/catalog-revision.test.mjs وscripts/catalog-load.mjs |
| عرض انقطاع الاتصال | components/CatalogRetry.tsx وملف التنسيق المجاور | tests/store-recovery.test.mjs |
| صور المنتجات | app/media/products/[id]/route.ts يتحقق من النشر. lib/photo-bytes.ts يتحقق من البايتات ويتشارك التنزيل. | tests/product-photo-cache.test.mjs |
| صور التاجر وموقعه | lib/store-image-quota.ts وlib/location-attempt.ts بالتعاون مع app/api/merchant | tests/merchant-resilience.test.mjs |
| التوقيت والتنبيهات | ops/silk-19/public-route.js وpublic-telemetry.js وphoto-alerts.js. مدخل الويب cc-release.js ومدخل الطابور consumer.js | tests/worker-observability.test.mjs وops/silk-19/test-clean-build.mjs |

## قواعد تمنع رجوع المشاكل

- خزّن هوية الملف في مساره. رفع صورة بديلة يستخدم اسمًا جديدًا ولا يكتب فوق الملف السابق. لا تتجاوز استعلام النشر حتى لو كان المتصفح يملك نسخة.
- احصر بيانات الاسترجاع في الحساب والفلاتر الحاليين. تجنّب تسجيل الموقع الدقيق في الرابط أو سجل التصفح.
- عند استبدال صورة أو عنصر، راجع المصدر الأول للصفحة وطلبات الشبكة بعد التحديث وتبديل اللغة. توجد النسخ الفنية السابقة خارج المجلد العام في artwork/retired.
- راجع [دليل التثبيت والترقية](catalog-upgrade-AR.md) قبل العمل على القاعدة. خطة المشروع الفارغ مخصّصة للتثبيت الأول فقط.
- قياسات التصفح موضّحة في [دليل القياس](journey-report-AR.md). راجع [جرد البيانات](data-inventory-AR.md) و[المراجعة المحلية](local-review-AR.md) قبل مشاركة أي حزمة.
