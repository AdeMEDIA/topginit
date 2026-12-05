create table if not exists public.course_figures (
  id text primary key check (id ~ '^[a-f0-9]{64}$'),
  course_id text not null references public.courses(id),
  topic_id text not null check (topic_id ~ '^[a-z][a-z0-9_]{0,79}$'),
  position integer not null check (position between 0 and 10000),
  caption text not null check (char_length(trim(caption)) between 3 and 240),
  image_base64 text not null check (char_length(image_base64) between 32 and 240000 and image_base64 like '/9j/%')
);
create index if not exists course_figures_topic_order on public.course_figures(course_id, topic_id, position);
alter table public.course_figures enable row level security;
revoke all on public.course_figures from anon, authenticated;
grant select, insert, update on public.course_figures to authenticated;

drop policy if exists course_figures_read on public.course_figures;
create policy course_figures_read on public.course_figures for select to authenticated
  using (public.is_admin() or public.can_access_course(course_id));

drop policy if exists course_figures_admin_insert on public.course_figures;
create policy course_figures_admin_insert on public.course_figures for insert to authenticated
  with check (public.is_admin() and exists (
    select 1 from public.courses c where c.id = course_id and c.topics @> jsonb_build_array(jsonb_build_object('id', topic_id))
  ));

drop policy if exists course_figures_admin_update on public.course_figures;
create policy course_figures_admin_update on public.course_figures for update to authenticated
  using (public.is_admin()) with check (public.is_admin() and exists (
    select 1 from public.courses c where c.id = course_id and c.topics @> jsonb_build_array(jsonb_build_object('id', topic_id))
  ));
