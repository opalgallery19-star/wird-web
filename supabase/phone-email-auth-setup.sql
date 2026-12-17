-- وِرد: إعداد الحسابات برقم الهاتف عبر Email Auth الداخلي دون SMS.
-- لا يُطلب من المستخدم إدخال بريد إلكتروني؛ الخادم يولّد عنوانًا داخليًا لا يستقبل الرسائل.
-- شغّل هذا الملف مرة واحدة بعد تشغيل account-security-migration.sql.

-- منع تكرار رقم الهاتف في ملفات المستخدمين.
create unique index if not exists profiles_phone_unique
  on public.profiles(phone) where phone is not null;

-- ترحيل رقم الهاتف للحسابات التي خزّنته في user metadata بإصدارات سابقة، إن وُجد.
update public.profiles p
set phone = coalesce(
  nullif(u.raw_user_meta_data ->> 'phone_e164', ''),
  nullif(u.raw_user_meta_data ->> 'phone', ''),
  nullif(u.phone, '')
),
updated_at = now()
from auth.users u
where p.id = u.id
  and p.phone is null
  and coalesce(
    nullif(u.raw_user_meta_data ->> 'phone_e164', ''),
    nullif(u.raw_user_meta_data ->> 'phone', ''),
    nullif(u.phone, '')
  ) is not null;

comment on column public.profiles.phone is
  'Canonical E.164 phone used as the user-facing login identifier. New accounts authenticate with a private synthetic Email Auth alias; no SMS is sent.';
