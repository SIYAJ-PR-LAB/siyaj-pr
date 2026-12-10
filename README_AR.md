# حزمة نشر منصة سِياج (SIYAJ PR)

تحتوي هذه الحزمة على:
- `index.html`: واجهة المنصة المعدّة للنشر على GitHub Pages.
- `worker.js`: خادم Cloudflare Worker لجلب تعليقات فيديوهات YouTube العامة عبر YouTube Data API v3.

## تنبيه مهم قبل النشر

- هذه النسخة تضيف الجلب الرسمي لتعليقات YouTube فقط. لا تدّعي استخراج التعليقات من Instagram أو TikTok أو Facebook أو أي موقع آخر؛ لكل منصة API وشروط وصول مختلفة.
- GitHub Pages يستضيف الواجهة فقط. لا تضع مفتاح YouTube API داخل `index.html` أو GitHub.
- لوحة المدير/النسخ الاحتياطي وبعض مزايا المزامنة القديمة في الواجهة تعتمد على مسارات خادم إضافية لم تُنفّذ في Worker هذا. جلب تعليقات YouTube وفحص الاتصال هما المساران المنفذان هنا.
- رمز المدير الموجود في واجهة HTML وحدها ليس حماية أمنية حقيقية لبيانات أو عمليات خلفية؛ لا تعتمد عليه لحماية بيانات حساسة.

## A. نشر الواجهة على GitHub Pages

1. أنشئ مستودعاً باسم `siyaj-pr`.
2. ارفع `index.html` إلى جذر المستودع، ويجب أن يكون اسمه `index.html`.
3. افتح Settings ثم Pages.
4. اختر Deploy from a branch، ثم `main` و`/(root)`، واضغط Save.
5. انتظر ظهور رابط Pages. غالباً يكون بالشكل `https://USERNAME.github.io/siyaj-pr/`.
6. احتفظ بعنوان الأصل فقط لإعداد CORS: `https://USERNAME.github.io`.

## B. إعداد YouTube Data API

1. افتح Google Cloud Console وأنشئ مشروعاً.
2. فعّل YouTube Data API v3.
3. أنشئ API key.
4. من إعدادات المفتاح، قيّده باستخدام YouTube Data API v3 فقط، ولا تضع قيد HTTP referrer على مفتاح يستخدمه Worker من جهة الخادم إلا إذا كانت إعدادات Google المناسبة تدعم ذلك.
5. لا ترسل المفتاح لأي شخص ولا تضفه إلى GitHub؛ سنحفظه كـ Secret في Cloudflare فقط.

## C. نشر Worker على Cloudflare

1. افتح Cloudflare Dashboard ثم Workers & Pages وأنشئ Worker جديداً.
2. افتح Edit code، واستبدل المثال الموجود بمحتوى `worker.js` كاملاً، ثم Deploy.
3. افتح Settings ثم Variables and Secrets.
4. أضف Secret باسم `YOUTUBE_API_KEY` وضع فيه مفتاح Google API.
5. أضف Variable باسم `ALLOWED_ORIGIN` وضع فيه أصل GitHub Pages فقط، مثل `https://USERNAME.github.io` دون `/siyaj-pr/` أو أي مسار.
6. احفظ وانشر التغييرات.
7. انسخ عنوان Worker، مثلاً `https://siyaj-youtube-api.USERNAME.workers.dev`.

## D. ربط الواجهة بالخادم

1. افتح موقع سِياج المنشور.
2. افتح لوحة المدير ثم قسم «ربط السيرفر الخلفي وقاعدة البيانات».
3. الصق عنوان Worker في خانة API URL.
4. اضغط «حفظ رابط السيرفر» ثم «فحص الاتصال».
5. إذا نجح الفحص، ضع رابط فيديو YouTube عام في خانة الرابط واضغط زر جلب التعليقات.

## حدود الجلب

- يجب أن يكون الرابط لفيديو YouTube صالحاً، وأن تكون التعليقات متاحة.
- يجلب Worker حتى 10 صفحات × 100 موضوع تعليق في الطلب (وقد تتضمن الصفحة ردوداً ظاهرة ضمن استجابة YouTube API).
- لا يضمن هذا جلب كل الردود المتداخلة أو كل التعليقات في فيديوهات ضخمة؛ توجد حدود للـAPI والحصة اليومية.
- راجع أخطاء Google Cloud إذا ظهرت أخطاء صلاحية أو حصة.

## ملفات لا ترفعها إلى GitHub

لا ترفع مفاتيح API أو كلمات مرور أو ملفات `.env` أو بيانات مستخدمين أو نسخاً احتياطية خاصة.
