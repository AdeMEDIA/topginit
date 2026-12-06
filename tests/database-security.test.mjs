import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const student = '00000000-0000-0000-0000-000000000001'
const admin = '00000000-0000-0000-0000-000000000002'
const other = '00000000-0000-0000-0000-000000000003'
await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users(id uuid primary key, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  $$;
  grant usage on schema auth, public to authenticated, anon;
  grant execute on function auth.uid() to authenticated, anon;
  create schema storage;
  create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects(id uuid default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant usage on schema storage to authenticated, anon;
  grant select, insert, delete on storage.objects to authenticated;
`)
await db.exec(await readFile(new URL('../supabase/migrations/001_academic_library.sql', import.meta.url), 'utf8'))
await db.exec(await readFile(new URL('../supabase/migrations/003_course_figures.sql', import.meta.url), 'utf8'))
await db.exec(await readFile(new URL('../supabase/migrations/004_allow_hyphenated_figure_topics.sql', import.meta.url), 'utf8'))
await db.exec(`
  insert into auth.users(id, raw_user_meta_data) values
    ('${student}','{"name":"Student"}'), ('${admin}','{"name":"Admin"}'), ('${other}','{"name":"Other"}');
  update public.profiles set faculty = 'science', department = 'mls', onboarding_complete = true;
  update public.profiles set department = 'bio' where id = '${other}';
  insert into public.admins values ('${admin}');
  insert into public.courses values
    ('mls101','MLS 101','First semester','100','1st','science','mls','[]'),
    ('mls102','MLS 102','Second semester','100','2nd','science','mls','[]');
  insert into public.question_banks(course_id,questions) values
    ('mls101','[{"question":"First?","options":["A","B"],"answer":"A"}]'),
    ('mls102','[{"question":"Second?","options":["A","B"],"answer":"B"}]');
  insert into public.materials(id,title,kind,course_id,body,published) values
    ('10000000-0000-0000-0000-000000000001','General guide','tip',null,'A published general study guide.',true),
    ('10000000-0000-0000-0000-000000000002','Draft guide','note',null,'An unpublished general study note.',false),
    ('10000000-0000-0000-0000-000000000003','Second semester note','note','mls102','This note belongs to second semester.',true);
  insert into public.materials(id,title,kind,course_id,file_path,file_name,file_size,published) values
    ('20000000-0000-0000-0000-000000000001','First PDF','document','mls101','20000000-0000-0000-0000-000000000001/document.pdf','first.pdf',100,true),
    ('20000000-0000-0000-0000-000000000002','Second PDF','document','mls102','20000000-0000-0000-0000-000000000002/document.pdf','second.pdf',100,true);
  insert into storage.objects(bucket_id,name) values
    ('materials','20000000-0000-0000-0000-000000000001/document.pdf'),
    ('materials','20000000-0000-0000-0000-000000000002/document.pdf');
`)
after(() => db.close())
async function asUser(id, fn, role = 'authenticated') {
  await db.exec('begin')
  try {
    await db.exec('set local role ' + role)
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [id])
    return await fn()
  } finally { await db.exec('rollback') }
}
const scalar = async (sql, params = []) => Object.values((await db.query(sql, params)).rows[0])[0]
const switchUser = id => db.query("select set_config('request.jwt.claim.sub', $1, true)", [id])

test('database denies locked questions and materials, including direct storage reads', async () => {
  await asUser(student, async () => {
    assert.deepEqual((await db.query('select course_id from question_banks')).rows, [{ course_id: 'mls101' }])
    assert.equal(await scalar("select count(*)::int from materials where course_id = 'mls102'"), 0)
    assert.equal(await scalar('select count(*)::int from storage.objects'), 1)
    assert.equal(await scalar("select count(*)::int from materials where not published"), 0)
  })
  assert.equal(await scalar("select public from storage.buckets where id = 'materials'"), false)
})

test('students cannot set semesters or write settings directly', async () => {
  await assert.rejects(asUser(student, () => db.query("select set_academic_session('2026/2027','2nd','{}',0)")), /Administrator access required/)
  await assert.rejects(asUser(student, () => db.query("update academic_settings set semester='2nd'")), /permission denied/)
})

test('students cannot grant themselves admin or edit another profile', async () => {
  await assert.rejects(asUser(student, () => db.query('insert into admins values ($1)', [student])), /permission denied/)
  await asUser(student, async () => {
    assert.equal(await scalar('select is_admin()'), false)
    assert.equal((await db.query("update profiles set name='Changed' where id=$1 returning id", [other])).rows.length, 0)
    assert.equal((await db.query('select id from profiles')).rows.length, 1)
  })
})

test('admin activation opens second-semester content while retaining first semester', async () => {
  await asUser(admin, async () => {
    assert.equal(await scalar("select set_academic_session('2026/2027','2nd','{}',0)"), true)
    assert.equal(await scalar('select count(*)::int from academic_audit'), 1)
    await switchUser(student)
    assert.equal(await scalar('select count(*)::int from question_banks'), 2)
    assert.equal(await scalar('select count(*)::int from storage.objects'), 2)
    assert.equal(await scalar("select count(*)::int from materials where course_id='mls102'"), 2)
  })
})

test('level overrides and enrolment are enforced in the database', async () => {
  await asUser(admin, async () => {
    await db.query("select set_academic_session('2026/2027','2nd',$1,0)", [{100:'1st',200:'2nd'}])
    await switchUser(student)
    assert.equal(await scalar("select can_access_course('mls102')"), false)
    await switchUser(other)
    assert.equal(await scalar("select can_access_course('mls101')"), false)
    assert.equal(await scalar('select count(*)::int from question_banks'), 0)
  })
})

test('semester changes reject invalid input and stale revisions', async () => {
  await assert.rejects(asUser(admin, () => db.query("select set_academic_session('x','2nd',$1,0)", [{100:null}])), /Invalid level semester/)
  await assert.rejects(asUser(admin, () => db.query("select set_academic_session('x','3rd','{}',0)")), /Invalid academic session/)
  await asUser(admin, async () => {
    assert.equal(await scalar("select set_academic_session('x','2nd','{}',null)"), false)
    assert.equal(await scalar("select set_academic_session('x','2nd','{}',0)"), true)
    assert.equal(await scalar("select set_academic_session('x','1st','{}',0)"), false)
    assert.equal(await scalar('select semester from academic_settings'), '2nd')
    assert.equal(await scalar('select count(*)::int from academic_audit'), 1)
  })
})

test('only admins can publish or upload; unpublishing removes download access', async () => {
  await assert.rejects(asUser(student, () => db.query("insert into materials(title,kind,body) values ('Fake','tip','This should not be published by a student.')")), /row-level security/)
  await assert.rejects(asUser(student, () => db.query("insert into storage.objects(bucket_id,name) values ('materials','fake.pdf')")), /row-level security/)
  await asUser(admin, async () => {
    await db.query("update materials set published=false where title='First PDF'")
    await switchUser(student)
    assert.equal(await scalar('select count(*)::int from storage.objects'), 0)
  })
})

test('anonymous requests cannot read private content or call admin functions', async () => {
  await assert.rejects(asUser('', () => db.query('select * from question_banks'), 'anon'), /permission denied/)
  await assert.rejects(asUser('', () => db.query("select set_academic_session('x','2nd','{}',0)"), 'anon'), /permission denied/)
})

test('document records require an actual file path and size', async () => {
  await assert.rejects(asUser(admin, () => db.query("insert into materials(title,kind,file_name) values ('Missing PDF','document','missing.pdf')")), /material_content/)
})

test('course figures require enrolment to read and a valid course topic to publish', async () => {
  const id = 'a'.repeat(64)
  const image = '/9j/' + 'A'.repeat(40)
  await db.exec(`update public.courses set topics = '[{"id":"intro-topic"}]' where id = 'mls101'`)
  const insert = topic => db.query('insert into public.course_figures values ($1, $2, $3, 0, $4, $5)', [id, 'mls101', topic, 'Tissue diagram', image])
  await asUser(student, async () => assert.rejects(insert('intro-topic'), /row-level security/))
  await asUser(admin, async () => assert.rejects(insert('unknown'), /row-level security/))
  await asUser(admin, async () => {
    await insert('intro-topic')
    await switchUser(student)
    assert.equal(await scalar('select count(*)::int from public.course_figures'), 1)
    await switchUser(other)
    assert.equal(await scalar('select count(*)::int from public.course_figures'), 0)
  })
})
