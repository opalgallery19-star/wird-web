-- وِرد: صفحات القراءة المعتمدة بزمن المكوث
-- شغّل هذا الملف مرة واحدة في Supabase SQL Editor بعد نشر ملفات الموقع الجديدة.
-- الصفحة لا تُحتسب في ترتيب المجتمع ولا في تحديات القراءة إلا إذا مكث صاحبها عليها
-- الوقت المطلوب (٦٠ أو ٩٠ أو ١٢٠ ثانية، يُختار في الإعدادات على الجهاز).
-- صفحات الورد الشخصي تبقى كما هي في wird_user_daily_pages؛ هذا جدول منفصل للاعتماد فقط.

create table if not exists public.wird_credited_pages (
  user_id uuid not null references auth.users(id) on delete cascade,
  stat_date date not null,
  page_number integer not null check (page_number between 1 and 604),
  credited_at timestamptz not null default now(),
  primary key (user_id, stat_date, page_number)
);
create index if not exists wird_credited_pages_date_idx on public.wird_credited_pages(stat_date desc);

-- ترتيب المجتمع: صفحات معتمدة فقط. الحفظ كما هو (آيات مسجّلة).
create or replace function public.get_wird_group_leaderboard(
  p_group_id uuid,
  p_since date
) returns table(user_id uuid, pages_read bigint, memorized_verses bigint)
language sql
security definer
set search_path = ''
as $$
  select m.user_id,
         coalesce((select count(*) from public.wird_credited_pages p
                    where p.user_id = m.user_id and p.stat_date >= p_since), 0)::bigint as pages_read,
         coalesce(sum(s.memorized_verses), 0)::bigint as memorized_verses
  from public.wird_group_members m
  left join public.wird_user_daily_stats s
    on s.user_id = m.user_id and s.stat_date >= p_since
  where m.group_id = p_group_id
  group by m.user_id;
$$;
revoke all on function public.get_wird_group_leaderboard(uuid, date) from public, anon, authenticated;
grant execute on function public.get_wird_group_leaderboard(uuid, date) to service_role;

grant usage on schema public to service_role;
grant all privileges on public.wird_credited_pages to service_role;
