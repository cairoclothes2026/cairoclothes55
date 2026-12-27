import type { Locale } from '@/lib/catalog';

export const LEGAL_VERSION = '2026-12-27-v3';
export type LegalDocumentId = 'terms' | 'privacy' | 'merchant-agreement' | 'product-policy';

export const LEGAL_DOCUMENTS: Record<LegalDocumentId, { title: Record<Locale, string>; intro: Record<Locale, string>; sections: { heading: Record<Locale, string>; body: Record<Locale, string> }[] }> = {
  terms: {
    title: { ar: 'الشروط والأحكام', en: 'Terms and Conditions' },
    intro: { ar: 'تنظم هذه الشروط استخدام CAIRO CLOTHES كدليل لاكتشاف محلات الملابس ومنتجاتها في القاهرة.', en: 'These terms govern your use of CAIRO CLOTHES as a directory for discovering clothing stores and products in Cairo.' },
    sections: [
      { heading: { ar: 'طبيعة المنصة', en: 'What the platform does' }, body: { ar: 'تساعد المنصة المستخدمين على اكتشاف المحلات ومقارنة معلومات المنتجات والأسعار والمقاسات. لا تتم عمليات الشراء أو الدفع أو الشحن عبر الموقع؛ تتم الزيارة والشراء مباشرة من المحل.', en: 'The platform helps people discover stores and compare product, price, and size information. Purchases, payments, and delivery do not take place through this website; visits and purchases happen directly with the store.' } },
      { heading: { ar: 'المعلومات المعروضة', en: 'Information shown' }, body: { ar: 'يبذل الموقع جهدًا معقولًا لعرض المعلومات كما يرسلها المحل، لكن التوفر والأسعار والمقاسات قد تتغير. تواصل مع المحل لتأكيد التفاصيل قبل الزيارة.', en: 'We take reasonable care to display information supplied by stores, but availability, prices, and sizes may change. Contact the store to confirm details before visiting.' } },
      { heading: { ar: 'الحساب والاستخدام المقبول', en: 'Accounts and acceptable use' }, body: { ar: 'قدّم بيانات صحيحة، واحفظ بيانات الدخول، ولا تستخدم الموقع لنشر محتوى مضلل أو مخالف للقانون أو حقوق الغير. يجوز تقييد الوصول عند الاشتباه في إساءة استخدام، مع مراعاة القانون.', en: 'Provide accurate details, protect your sign-in credentials, and do not use the site to post misleading or unlawful content or infringe others’ rights. Access may be restricted when misuse is reasonably suspected, subject to applicable law.' } },
      { heading: { ar: 'الأهلية وحماية الحساب', en: 'Eligibility and account security' }, body: { ar: 'يجب أن تكون مؤهلًا قانونًا لإنشاء الحساب واستخدامه، وأن توافق على الشروط المطبقة عند التسجيل. لا تنتحل صفة شخص أو محل آخر، ولا تستخدم بيانات الغير أو تحاول الوصول إلى حساباتهم أو أنظمة الموقع بغير إذن.', en: 'You must have legal capacity to create and use an account and accept the applicable terms when registering. Do not impersonate anyone or any store, misuse others’ data, or try to access their accounts or site systems without authorization.' } },
      { heading: { ar: 'حقوق المستهلك ومسؤولية الخدمة', en: 'Consumer rights and service responsibilities' }, body: { ar: 'المحل مسؤول عن بيانات الإعلان وعن البيع الذي يتم معه. نراجع البلاغات عن البيانات غير الدقيقة وقد نطلب تصحيحها أو نخفيها. قد تنقطع الخدمة للصيانة أو بسبب عطل. لا تنتقص هذه الشروط من حقوق المستهلك أو المسؤوليات التي لا يسمح القانون باستبعادها، ولا تنشئ وكالة أو شراكة بين المنصة والمحلات.', en: 'Stores are responsible for the information they publish and the sales they make. We review reports about incorrect listings and may request a correction or hide a listing. Maintenance or faults may interrupt the service. These terms do not limit mandatory consumer rights or liabilities, and do not create an agency or partnership between the platform and stores.' } },
      { heading: { ar: 'حقوق المحتوى وتعليق الحساب', en: 'Content rights and account restrictions' }, body: { ar: 'اسم المنصة وشعارها وتصميمها وبرمجياتها ومحتواها الأصلي تخضع للحقوق المقررة قانونًا بحسب كل عنصر. عند الاحتيال أو نشر بضائع مقلدة أو إساءة استخدام الخدمة، قد ننبه صاحب الحساب أو نخفي المحتوى أو نعلق الحساب أو ننهيه بما يتناسب مع المخالفة. يمكن الاعتراض أو طلب إغلاق الحساب عبر بريد التواصل.', en: 'The platform’s name, logo, design, software and original content are subject to applicable rights. In cases of fraud, counterfeit listings or misuse, we may issue a warning, hide content, suspend or close an account as appropriate. Use the contact address to appeal or request account closure.' } },
      { heading: { ar: 'التواصل', en: 'Contact' }, body: { ar: 'للاستفسارات أو الشكاوى: cairoclothes2026@gmail.com.', en: 'For questions or complaints: cairoclothes2026@gmail.com.' } },
      { heading: { ar: 'القانون وتحديث الشروط', en: 'Governing law and updates' }, body: { ar: 'نعرض تاريخ الإصدار على هذه الصفحة. عند إجراء تغيير جوهري، نبلغ المستخدمين بالوسيلة المناسبة ونطلب موافقة جديدة متى لزم ذلك. تُطبّق القوانين المصرية مع مراعاة قواعد الاختصاص والحقوق التي لا يجوز الاتفاق على خلافها.', en: 'The version date appears on this page. If there is a material change, we will use an appropriate way to notify users and request renewed acceptance when required. Egyptian law applies, subject to mandatory rules on jurisdiction and rights.' } },
    ],
  },
  privacy: {
    title: { ar: 'إشعار الخصوصية', en: 'Privacy Notice' },
    intro: {
      ar: 'يوضح هذا الإشعار كيف يستخدم CAIRO CLOTHES بياناتك. منذ بدء تطبيق إصدار ٢٧ ديسمبر ٢٠٢٦، نحفظ بيانات أقل عند تسجيل اختياراتك. للسجلات السابقة ترتيبات مؤقتة نوضّحها أدناه.',
      en: 'This notice explains how CAIRO CLOTHES uses your data. Under the 27 December 2026 version, we collect less data in new records of your choices. We explain below how we handle earlier records during the transition.',
    },
    sections: [
      {
        heading: { ar: 'البيانات والأغراض', en: 'Data and purposes' },
        body: {
          ar: 'نستخدم معرّف حسابك وبيانات التسجيل، مثل الاسم والبريد الإلكتروني، لتشغيل الحساب. ونستخدم مفضلاتك لتوفير هذه الميزة، وبيانات المحل ومنتجاته لمراجعة طلبات الانضمام وعرض المحتوى المعتمد. نستخدم سجلات الأمان لحماية الموقع، ونحتفظ بسجل منفصل لإثبات اختياراتك.',
          en: 'We use your account ID and registration details, such as your name and email address, to manage your account. We use your favorites to provide that feature and store and product information to review applications and display approved content. We use security logs to protect the site and keep a separate record of your choices.',
        },
      },
      { heading: { ar: 'المنطقة والموقع', en: 'Area and location' }, body: { ar: 'نستخدم المنطقة التي تختارها لعرض المحلات والمنتجات المناسبة. إذا اختار صاحب المحل تحديد الموقع وسمح للمتصفح بالوصول إليه، يُستخدم لإنشاء رابط خريطة يمكنه مراجعته قبل حفظه وإظهاره للزوار. يستطيع إدخال رابط الخريطة يدويًا.', en: 'We use the area you select to display relevant stores and products. If a merchant chooses to detect their location and grants browser access, it is used to suggest a map link they can review before saving and making it visible. Merchants can enter the map link manually.' } },
      {
        heading: { ar: 'التسجيل وملفات الجلسة', en: 'Registration and session cookies' },
        body: {
          ar: 'تحافظ ملفات الارتباط الضرورية على جلسة الدخول. يحفظ متصفحك اختيارك مؤقتًا لاستكمال التسجيل بعد تأكيد البريد أو العودة من مزوّد الدخول. نقبل هذا الاختيار لمدة ساعتين بحد أقصى، وقد نطلب منك تأكيده مجددًا. نسجل قبول الشروط وإقرارك بالاطلاع على إشعار الخصوصية كلًّا على حدة. الاطلاع على الإشعار لا يمنحنا موافقة عامة لاستخدام بياناتك لأغراض أخرى.',
          en: 'Essential cookies keep you signed in. Your browser temporarily saves your choice so you can complete registration after confirming your email or returning from a sign-in provider. We accept this saved choice for up to two hours and may ask you to confirm it again. We record your acceptance of the terms separately from your acknowledgement of the Privacy Notice. Reading the notice does not give us general consent to use your data for other purposes.',
        },
      },
      {
        heading: { ar: 'المشاركة والتخزين', en: 'Sharing and storage' },
        body: {
          ar: 'قد تظهر بيانات المحل ومنتجاته ووسائل التواصل معه للجمهور بعد اعتمادها. عند استخدام Google أو Facebook للدخول، يرسل المزوّد البيانات التي تتيحها طريقة الدخول المختارة. قد يعالج مزوّدو الخدمة بيانات خارج مصر. يقتصر الاطلاع الإداري على سجل اختياراتك على الأشخاص المخوّلين وفي حدود الحاجة.',
          en: 'Approved store details, products and store contact information may be public. If you sign in with Google or Facebook, the provider shares the information allowed by that sign-in method. Service providers may process data outside Egypt. Only authorized staff can view the record of your choices, and only when needed.',
        },
      },
      {
        heading: { ar: 'ما نحتفظ به ومتى نحذفه', en: 'What we keep and when we delete it' },
        body: {
          ar: 'منذ بدء تطبيق هذا الإصدار، نحتفظ أثناء نشاط حسابك في السجلات الجديدة بمعرّف داخلي، والمستند وإصداره وبصمته الرقمية، واللغة، ونوع الإجراء ووقته، بما في ذلك سحب الموافقة عند انطباقه. لا ننسخ إلى هذا السجل اسمك أو بريدك الإلكتروني أو رقم هاتفك أو عنوان IP أو تاريخ إنشاء الحساب أو طريقة تسجيل الدخول أو نوع الحساب.',
          en: 'While your account is active, new records under this version include an internal identifier, the document, its version and digital fingerprint, the language, and the type and time of each action, including withdrawal of consent where applicable. We do not copy your name, email address, phone number, IP address, account creation date, sign-in method or account type into this record.',
        },
      },
      {
        heading: { ar: 'عند حذف الحساب', en: 'When you delete your account' },
        body: {
          ar: 'عند اكتمال حذف حسابك، نفصل سجلات اختياراتك الجديدة عن هويتك فورًا ونحذف منها ما يمكن ربطه بك. إذا استلزم نزاع قائم أو التزام محدد وموثّق الاحتفاظ ببعض الإثبات، نعزل القدر الضروري فقط، ونراجع الحاجة إليه كل ٩٠ يومًا ونحذفه فور انتهاء السبب. قد نحتاج إلى مراجعة طلب الحذف إذا كان يتعلق بمحل مشترك أو ببيانات تخص شخصًا آخر.',
          en: 'When we complete deletion of your account, we immediately disconnect new records of your choices from your identity and delete any evidence in them that can be linked to you. If an ongoing dispute or a specific, documented obligation requires us to keep some evidence, we isolate only what is necessary, review that need every 90 days and delete the evidence as soon as the reason ends. We may need to review deletion requests involving shared stores or another person’s data.',
        },
      },
      {
        heading: { ar: 'سجلات الإصدارات السابقة', en: 'Records from earlier versions' },
        body: {
          ar: 'نعزل مؤقتًا سجلات إثبات الاختيارات السابقة لهذا الإصدار ونقيّد الوصول إليها. قد تتضمن معرّف الحساب ونوعه والاسم والبريد الإلكتروني وطريقة تسجيل الدخول وتاريخ إنشاء الحساب وتوقيت الاختيار. تبقى هذه السجلات السابقة منفصلة حتى بعد حذف الحساب، بما فيها سجلات حسابات حُذفت بالفعل. لم تُحدّد بعد مدة نهائية للاحتفاظ بها، وسننشر قرارًا مستقلًا بشأنها عند اعتماده.',
          en: 'We temporarily keep records of choices made under earlier versions separate, with restricted access. They may include your account ID and type, name, email address, sign-in method, account creation date and the time of your choice. These earlier records remain separate after deletion, including records for accounts already deleted. We have yet to set a retention period for them. We will publish that decision once approved.',
        },
      },
      {
        heading: { ar: 'النسخ الاحتياطية', en: 'Backup copies' },
        body: {
          ar: 'قد تبقى بيانات سابقة في نسخ احتياطية معزولة إلى أن تنتهي مدة حفظ كل نسخة. عند الاستعادة نعيد تطبيق قرارات الحذف قبل إعادة الخدمة حتى لا تعود البيانات المحذوفة إلى حسابات المستخدمين.',
          en: 'Isolated backups may contain earlier data until each backup expires. When restoring a backup, we reapply deletions before resuming service so deleted data does not reappear in user accounts.',
        },
      },
      { heading: { ar: 'حقوق الخصوصية والتواصل', en: 'Privacy rights and contact' }, body: { ar: 'CAIRO CLOTHES هو اسم المشروع المشغّل في القاهرة، مصر. أرسل طلب الوصول أو التصحيح أو المحو أو الاعتراض إلى cairoclothes2026@gmail.com. يمكنك سحب أي موافقة اختيارية عن طريق البريد المذكور هنا. نوقف الاستخدام الذي يعتمد على تلك الموافقة عند تنفيذ طلبك. سحب الموافقة لا يعني حذف حسابك. قد نتحقق من هويتك قبل تنفيذ الطلب، ويمكنك تقديم شكوى إلى الجهة المختصة. ننشر أي تحديث لهذا الإشعار مع رقم الإصدار وتاريخه.', en: 'CAIRO CLOTHES is the project operating this service in Cairo, Egypt. Email cairoclothes2026@gmail.com to request access, correction, erasure, or objection. You can withdraw optional consent using the email address listed here. When we process your request, we stop the use that depends on that consent. Withdrawing consent does not delete your account. We may verify your identity before handling a request. You may complain to the competent authority. We publish updates with a version and date.' } },
    ],
  },
  'merchant-agreement': {
    title: { ar: 'اتفاقية المحلات', en: 'Merchant Agreement' },
    intro: { ar: 'تطبق هذه الاتفاقية على صاحب المحل الذي ينشئ صفحة أو يرسل منتجات إلى دليل CAIRO CLOTHES.', en: 'This agreement applies to store operators who create a page or submit products to the CAIRO CLOTHES directory.' },
    sections: [
      { heading: { ar: 'المعلومات والملكية', en: 'Information and rights' }, body: { ar: 'يقر مقدم الطلب بأنه مخوّل بإدارة المحل وباستخدام الاسم والصور والمحتوى الذي يرفعه، وأن البيانات دقيقة ومحدثة.', en: 'The applicant confirms they are authorized to manage the store and use the names, images, and content they upload, and that submitted information is accurate and kept current.' } },
      { heading: { ar: 'مسؤولية المحل', en: 'Store responsibilities' }, body: { ar: 'المحل مسؤول عن منتجاته وأسعاره ومقاساته وتوفرها ومشروعية البيع والتواصل مع العملاء. لا تستقبل المنصة المدفوعات ولا تنفذ الطلبات.', en: 'The store is responsible for its products, prices, sizes, availability, lawful sales, and customer communication. The platform does not collect payments or fulfill orders.' } },
      { heading: { ar: 'الصور والأوصاف', en: 'Photos and descriptions' }, body: { ar: 'تظل ملكية الصور والأوصاف والعلامات لأصحاب الحقوق. يمنح صاحب المحل المنصة إذنًا غير حصري لعرض المحتوى الذي يرسله لتشغيل الدليل والتعريف بقوائمه المنشورة عبر قنوات CAIRO CLOTHES. يقتصر الإذن على هذا الغرض.', en: 'Rights holders retain ownership of images, descriptions and marks. The merchant grants the platform non-exclusive permission to use submitted material to operate the directory and promote its published listings through CAIRO CLOTHES channels. The permission is limited to that purpose.' } },
      { heading: { ar: 'الرسوم والالتزامات', en: 'Fees and obligations' }, body: { ar: 'التسجيل والاستخدام الأساسي مجانيان حاليًا. أي خدمة مدفوعة مستقبلية ستعرض سعرها وشروطها مسبقًا وتحتاج قبولًا واضحًا دون رسوم بأثر رجعي. يتحمل كل طرف الالتزامات القانونية والضريبية المتعلقة بنشاطه.', en: 'Registration and basic use are currently free. A future paid service will state its prices and terms in advance and require clear acceptance, without retroactive charges. Each party is responsible for the legal and tax obligations relating to its activity.' } },
      { heading: { ar: 'المراجعة والإزالة', en: 'Review and removal' }, body: { ar: 'يجوز مراجعة الصفحة قبل نشرها أو طلب تصحيحها أو إخفاؤها إذا خالفت السياسات أو كانت المعلومات مضللة، مع إتاحة التواصل للاعتراض.', en: 'A page may be reviewed before publication, and corrected or hidden if it violates policies or contains misleading information. The store may contact us to raise a concern.' } },
      { heading: { ar: 'إغلاق الحساب', en: 'Account closure' }, body: { ar: 'يمكن لصاحب المحل طلب إغلاق حسابه وإيقاف عرض قوائمه. قد تراجع المنصة الطلب أولًا إذا كان المحل مشتركًا مع حساب آخر. تخضع معالجة البيانات عند الإغلاق لإشعار الخصوصية والمتطلبات القانونية المطبقة.', en: 'A merchant may request account closure and removal of listings from public view. We may review the request first if a store is shared with another account. Data handling on closure follows the privacy notice and applicable legal requirements.' } },
      { heading: { ar: 'التواصل', en: 'Contact' }, body: { ar: 'cairoclothes2026@gmail.com.', en: 'cairoclothes2026@gmail.com.' } },
    ],
  },
  'product-policy': {
    title: { ar: 'سياسة المنتجات والمحتوى', en: 'Products and Content Policy' },
    intro: { ar: 'تحدد هذه السياسة المحتوى المقبول في صفحات المحلات والمنتجات.', en: 'This policy sets expectations for store and product content.' },
    sections: [
      { heading: { ar: 'المحتوى المطلوب', en: 'Required content' }, body: { ar: 'أضف صورًا ووصفًا وسعرًا ومقاسات صحيحة للمنتج. لا تستخدم صورًا أو علامات تجارية لا تملك حق استخدامها، ولا تعرض معلومات قديمة على أنها محدثة.', en: 'Provide genuine product photos, descriptions, prices, and sizes. Do not use images or trademarks without authorization, or present outdated details as current.' } },
      { heading: { ar: 'الأسعار والمخزون', en: 'Prices and stock' }, body: { ar: 'اعرض الملابس في الأقسام المعتمدة بأسعار صحيحة بالجنيه المصري. حدّث المقاسات والمخزون والتوفر، واعرض الخصم الحقيقي فقط مع شروطه إن وجدت. احذف القوائم التي لم تعد تعكس المنتج المعروض.', en: 'List clothing in the available categories with accurate Egyptian pound prices. Keep sizes, stock and availability up to date. Advertise only genuine discounts and disclose any conditions. Remove listings that no longer reflect the product on offer.' } },
      { heading: { ar: 'المحتوى المحظور', en: 'Prohibited content' }, body: { ar: 'يحظر المحتوى غير القانوني أو المخادع أو المسيء أو المنتهك لحقوق الملكية الفكرية أو الخصوصية، كما يحظر انتحال صفة محل أو شخص آخر.', en: 'Unlawful, deceptive, abusive, privacy-infringing, or intellectual-property-infringing content is prohibited, as is impersonating a store or another person.' } },
      { heading: { ar: 'الإبلاغ والإجراء', en: 'Reports and action' }, body: { ar: 'أرسل بلاغًا مع رابط المنتج وشرح المشكلة إلى cairoclothes2026@gmail.com. قد نوقف عرض المحتوى محل البلاغ أثناء مراجعته، ونطلب معلومات إضافية أو نزيله عند ثبوت المخالفة.', en: 'Report an issue with the product link and explanation to cairoclothes2026@gmail.com. We may temporarily hide reported content while reviewing it, request more information, or remove it when a violation is established.' } },
      { heading: { ar: 'الاعتراض وحقوق المستهلك', en: 'Appeals and consumer rights' }, body: { ar: 'يمكن لصاحب المحل الاعتراض على قرار الإخفاء أو التعليق عبر البريد نفسه مع ذكر سبب الاعتراض. يبقى حق المستهلك في التواصل مع الجهات المختصة قائمًا.', en: 'Stores can appeal a hiding or suspension decision using the same email address and explaining why. Consumers retain their right to contact the competent authorities.' } },
    ],
  },
};

export function legalUrl(locale: Locale, id: LegalDocumentId) {
  return `/${locale}/${id}`;
}

