-- شغّل هذا الملف بعد schema.sql وبعد إضافة CRON_SECRET إلى Vercel.
-- غيّر YOUR_CRON_SECRET إلى نفس القيمة المحفوظة في Vercel.

select vault.create_secret(
  'https://wird-web-six.vercel.app/api/cron',
  'wird_cron_url'
);

select vault.create_secret(
  'YOUR_CRON_SECRET',
  'wird_cron_secret'
);

select cron.schedule(
  'wird-push-every-minute',
  '* * * * *',
  $$
  select net.http_get(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'wird_cron_url'),
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'wird_cron_secret')
    )
  );
  $$
);
