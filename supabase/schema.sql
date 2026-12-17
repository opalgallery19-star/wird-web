-- وِرد: إعداد قاعدة البيانات
create table if not exists public.wird_devices (
  device_id text primary key,
  subscription jsonb,
  latitude double precision,
  longitude double precision,
  timezone text not null default 'Africa/Cairo',
  method integer not null default 5,
  school integer not null default 0,
  reminder_time text not null default '20:00',
  reminder_enabled boolean not null default true,
  goal integer not null default 2,
  completed_on date,
  last_prayer_key text,
  last_reminder_date date,
  cached_prayer_date text,
  cached_prayer_times jsonb,
  updated_at timestamptz not null default now()
);
alter table public.wird_devices add column if not exists cached_prayer_date text;
alter table public.wird_devices add column if not exists cached_prayer_times jsonb;
alter table public.wird_devices enable row level security;
revoke all on public.wird_devices from anon, authenticated;
-- لا توجد سياسات وصول عامة. Vercel API وحده يستخدم service_role على الخادم.

-- جدولة فحص الإشعارات كل دقيقة باستخدام Supabase Cron وpg_net.
-- نفّذ بعد إضافة CRON_SECRET في Vercel، واستبدل القيم أدناه بقيمك.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
-- احفظ السر والرابط في Vault من لوحة Supabase قبل تشغيل الجدولة:
-- select vault.create_secret('https://YOUR-PROJECT.vercel.app/api/cron','wird_cron_url');
-- select vault.create_secret('YOUR_CRON_SECRET','wird_cron_secret');
-- ثم نفّذ:
-- select cron.schedule('wird-push-every-minute','* * * * *', $$
--   select net.http_get(
--     url := (select decrypted_secret from vault.decrypted_secrets where name='wird_cron_url'),
--     headers := jsonb_build_object('Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='wird_cron_secret'))
--   );
-- $$);
