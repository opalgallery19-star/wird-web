-- وِرد: جدولة فحص أوقات الصلاة وتذكير الورد كل دقيقة.
-- قبل التشغيل: فعّل pg_cron و pg_net و Supabase Vault من Database > Extensions.
-- استبدل النصّين أدناه بالقيم الحقيقية قبل التنفيذ.

-- احذف الأسرار السابقة بالاسم نفسه حتى يمكن إعادة تشغيل هذا الملف بأمان.
select vault.delete_secret(id)
from vault.secrets
where name in ('wird_cron_url', 'wird_cron_secret');

select vault.create_secret(
  'https://wird-web-six.vercel.app/api/cron',
  'wird_cron_url'
);

select vault.create_secret(
  'YOUR_CRON_SECRET',
  'wird_cron_secret'
);

-- حذف الجدولة القديمة بالاسم نفسه لتجنب التكرار.
select cron.unschedule(jobid)
from cron.job
where jobname = 'wird-push-every-minute';

select cron.schedule(
  'wird-push-every-minute',
  '* * * * *',
  $$
    select net.http_get(
      url := (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'wird_cron_url'
      ),
      headers := jsonb_build_object(
        'Authorization',
        'Bearer ' || (
          select decrypted_secret
          from vault.decrypted_secrets
          where name = 'wird_cron_secret'
        )
      )
    );
  $$
);
