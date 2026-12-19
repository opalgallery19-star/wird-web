-- وِرد: تحديات التسبيح داخل المجموعات
-- شغّل هذا الملف مرة واحدة في Supabase SQL Editor بعد نشر ملفات الموقع الجديدة.
-- التحدي يعرض أعدادًا مطلقة فقط (لا نِسب): عدد من الهدف وما بقي.
-- القراءة تُقرأ من إحصائيات الصفحات المسجّلة، والحفظ من الآيات المسجّلة، والتسبيح من عدّاد التحدي.

create table if not exists public.wird_challenges (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.wird_groups(id) on delete cascade,
  owner_id uuid references auth.users(id) on delete set null,
  name text not null check (char_length(name) between 2 and 60),
  -- نوع التحدي: تسبيح أو قراءة أو حفظ أو نوع يكتبه المالك بنفسه.
  kind text not null default 'tasbeeh' check (kind in ('tasbeeh','read','hifz','other')),
  unit text check (unit is null or char_length(unit) between 1 and 24),
  target_count integer not null check (target_count between 1 and 1000000),
  days integer not null check (days between 1 and 90),
  starts_on date not null,
  ends_on date not null,
  created_at timestamptz not null default now()
);
create index if not exists wird_challenges_group_idx on public.wird_challenges(group_id, ends_on desc);

create table if not exists public.wird_challenge_progress (
  challenge_id uuid not null references public.wird_challenges(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  taps integer not null default 0 check (taps >= 0),
  updated_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
create index if not exists wird_challenge_progress_user_idx on public.wird_challenge_progress(user_id);

-- تقدم الشخص في تحدي واحد، بأعداد مطلقة: المنجز والهدف وما بقي.
-- قراءة: صفحات مسجّلة داخل مدة التحدي. حفظ: آيات مسجّلة. تسبيح/أخرى: عدّاد التحدي.
create or replace function public.get_wird_challenge(p_challenge_id uuid, p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.wird_challenges;
  done_count integer := 0;
  members integer;
begin
  select * into c from public.wird_challenges where id = p_challenge_id;
  if c.id is null then return null; end if;

  if c.kind = 'read' then
    -- صفحات معتمدة بزمن المكوث فقط، لا كل صفحة فُتحت
    select count(*) into done_count from public.wird_credited_pages
      where user_id = p_user_id and stat_date between c.starts_on and c.ends_on;
  elsif c.kind = 'hifz' then
    select coalesce(sum(memorized_verses), 0) into done_count from public.wird_user_daily_stats
      where user_id = p_user_id and stat_date between c.starts_on and c.ends_on;
  else
    select coalesce(taps, 0) into done_count from public.wird_challenge_progress
      where challenge_id = p_challenge_id and user_id = p_user_id;
  end if;
  done_count := coalesce(done_count, 0);

  select count(*) into members from public.wird_challenge_progress where challenge_id = p_challenge_id;
  return jsonb_build_object(
    'id', c.id,
    'name', c.name,
    'kind', c.kind,
    'unit', c.unit,
    'target', c.target_count,
    'days', c.days,
    'startsOn', c.starts_on,
    'endsOn', c.ends_on,
    'members', members,
    'done', done_count,
    'remaining', greatest(0, c.target_count - done_count)
  );
end;
$$;
grant execute on function public.get_wird_challenge(uuid, uuid) to service_role;

-- زيادة عدّاد التحدي بضغطة أو أكثر، وإرجاع العدد الجديد.
-- للتسبيح والنوع الحر فقط؛ القراءة والحفظ يُحسبان من الإحصائيات المسجّلة ولا عدّاد يدوي لهما.
create or replace function public.increment_wird_challenge(p_challenge_id uuid, p_user_id uuid, p_delta integer default 1)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.wird_challenges;
  total integer;
begin
  select * into c from public.wird_challenges where id = p_challenge_id;
  if c.id is null then return null; end if;
  if c.kind not in ('tasbeeh','other') then return null; end if;
  if p_delta is null or p_delta < 0 or p_delta > 5000 then return null; end if;
  insert into public.wird_challenge_progress(challenge_id, user_id, taps)
    values (p_challenge_id, p_user_id, p_delta)
  on conflict (challenge_id, user_id) do update
    set taps = public.wird_challenge_progress.taps + p_delta, updated_at = now();
  select taps into total from public.wird_challenge_progress
    where challenge_id = p_challenge_id and user_id = p_user_id;
  return total;
end;
$$;
grant execute on function public.increment_wird_challenge(uuid, uuid, integer) to service_role;

grant usage on schema public to service_role;
grant all privileges on public.wird_challenges, public.wird_challenge_progress to service_role;

-- ترتيب المجتمع من التحديات فقط، لا من ورد الشخص الخاص.
-- القراءة: صفحات معتمدة بزمن المكوث داخل أي تحدي قراءة يغطي المدة.
-- الحفظ: آيات مسجّلة داخل أي تحدي حفظ يغطي المدة. الصفحة أو الآية تُحسب مرة واحدة
-- حتى لو تداخل تحديان في التاريخ نفسه.
create or replace function public.get_wird_challenge_leaderboard(
  p_group_id uuid,
  p_kind text,
  p_since date,
  p_until date
) returns table(user_id uuid, done bigint)
language sql
security definer
set search_path = ''
as $$
  with ch as (
    select c.id, c.starts_on, c.ends_on
    from public.wird_challenges c
    where c.group_id = p_group_id and c.kind = p_kind
      and c.starts_on <= p_until and c.ends_on >= p_since
  ),
  credited as (
    select distinct p.user_id, p.stat_date, p.page_number
    from public.wird_credited_pages p
    join ch on p.stat_date between ch.starts_on and ch.ends_on
    where p.stat_date between p_since and p_until
  ),
  verses as (
    select distinct s.user_id, s.stat_date, s.memorized_verses
    from public.wird_user_daily_stats s
    join ch on s.stat_date between ch.starts_on and ch.ends_on
    where s.stat_date between p_since and p_until
  )
  select m.user_id,
    case when p_kind = 'read'
      then coalesce((select count(*) from credited c where c.user_id = m.user_id), 0)::bigint
      else coalesce((select sum(v.memorized_verses) from verses v where v.user_id = m.user_id), 0)::bigint
    end as done
  from public.wird_group_members m
  where m.group_id = p_group_id;
$$;
revoke all on function public.get_wird_challenge_leaderboard(uuid, text, date, date) from public, anon, authenticated;
grant execute on function public.get_wird_challenge_leaderboard(uuid, text, date, date) to service_role;
