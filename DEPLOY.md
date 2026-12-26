# نشر افهمني!!! على Cloudflare

هذا المشروع يستخدم Cloudflare Workers وDurable Objects، وليس Cloudflare Pages فقط؛ لأن غرف اللعب تحتاج اتصال WebSocket مباشر.

## الإعداد من GitHub
1. من لوحة Cloudflare افتح **Workers & Pages**.
2. اختر **Create application** ثم **Workers** ثم **Import a repository** (قد تختلف التسمية قليلاً).
3. اربط حساب GitHub واختر المستودع `Siyago/efhamni`.
4. اجعل أمر النشر `npx wrangler deploy`. لا تحتاج إلى أمر Build منفصل.
5. تأكد أن ملف `wrangler.toml` هو ملف إعداد المشروع، ثم ابدأ النشر.

## ما الذي ينشئه الإعداد؟
- Worker باسم `efhamni`.
- أصول الموقع الثابتة من مجلد `public`.
- Durable Object باسم `GameRoom` لإدارة كل غرفة.
- SQLite-backed Durable Object migration باسم `v1`.

## بعد النشر
افتح رابط Worker الذي تعطيك إياه Cloudflare. أنشئ غرفة من جهاز، ثم افتح الرابط من هاتف آخر وأدخل رمز الغرفة.

إذا ظهرت رسالة خطأ في النشر، أرسل صورة الخطأ كما هي قبل تغيير أي إعداد.
