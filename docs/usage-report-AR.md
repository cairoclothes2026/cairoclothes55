# تنبيهات الاستهلاك المحلية

شغّل التقرير عند الحاجة على جهازك من جذر المشروع. يقرأ أرقامًا مجمّعة من الإدخال القياسي ويطبع النتيجة في الطرفية. لا يتصل بمزوّد الخدمة ولا يرسل رسالة أو يوقف الموقع أو يغيّر الاشتراك. لا تضع مفاتيح أو بيانات مستخدمين في الملف، واحتفظ به خارج المستودع.

في PowerShell شغّل الأمر التالي مع مسار ملفك.

```powershell
Get-Content -Raw -Encoding UTF8 C:/tmp/usage.json | node scripts/usage-report.mjs
```

هذا مثال بأرقام افتراضية للتجربة. استخدم حدّك الفعلي من لوحة المزوّد، وطابق فترة القياس مع فترة الحد ونطاق الحساب أو المشروع والوحدة قبل المقارنة.

```json
{
  "accountRequests": 82,
  "rows": [
    {
      "dimensions": {"scriptName": "cairo-clothes-web"},
      "sum": {"requests": 64, "errors": 1, "subrequests": 19},
      "quantiles": {"cpuTimeP99": 2.3}
    }
  ],
  "usage": {
    "dbStorage": {"value": 91, "unit": "MB"},
    "egress": {"value": 3, "unit": "GB"}
  },
  "budgets": {
    "accountRequests": {"limit": 100, "unit": "requests", "warnAt": 80},
    "dbStorage": {"limit": 100, "unit": "MB", "warnAt": 90},
    "web.errors": {"limit": 5, "unit": "errors"}
  }
}
```

## القياسات المتاحة

- مرّر `rows` من `workersInvocationsAdaptive` بصف واحد مجمّع لكل من `cairo-clothes-web` و`cairo-clothes-photo-jobs` حسب المتاح. الأسماء في التقرير تبدأ بـ`web.` و`photos.` على الترتيب. استخدم `requests` و`errors` و`subrequests` كوحدات مطابقة لأسماء العدّادات. يقاس `cpuTimeP99` بوحدة المصدر `native` ويعبّر عن المئين 99، فلا تستخدمه لقياس إجمالي زمن المعالج.
- أدخل `accountRequests` من إحصاء الحساب الكامل. لا يستنتج التقرير هذا الرقم بجمع طلبات الخدمتين.
- أدخل `traffic` لنقل بيانات الموقع و`dbStorage` لحجم قاعدة البيانات و`storage` لتخزين الملفات و`egress` لنقل بيانات Supabase الصادرة بوحدات `bytes` أو `MB` أو `GB` أو `MiB` أو `GiB`. لا يجري تحويل بين الوحدات.
- القياسات الإضافية هي `dbConnections` بوحدة `connections` و`dbQueries` بوحدة `queries` و`authUsers` بوحدة `users` و`queueOperations` بوحدة `operations`.

## قراءة النتيجة

تظهر `warning` عند بلوغ نسبة التنبيه أو تجاوزها. النسبة الافتراضية 80٪ من الحد الذي حددته، ويمكن تخصيصها عبر `warnAt`. تظهر `limit` عند بلوغ الحد أو تجاوزه و`ok` لما دون نسبة التنبيه. تشير `missing` إلى غياب القياس المطلوب و`unbudgeted` إلى وجود قراءة بلا حد محدّد.

تضم `alerts` أسماء القياسات التي تحتاج متابعة، بما فيها القراءات المفقودة. لا تفترض الأداة أن استخدام المورد المفقود صفر. رمز الخروج 0 يعني نجاح قراءة التقرير حتى مع وجود تنبيه، و1 يعني أن الإدخال غير صالح.
