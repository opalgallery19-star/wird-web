# تشغيل وِرد بعد التحديث

## 1) النشر
- فك ضغط `wird-web-complete-updated.zip`.
- استبدل ملفات المستودع المتصل بمشروع Vercel بمحتويات مجلد `wird-web-main`، ثم اعمل commit/push إلى `main`.
- انتظر نجاح Production Deployment في Vercel.

## 2) متغيرات Vercel
تأكد من وجود هذه المتغيرات في Production:
- `SUPABASE_URL`: رابط المشروع الأساسي مثل `https://PROJECT.supabase.co` من دون `/rest/v1/`.
- `SUPABASE_SERVICE_ROLE_KEY`: المفتاح السري للخادم فقط.
- `VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY`
- `VAPID_SUBJECT`
- `CRON_SECRET`: أنشئ قيمة عشوائية طويلة، مثل ناتج `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

لا تضع `SUPABASE_SERVICE_ROLE_KEY` أو `VAPID_PRIVATE_KEY` في ملفات الواجهة الأمامية أو ترسلها لأي شخص.

## 3) قاعدة البيانات
- افتح Supabase → SQL Editor.
- شغّل محتويات `supabase/schema.sql`.
- استبدل `YOUR_CRON_SECRET` في `supabase/cron-setup.sql` بنفس القيمة التي أضفتها إلى Vercel، ثم شغّل الملف مرة واحدة.

يُنشئ ذلك جدول الأجهزة ويشغّل فحص الإشعارات كل دقيقة عبر Supabase Cron، من دون الاعتماد على Cron في خطة Vercel Hobby.

## 4) الاختبار
- افتح `https://wird-web-six.vercel.app/api/config`؛ يجب أن يرجع JSON يحتوي `publicKey`.
- افتح الموقع، واسمح بالإشعارات من صفحة التذكيرات.
- من صفحة الصلاة، حدّد موقعك أو اختر نقطة من الخريطة، ثم احفظ.
- جرّب إرسال اختبار من واجهة المتصفح بعد الاشتراك؛ إشعارات الصلاة والورد الفعلية تعتمد على تشغيل Cron.

## ملاحظات الدعم
- iPhone/iPad: Web Push يتطلب iOS/iPadOS 16.4 أو أحدث، وإضافة الموقع للشاشة الرئيسية وفتحه منها قبل طلب الإذن.
- يجب السماح بالإشعارات والاتصال بالإنترنت. بعض المتصفحات/أوضاع توفير الطاقة قد تؤخر التسليم.
- مواقيت الصلاة محسوبة من إحداثيات الموقع وطريقة الحساب المختارة عبر AlAdhan؛ راجع تقويم الجهة المحلية عند اختلاف الدقائق.
