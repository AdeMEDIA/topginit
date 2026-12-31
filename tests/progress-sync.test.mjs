import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'
import { createServer } from 'vite'
import { PGlite } from '@electric-sql/pglite'

const server = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)), configFile: false, appType:'custom',
  resolve:{alias:{'@':fileURLToPath(new URL('../src',import.meta.url))}},
  define:{'import.meta.env.VITE_SUPABASE_URL':'""','import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':'""','import.meta.env.VITE_SUPABASE_ANON_KEY':'""'},
  server:{middlewareMode:true,hmr:false}, optimizeDeps:{noDiscovery:true},
})
const { reconcileProgress, mergeSyncSnapshots, equalSyncContent, browserProgressCache } = await server.ssrLoadModule('/src/services/progressSync.ts')
const { changeBookmarkSelection } = await server.ssrLoadModule('/src/services/bookmarks.ts')
const { localDate } = await server.ssrLoadModule('/src/services/storage.ts')
const today = localDate()
const now = new Date().toISOString()
const A='00000000-0000-0000-0000-000000000001'
const B='00000000-0000-0000-0000-000000000002'
const result = (id, correct = 1) => ({
  id, courseId:'ana201', courseCode:'ANA 201', courseName:'Anatomy', topicIds:['upper-limb'],
  score:correct*50, correct, total:2, timeTaken:18, mode:'exam', answers:{0:'A',1:correct===2?'A':'B'},
  questions:[{question:'One?',options:['Yes','No'],answer:'A'},{question:'Two?',options:['Yes','No'],answer:'A'}],
  createdAt:now,
})
const daily = (id, score) => ({id,gameId:'daily',score,details:score+'/10',createdAt:now,activityDate:today})
function snapshot(owner=A, sessions=[], games=[], bookmarks=[], extra={}) {
  const xp=sessions.reduce((sum,item)=>sum+item.correct*10+50,0)+games.reduce((sum,item)=>sum+100+item.score*10,0)
  const coins=sessions.length*5+games.length*20
  return {format:'topg-progress-sync',version:1,accountId:owner,bookmarks,
    progress:{format:'topg-progress',version:1,accountId:owner,exportedAt:now,sessions,games,
      streak:{current:0,longest:0,lastActive:'',history:[]},savedMaterialIds:bookmarks.filter(item=>item.saved).map(item=>item.id).sort(),
      dailyPlayed:games.length?today:null,topicProgress:{},rewards:{xp,coins,achievements:[],lastActive:now},...extra}}
}
function device(initial) {
  let state=structuredClone(initial), active=true, applies=0
  const cache = {active:id=>active&&state.accountId===id,
    capture:()=>structuredClone(state), apply:(id,value)=>{assert.equal(id,state.accountId);state=structuredClone(value);applies++}}
  return {cache,get state(){return state},get applies(){return applies},update:value=>{state=structuredClone(value)},deactivate:()=>{active=false},activate:()=>{active=true}}
}
function fakeRepo() {
  const rows=new Map()
  let writes=0, conflicts=0, offline=false
  return {rows,get writes(){return writes},get conflicts(){return conflicts},setOnline:online=>{offline=!online},
    async load(owner){if(offline)throw new Error('offline');return structuredClone(rows.get(owner)??null)},
    async compareAndSwap(owner,expected,item){if(offline)throw new Error('offline');assert.equal(owner,item.accountId)
      if((rows.get(owner)?.revision??0)!==expected){conflicts++;return null}
      rows.set(owner,{revision:expected+1,snapshot:structuredClone(item)});writes++;return expected+1}}
}
after(()=>server.close())

test('two concurrent devices merge disjoint and shared sessions without duplicated rewards or lost question review',async()=>{
  const repo=fakeRepo()
  const shared=result('shared')
  const first=device(snapshot(A,[shared,result('a')],[daily('daily-a',8)]))
  const second=device(snapshot(A,[shared,result('b',2)],[daily('daily-b',9)]))
  const outcomes=await Promise.all([reconcileProgress(A,repo,first.cache),reconcileProgress(A,repo,second.cache)])
  assert.deepEqual(outcomes,['synced','synced'])
  assert.ok(repo.conflicts>=1,'concurrent writes must exercise revision conflict')
  assert.equal(await reconcileProgress(A,repo,first.cache),'synced')
  assert.equal(await reconcileProgress(A,repo,second.cache),'synced')
  assert.deepEqual(first.state.progress.sessions.map(item=>item.id),['a','b','shared'])
  assert.equal(first.state.progress.sessions[0].questions.length,2)
  assert.equal(first.state.progress.games.length,2)
  // 60 + 70 + 60 + max daily reward 190 = 380. Both daily records retained but award only once.
  assert.equal(first.state.progress.rewards.xp,380)
  assert.equal(first.state.progress.rewards.coins,35)
  assert.ok(equalSyncContent(first.state,second.state))
  const writes=repo.writes
  await reconcileProgress(A,repo,first.cache)
  assert.equal(repo.writes,writes,'no redundant write on identical state')
})

test('changes made during an upload are merged and uploaded in a subsequent revision',async()=>{
  const repo=fakeRepo(), first=device(snapshot(A,[result('a')]))
  const original=repo.compareAndSwap.bind(repo)
  let updated=false
  repo.compareAndSwap=async(...args)=>{
    if(!updated){updated=true;first.update(snapshot(A,[result('a'),result('new-during-upload')]))}
    return original(...args)
  }
  assert.equal(await reconcileProgress(A,repo,first.cache),'synced')
  assert.deepEqual(repo.rows.get(A).snapshot.progress.sessions.map(item=>item.id),['a','new-during-upload'])
  assert.equal(repo.rows.get(A).revision,2)
  assert.equal(first.state.progress.rewards.xp,120)
})

test('offline failure retains local and remote history; reconnect merges both',async()=>{
  const repo=fakeRepo()
  const second=device(snapshot(A,[result('remote')]))
  await reconcileProgress(A,repo,second.cache)
  const first=device(snapshot(A,[result('local')]))
  repo.setOnline(false)
  const before=structuredClone(first.state)
  await assert.rejects(reconcileProgress(A,repo,first.cache),/offline/)
  assert.deepEqual(first.state,before)
  assert.equal(repo.rows.get(A).snapshot.progress.sessions.length,1)
  repo.setOnline(true)
  await reconcileProgress(A,repo,first.cache)
  assert.deepEqual(first.state.progress.sessions.map(item=>item.id),['local','remote'])
})

test('signout/account switch mid-request prevents applying prior account history to a different cache',async()=>{
  const repo=fakeRepo(), first=device(snapshot(A,[result('a')]))
  const remote=device(snapshot(A,[result('old-account-remote')]))
  await reconcileProgress(A,repo,remote.cache)
  const original=repo.load.bind(repo)
  repo.load=async id=>{const value=await original(id);first.update(snapshot(B,[result('b')]));return value}
  assert.equal(await reconcileProgress(A,repo,first.cache),'cancelled')
  assert.equal(first.applies,0)
  assert.deepEqual(first.state.progress.sessions.map(item=>item.id),['b'])
})

test('invalid remote owner/contradictory attempt rejects without changing either history',async()=>{
  const repo=fakeRepo(), first=device(snapshot(A,[result('a')]))
  repo.rows.set(A,{revision:1,snapshot:snapshot(B,[result('foreign')])})
  await assert.rejects(reconcileProgress(A,repo,first.cache),/account progress snapshot/)
  assert.equal(first.applies,0)
  repo.rows.set(A,{revision:1,snapshot:snapshot(A,[result('a',2)])})
  await assert.rejects(reconcileProgress(A,repo,first.cache),/conflicting session ID/)
  assert.equal(first.applies,0)
})

test('bookmark tombstones defeat stale saved lists, and a later deliberate re-save syncs',async()=>{
  const repo=fakeRepo()
  const initial=[{id:'note',saved:true,counter:0}]
  const first=device(snapshot(A,[],[],initial))
  const second=device(snapshot(A,[],[],initial))
  await reconcileProgress(A,repo,first.cache)
  first.update(snapshot(A,[],[],changeBookmarkSelection(initial,['note'],[])))
  second.update(snapshot(A,[],[],changeBookmarkSelection(initial,['note'],['note','other'])))
  await Promise.all([reconcileProgress(A,repo,first.cache),reconcileProgress(A,repo,second.cache)])
  await reconcileProgress(A,repo,first.cache)
  assert.deepEqual(first.state.progress.savedMaterialIds,['other'])
  assert.deepEqual(first.state.bookmarks.find(item=>item.id==='note'),{id:'note',saved:false,counter:1})
  first.update(snapshot(A,[],[],changeBookmarkSelection(first.state.bookmarks,['other'],['note','other'])))
  await reconcileProgress(A,repo,first.cache)
  await reconcileProgress(A,repo,second.cache)
  assert.deepEqual(second.state.progress.savedMaterialIds,['note','other'])
  assert.deepEqual(second.state.bookmarks.find(item=>item.id==='note'),{id:'note',saved:true,counter:2})
})

test('browser cache applies only progress fields and preserves cached other accounts',()=>{
  const profile={id:A,name:'Student',email:'student@example.com',faculty:'science',department:'mls',level:'200',semester:'1st',role:'student',xp:0,coins:0,streak:0,lastActive:'',preferences:{theme:'system',notifications:true},onboardingComplete:true}
  const memory=new Map([['topg_user',JSON.stringify(profile)],['topg_profiles',JSON.stringify({[A]:profile,[B]:{id:B,role:'admin',xp:999}})],['topg_results:'+B,JSON.stringify([result('foreign')])]])
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,String(v)),removeItem:k=>memory.delete(k)}})
  let patch
  const cache=browserProgressCache((id,value)=>{assert.equal(id,A);patch=value})
  const synced=mergeSyncSnapshots(snapshot(A,[result('new')]),snapshot(A,[result('new')]))
  // The payload cannot alter account role, email or student details even with arbitrary extra keys.
  synced.progress.role='admin'
  cache.apply(A,synced)
  assert.equal(patch.xp,60)
  assert.equal(JSON.parse(memory.get('topg_user')).role,'student')
  assert.equal(JSON.parse(memory.get('topg_profiles'))[B].xp,999)
  assert.equal(JSON.parse(memory.get('topg_results:'+B))[0].id,'foreign')
  assert.equal(cache.active(B),false)
  cache.apply(B,snapshot(B,[result('injected')]))
  assert.equal(JSON.parse(memory.get('topg_results:'+B))[0].id,'foreign')
})

// Real Postgres-compatible execution: owner-only RLS and compare-and-swap.
const db = new PGlite()
await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid;
  $$;
  grant usage on schema auth, public to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  insert into auth.users values ('${A}'),('${B}');
`)
const migration = await readFile(new URL('../supabase/migrations/005_student_progress_sync.sql',import.meta.url),'utf8')
await db.exec(migration)
await db.exec(migration)
after(()=>db.close())
async function asUser(id, fn, role='authenticated'){
  await db.exec('begin')
  try {
    await db.exec('set local role '+role)
    await db.query("select set_config('request.jwt.claim.sub',$1,true)",[id])
    return await fn()
  } finally { await db.exec('rollback') }
}
const scalar=async(sql,params=[])=>Object.values((await db.query(sql,params)).rows[0])[0]
const save=(rev,data)=>scalar("select save_student_progress_snapshot($1,$2::jsonb)",[rev,JSON.stringify(data)])

test('migration can be reapplied and RPC atomically rejects stale updates',async()=>{
  await asUser(A,async()=>{
    assert.equal(Number(await save(0,snapshot(A,[result('a')]))),1)
    assert.equal(await save(0,snapshot(A,[result('stale')])),null)
    assert.equal(Number(await save(1,snapshot(A,[result('a'),result('b')]))),2)
    assert.equal(await save(1,snapshot(A,[result('stale')])),null)
    const value=await scalar('select snapshot from student_progress_snapshots')
    assert.deepEqual(value.progress.sessions.map(item=>item.id),['a','b'])
  })
})

test('RLS hides other account snapshots and RPC rejects claimed owner IDs',async()=>{
  await asUser(A,async()=>{
    await save(0,snapshot(A,[result('secret')]))
    await db.query("select set_config('request.jwt.claim.sub',$1,true)",[B])
    assert.equal(await scalar('select count(*)::int from student_progress_snapshots'),0)
    assert.equal(Number(await save(0,snapshot(B,[result('own')]))),1)
    assert.equal(await scalar('select count(*)::int from student_progress_snapshots'),1)
    assert.equal(await scalar("select snapshot->>'accountId' from student_progress_snapshots"),B)
  })
  await assert.rejects(asUser(B,()=>save(0,snapshot(A))),/Invalid progress snapshot/)
  await assert.rejects(asUser(A,()=>save(0,{...snapshot(A),progress:{...snapshot(B).progress}})),/Invalid progress snapshot/)
})

test('anonymous and direct unversioned writes are forbidden, even for owner',async()=>{
  await assert.rejects(asUser('',()=>db.query('select * from student_progress_snapshots'),'anon'),/permission denied/)
  await assert.rejects(asUser('',()=>save(0,snapshot(A)),'anon'),/permission denied/)
  await assert.rejects(asUser(A,()=>db.query("insert into student_progress_snapshots(account_id,revision,snapshot) values($1,1,'{}')",[A])),/permission denied/)
  await assert.rejects(asUser(A,()=>db.query("update student_progress_snapshots set snapshot='{}'")),/permission denied/)
  await assert.rejects(asUser(A,()=>db.query("delete from student_progress_snapshots")),/permission denied/)
  await assert.rejects(asUser('',()=>save(0,snapshot(A))),/Authentication required/)
})

test('cached duplicate daily award cannot be mistaken for extra lifetime XP; known legacy baseline persists',()=>{
  const games=[daily('daily-one',8),daily('daily-two',9)]
  const old=snapshot(A,[],games,[],{rewards:{xp:420,coins:43,achievements:[],lastActive:now}})
  // Gross daily XP 370; 50 legitimate historical XP remains.
  const merged=mergeSyncSnapshots(old,old)
  assert.equal(merged.progress.rewards.xp,240)
  assert.equal(merged.progress.rewards.coins,23)
  assert.equal(merged.progress.rewards.legacyXp,50)
  assert.equal(merged.progress.rewards.legacyCoins,3)
  assert.equal(mergeSyncSnapshots(merged,old).progress.rewards.xp,240)
})

test('duplicate identical exam IDs cannot inflate cached XP on sync',()=>{
  const same=result('same')
  const old=snapshot(A,[same,same],[],[],{rewards:{xp:120,coins:10,achievements:[],lastActive:now}})
  const merged=mergeSyncSnapshots(old,old)
  assert.equal(merged.progress.sessions.length,1)
  assert.equal(merged.progress.rewards.xp,60)
  assert.equal(merged.progress.rewards.coins,5)
})
