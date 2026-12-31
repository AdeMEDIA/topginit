-- Private, revisioned study progress. Run before deploying the sync-aware frontend.
-- Existing profiles, content, admin permissions and account rows remain untouched.
begin;

create table if not exists public.student_progress_snapshots (
  account_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null check (revision >= 1),
  snapshot jsonb not null,
  updated_at timestamptz not null default now(),
  constraint student_progress_snapshot_object check (jsonb_typeof(snapshot) = 'object'),
  constraint student_progress_snapshot_size check (octet_length(snapshot::text) <= 8388608)
);

alter table public.student_progress_snapshots enable row level security;
revoke all on public.student_progress_snapshots from public, anon, authenticated;
grant select on public.student_progress_snapshots to authenticated;
drop policy if exists student_progress_snapshot_own_select on public.student_progress_snapshots;
create policy student_progress_snapshot_own_select on public.student_progress_snapshots
  for select to authenticated using ((select auth.uid()) = account_id);

-- Writes are permitted only by this compare-and-swap function. The account is
-- taken from the authenticated session, never from a request-supplied UUID.
-- A null return means another device won the revision; the caller must fetch
-- the new snapshot, merge its local attempts, and retry.
create or replace function public.save_student_progress_snapshot(
  p_expected_revision bigint,
  p_snapshot jsonb
) returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  owner_id uuid := auth.uid();
  next_revision bigint;
begin
  if owner_id is null then
    raise exception 'Authentication required';
  end if;
  if p_expected_revision is null or p_expected_revision < 0 then
    raise exception 'Invalid progress revision';
  end if;
  if jsonb_typeof(p_snapshot) is distinct from 'object'
    or p_snapshot->>'format' is distinct from 'topg-progress-sync'
    or p_snapshot->>'version' is distinct from '1'
    or p_snapshot->>'accountId' is distinct from owner_id::text
    or jsonb_typeof(p_snapshot->'progress') is distinct from 'object'
    or p_snapshot->'progress'->>'format' is distinct from 'topg-progress'
    or p_snapshot->'progress'->>'version' is distinct from '1'
    or p_snapshot->'progress'->>'accountId' is distinct from owner_id::text
    or jsonb_typeof(p_snapshot->'progress'->'sessions') is distinct from 'array'
    or jsonb_typeof(p_snapshot->'progress'->'games') is distinct from 'array'
    or jsonb_typeof(p_snapshot->'progress'->'streak') is distinct from 'object'
    or jsonb_typeof(p_snapshot->'progress'->'savedMaterialIds') is distinct from 'array'
    or jsonb_typeof(p_snapshot->'progress'->'topicProgress') is distinct from 'object'
    or jsonb_typeof(p_snapshot->'progress'->'rewards') is distinct from 'object'
    or jsonb_typeof(p_snapshot->'bookmarks') is distinct from 'array'
    or octet_length(p_snapshot::text) > 8388608 then
    raise exception 'Invalid progress snapshot';
  end if;

  if p_expected_revision = 0 then
    insert into public.student_progress_snapshots (account_id, revision, snapshot)
      values (owner_id, 1, p_snapshot)
      on conflict (account_id) do nothing
      returning revision into next_revision;
  else
    update public.student_progress_snapshots
      set revision = revision + 1, snapshot = p_snapshot, updated_at = now()
      where account_id = owner_id and revision = p_expected_revision
      returning revision into next_revision;
  end if;
  return next_revision;
end;
$$;

revoke all on function public.save_student_progress_snapshot(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.save_student_progress_snapshot(bigint, jsonb) to authenticated;

commit;
