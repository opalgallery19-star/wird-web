-- وِرد: جدولة فحص مواقيت الصلاة وتذكير الورد كل دقيقة.
-- قبل التشغيل: فعّل pg_cron و pg_net و Supabase Vault من Database > Extensions.
-- استبدل YOUR_CRON_SECRET بالقيمة نفسها الموجودة في Vercel Environment Variables.

-- حذف الجدولة القديمة بالاسم نفسه حتى لا تتكرر.
select cron.unschedule(jobid)
from cron.job
where jobname = 'wird-push-every-minute';

-- حذف أسرار Vault السابقة بالطريقة المدعومة.
delete from vault.secrets
where name in ('wird_cron_url', 'wird_cron_secret');

-- حفظ رابط API.
select vault.create_secret(
  'https://wird-web-six.vercel.app/api/cron',
  'wird_cron_url'
);

-- حفظ السر المشترك بين Vercel وSupabase Vault.
select vault.create_secret(
  'YOUR_CRON_SECRET',
  'wird_cron_secret'
);

-- تشغيل المهمة كل دقيقة.
select cron.schedule(
  'wird-push-every-minute',
  '* * * * *',
  $job$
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
  $job$
);
