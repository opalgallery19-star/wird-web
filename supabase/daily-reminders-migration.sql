-- وِرد: تذكير التحدي اليومي وتذكير الدعاء اليومي.
-- شغّل هذا الملف مرة واحدة من Supabase SQL Editor بعد نشر الكود.
alter table public.wird_devices
  add column if not exists challenge_reminder_enabled boolean not null default true,
  add column if not exists challenge_reminder_time text not null default '19:00',
  add column if not exists last_challenge_reminder_date date,
  add column if not exists dua_reminder_enabled boolean not null default true,
  add column if not exists dua_reminder_time text not null default '21:30',
  add column if not exists last_dua_reminder_date date;

alter table public.wird_devices
  drop constraint if exists wird_devices_challenge_reminder_time_check,
  drop constraint if exists wird_devices_dua_reminder_time_check;

alter table public.wird_devices
  add constraint wird_devices_challenge_reminder_time_check
    check (challenge_reminder_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  add constraint wird_devices_dua_reminder_time_check
    check (dua_reminder_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');

-- آخر تاريخ أُرسل فيه كل تذكير، حتى لا يتكرر في اليوم نفسه.
create index if not exists wird_devices_challenge_reminder_idx
  on public.wird_devices(last_challenge_reminder_date);
create index if not exists wird_devices_dua_reminder_idx
  on public.wird_devices(last_dua_reminder_date);

notify pgrst, 'reload schema';
