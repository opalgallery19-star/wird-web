-- إضافة تذكيرات أذكار الصباح والمساء إلى أجهزة ورد.
-- شغّل هذا الملف مرة واحدة من Supabase SQL Editor بعد نشر الكود.
alter table public.wird_devices
  add column if not exists morning_adhkar_enabled boolean not null default true,
  add column if not exists morning_adhkar_time text not null default '07:00',
  add column if not exists evening_adhkar_enabled boolean not null default true,
  add column if not exists evening_adhkar_time text not null default '17:00',
  add column if not exists last_morning_adhkar_date date,
  add column if not exists last_evening_adhkar_date date;

alter table public.wird_devices
  drop constraint if exists wird_devices_morning_adhkar_time_check,
  drop constraint if exists wird_devices_evening_adhkar_time_check;

alter table public.wird_devices
  add constraint wird_devices_morning_adhkar_time_check
    check (morning_adhkar_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  add constraint wird_devices_evening_adhkar_time_check
    check (evening_adhkar_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');

notify pgrst, 'reload schema';
