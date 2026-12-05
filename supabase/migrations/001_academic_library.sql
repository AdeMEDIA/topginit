-- TopG shared academic settings and library.
-- Run once in the Supabase SQL editor before importing content.
begin;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  faculty text not null default '',
  department text not null default '',
  level text not null default '100' check (level in ('100','200','300','400','500')),
  onboarding_complete boolean not null default false
);
create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.profiles enable row level security;
alter table public.admins enable row level security;
revoke all on public.profiles, public.admins from anon, authenticated;
grant select on public.profiles, public.admins to authenticated;
grant update (name, faculty, department, level, onboarding_complete) on public.profiles to authenticated;
create policy own_profile_read on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy own_profile_update on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy own_admin_status on public.admins for select to authenticated using (user_id = (select auth.uid()));

create function public.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.admins where user_id = auth.uid());
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, name)
  values (new.id, left(coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), 'Student'), 120));
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public;
create trigger topg_new_user after insert on auth.users for each row execute function public.handle_new_user();

create table public.academic_settings (
  id text primary key default 'current' check (id = 'current'),
  session_name text not null default '' check (char_length(session_name) <= 40),
  semester text not null default '1st' check (semester in ('1st','2nd')),
  level_semesters jsonb not null default '{}' check (jsonb_typeof(level_semesters) = 'object'),
  revision integer not null default 0,
  updated_at timestamptz
);
insert into public.academic_settings(id) values ('current');
alter table public.academic_settings enable row level security;
revoke all on public.academic_settings from anon, authenticated;
grant select on public.academic_settings to authenticated;
create policy academic_read on public.academic_settings for select to authenticated using (true);
-- Writes only through the revision-checked, admin-only function below.

create table public.academic_audit (
  id uuid primary key default gen_random_uuid(),
  actor uuid not null references auth.users(id),
  before_settings jsonb not null,
  after_settings jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.academic_audit enable row level security;
revoke all on public.academic_audit from anon, authenticated;
grant select on public.academic_audit to authenticated;
create policy audit_admin_read on public.academic_audit for select to authenticated using (public.is_admin());

create function public.set_academic_session(
  p_session_name text, p_semester text, p_level_semesters jsonb, p_expected_revision integer
) returns boolean language plpgsql security definer set search_path = '' as $$
declare previous public.academic_settings; updated public.academic_settings;
begin
  if not public.is_admin() then raise exception 'Administrator access required.' using errcode = '42501'; end if;
  if p_semester is null or p_semester not in ('1st','2nd') or p_session_name is null or char_length(p_session_name) > 40 then
    raise exception 'Invalid academic session.';
  end if;
  if p_level_semesters is null or jsonb_typeof(p_level_semesters) <> 'object' then raise exception 'Invalid level settings.'; end if;
  if exists (
    select 1 from jsonb_each_text(p_level_semesters) as entry
    where entry.key not in ('100','200','300','400','500') or entry.value is null or entry.value not in ('1st','2nd')
  ) then raise exception 'Invalid level semester.'; end if;
  select * into previous from public.academic_settings where id = 'current' for update;
  if previous.revision is distinct from p_expected_revision then return false; end if;
  update public.academic_settings set session_name = trim(p_session_name), semester = p_semester,
    level_semesters = p_level_semesters, revision = revision + 1, updated_at = now()
    where id = 'current' returning * into updated;
  insert into public.academic_audit(actor, before_settings, after_settings) values (auth.uid(), to_jsonb(previous), to_jsonb(updated));
  return true;
end;
$$;
revoke all on function public.set_academic_session(text,text,jsonb,integer) from public;
grant execute on function public.set_academic_session(text,text,jsonb,integer) to authenticated;

create table public.courses (
  id text primary key, code text not null, name text not null,
  level text not null check (level in ('100','200','300','400','500')),
  semester text not null check (semester in ('1st','2nd')),
  faculty text not null, department text not null,
  topics jsonb not null default '[]'
);
alter table public.courses enable row level security;
revoke all on public.courses from anon, authenticated;
grant select on public.courses to authenticated;
create policy course_metadata_read on public.courses for select to authenticated using (true);

create function public.can_access_course(p_course_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.courses c
    join public.profiles p on p.id = auth.uid()
    cross join public.academic_settings s
    where c.id = p_course_id and p.onboarding_complete and c.level = p.level
    and (c.faculty = 'all' or c.faculty = p.faculty)
    and (c.department = 'all' or c.department = p.department)
    and (c.semester = '1st' or coalesce(s.level_semesters->>p.level, s.semester) = '2nd')
  );
$$;
revoke all on function public.can_access_course(text) from public;
grant execute on function public.can_access_course(text) to authenticated;

create table public.question_banks (
  course_id text primary key references public.courses(id),
  questions jsonb not null check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) > 0),
  updated_at timestamptz not null default now()
);
alter table public.question_banks enable row level security;
revoke all on public.question_banks from anon, authenticated;
grant select on public.question_banks to authenticated;
create policy enrolled_questions_read on public.question_banks for select to authenticated
  using (public.can_access_course(course_id) or public.is_admin());

create table public.materials (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 3 and 120),
  description text not null default '' check (char_length(description) <= 240),
  kind text not null check (kind in ('document','note','tip')),
  course_id text references public.courses(id),
  body text not null default '' check (char_length(body) <= 50000),
  file_path text unique,
  file_name text,
  file_size bigint,
  published boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint material_content check (
    (kind = 'document' and file_path is not null and file_size is not null and file_path = id::text || '/document.pdf' and file_name is not null and file_size between 1 and 20971520)
    or (kind in ('note','tip') and char_length(trim(body)) >= 20 and file_path is null and file_name is null and file_size is null)
  )
);
alter table public.materials enable row level security;
revoke all on public.materials from anon, authenticated;
grant select, insert, update, delete on public.materials to authenticated;
create policy materials_read on public.materials for select to authenticated
  using (public.is_admin() or (published and (course_id is null or public.can_access_course(course_id))));
create policy materials_admin_insert on public.materials for insert to authenticated with check (public.is_admin());
create policy materials_admin_update on public.materials for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy materials_admin_delete on public.materials for delete to authenticated using (public.is_admin());

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('materials', 'materials', false, 20971520, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 20971520, allowed_mime_types = array['application/pdf'];
create policy topg_material_download on storage.objects for select to authenticated using (
  bucket_id = 'materials' and (
    public.is_admin() or exists (
      select 1 from public.materials m where m.file_path = name and m.published
      and (m.course_id is null or public.can_access_course(m.course_id))
    )
  )
);
create policy topg_material_upload on storage.objects for insert to authenticated with check (bucket_id = 'materials' and public.is_admin());
create policy topg_material_delete on storage.objects for delete to authenticated using (bucket_id = 'materials' and public.is_admin());
commit;
