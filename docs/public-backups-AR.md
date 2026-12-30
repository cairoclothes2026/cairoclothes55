# نسخة Windows المحلية للموقع والكتالوج العام

يقرأ `ops/silk-19/public-snapshot.mjs` من آخر نسخة معروفة محليًا لفرع `origin/main`. يحفظ أرشيف Git لذلك الالتزام مع بيانات Product وClothingStore المنشورة باللغتين من خرائط الموقع بما فيها روابط الصور. لا يقرأ ملفات البيئة أو ملفات التسجيل أو بيانات الزوار أو إثباتات الموافقات أو نسخة من قاعدة البيانات. صور المنتجات الخارجية محفوظة كروابط فقط. لا يستقبل أي رمز دخول ولا يرسل رؤوس الحساب. يتوقف عند غياب صفحة مطلوبة قبل تدوير أي ملف.

الملف محمي بحساب Windows الحالي باستخدام DPAPI. يُكتب بعد التشفير ويُفك ويُراجع في الذاكرة قبل اعتماده. يحتاج التحقق والاسترجاع إلى ملف تعريف حساب Windows نفسه. فقدان الجهاز وملف التعريف قد يمنع الاسترجاع. لا تضع الأرشيف في المستودع أو مجلد عام.

للتشغيل استخدم Node من مجلد المشروع على Windows.

```powershell
$vault = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Cairo Clothes Backups\Public Vault'
node ops/silk-19/public-snapshot.mjs "$pwd" "$vault"
node ops/silk-19/public-snapshot.mjs "$pwd" "$vault" --verify
```

يُشغَّل البرنامج بجدول يومي في حساب المستخدم عند توفر جلسة. لا يشغّل البرنامج git pull أو يجلب مصدرًا من جهاز آخر. عند النشر حدّث مرجع origin/main في النسخة المحلية. المجلدات المؤقتة والتغييرات المحلية غير المسجلة لا تدخل الأرشيف. يحتفظ البرنامج بآخر سبعة أيام فيها نسخ متحقَّقة وآخر أربع نقاط أسبوعية وقد تتداخل الأيام والنسخ الأسبوعية. تكرار التشغيل لنفس الالتزام في اليوم نفسه يتحقق من اللقطة الموجودة. إذا صدر التزام آخر في اليوم نفسه تُحفظ نقطة مستقلة.

## استرجاع محلي منفصل

افتح Windows PowerShell بالحساب نفسه وحدد الملف المراد التحقق منه. ينشئ هذا المثال مجلدًا منفصلًا ويمنع استبدال الملفات. لا ينفذ أي كتابة على الموقع أو قاعدة البيانات. ملف ZIP وبيانات الكتالوج الناتجة بعد هذه الخطوة غير مشفرين.

```powershell
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$vault = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Cairo Clothes Backups\Public Vault'
$file = Get-ChildItem -LiteralPath $vault -Filter 'cc-public-*.dpapi' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
$bytes = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($file.FullName),$null,'CurrentUser')
$reader = [IO.StreamReader]::new([IO.Compression.GZipStream]::new([IO.MemoryStream]::new($bytes),[IO.Compression.CompressionMode]::Decompress))
try { $entry = $reader.ReadToEnd() | ConvertFrom-Json } finally { $reader.Dispose() }
$source = [Convert]::FromBase64String($entry.archive)
if ((Get-FileHash -InputStream ([IO.MemoryStream]::new($source))).Hash -ne $entry.sha256) { throw 'Archive checksum mismatch' }
$target = New-Item -ItemType Directory -Path (Join-Path $vault ('recovery-' + [guid]::NewGuid()))
[IO.File]::WriteAllBytes((Join-Path $target.FullName 'source.zip'),$source)
$entry.catalog | ConvertTo-Json -Depth 24 | Set-Content -LiteralPath (Join-Path $target.FullName 'catalog.json') -Encoding UTF8
```
