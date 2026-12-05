-- Apply after 001; keep automatic RLS internal and index referencing columns.
begin;

do $$
begin
  if pg_catalog.to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;

create index if not exists academic_audit_actor_idx on public.academic_audit (actor);
create index if not exists materials_course_id_idx on public.materials (course_id);

commit;
