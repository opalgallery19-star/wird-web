-- وِرد: إعداد تذكير الدعاء تحت تحكم صاحب التطبيق (v63)
-- جدول إعدادات عامة يقرأه السيرفر ويكتبه صاحب التطبيق من صفحة المالك فقط.
-- لا صف افتراضي: غياب الصف يعني «مشتغل الساعة ٩:٣٠ م» كما كان.

create table if not exists public.wird_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.wird_settings enable row level security;

-- لا وصول للعملاء إطلاقًا؛ القراءة والكتابة من السيرفر بمفتاح الخدمة فقط.
revoke all on public.wird_settings from anon, authenticated;
grant all on public.wird_settings to service_role;

comment on table public.wird_settings is 'إعدادات عامة يكتبها السيرفر فقط (تذكير الدعاء وغيره).';
