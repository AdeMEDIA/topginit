import test, { after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

let memory = new Map()
let failKey = null
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: key => memory.get(key) ?? null,
  setItem: (key, value) => { if (key === failKey) throw new Error('Quota exceeded'); memory.set(key, String(value)) },
  removeItem: key => memory.delete(key),
  clear: () => memory.clear(),
} })
const server = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)), configFile: false, appType: 'custom',
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  server: { middlewareMode: true, hmr: false },
  optimizeDeps: { noDiscovery: true },
})
after(() => server.close())
const { exportProgressBackup, importProgressBackup, parseProgressBackup, mergeProgressBackups } = await server.ssrLoadModule('/src/services/progressBackup.ts')
const { localDate } = await server.ssrLoadModule('/src/services/storage.ts')
const user = {
  id: 'user-a', email: 'student@example.com', name: 'Student', role: 'student', faculty:'science',
  department:'mls', level:'200', semester:'1st', xp:0, coins:0, streak:0, lastActive:'',
  preferences:{theme:'system', notifications:true}, onboardingComplete:true,
}
const date = new Date()
const timestamp = date.toISOString()
const day = localDate(date)
const sample = (id, correct = 1) => ({
  id, courseId:'ana201', courseCode:'ANA 201', courseName:'Anatomy of Upper/Lower Limb',
  topicIds:['upper-limb'], score:correct*50, correct, total:2, timeTaken:18, mode:'exam',
  answers:{0:'A',1:correct === 2 ? 'A' : 'B'},
  questions:[ {question:'First question',options:['Yes','No'],answer:'A'}, {question:'Second question',options:['Yes','No'],answer:'A'} ],
  createdAt:timestamp,
})
const game = (id, score) => ({id, gameId:'timeattack', score, details:score+' correct', createdAt:timestamp})
const dayGame = (id, score) => ({id, gameId:'daily', score, details:score+'/10', createdAt:timestamp})
function store(profile, sessions = [], games = [], saved = [], history = []) {
  const id = profile.id
  const streak = {current:history.length, longest:history.length, lastActive:history.at(-1) ?? '', history}
  memory = new Map(Object.entries({
    topg_user:JSON.stringify(profile), topg_profiles:JSON.stringify({[id]:profile}),
    ['topg_results:'+id]:JSON.stringify(sessions), ['topg_game_results:'+id]:JSON.stringify(games),
    ['topg_streak:'+id]:JSON.stringify(streak), ['topg_saved_materials:'+id]:JSON.stringify(saved),
  }))
}
const file = value => new File([JSON.stringify(value)],'topg-progress.json',{type:'application/json'})
const read = key => JSON.parse(memory.get(key))
beforeEach(() => { failKey=null; store(user) })

test('backup contains only account-bound progress, preserves exact question snapshots and excludes profile/permissions', () => {
  store({...user, xp:60, coins:5},[sample('r1')],[],['guide'],[day])
  const backup=exportProgressBackup({...user, xp:60, coins:5})
  assert.equal(backup.accountId,user.id)
  assert.deepEqual(backup.sessions[0],sample('r1'))
  assert.deepEqual(backup.savedMaterialIds,['guide'])
  assert.equal(backup.profile,undefined)
  assert.ok(!JSON.stringify(backup).includes(user.email))
  assert.ok(!JSON.stringify(backup).includes('"role"'))
})

test('same-account two-device backup merges disjoint and overlapping attempts, reward totals and bookmarks idempotently',async()=>{
  const shared=sample('shared')
  const otherResult=sample('other',2)
  store({...user,xp:60,coins:5},[shared],[],['on-this-phone'],[day])
  const phone=exportProgressBackup({...user,xp:60,coins:5})
  store({...user,xp:145,coins:13},[shared,otherResult],[game('g1',3)],['on-laptop'],[day])
  const laptop=exportProgressBackup({...user,xp:145,coins:13})
  // Include existing and unrelated profile data to verify import cannot replace it.
  memory.set('topg_profiles',JSON.stringify({[user.id]:read('topg_user'),other:{id:'other',xp:999}}))
  const localBefore=new Map(memory)
  store({...user,xp:60,coins:5},[shared],[],['on-this-phone'],[day])
  const patch=await importProgressBackup(file(laptop),user)
  assert.deepEqual([patch.sessionsAdded,patch.gamesAdded,patch.savedAdded],[1,1,1])
  assert.equal(patch.patch.xp,145)
  assert.equal(patch.patch.coins,13)
  assert.deepEqual(read('topg_results:user-a').map(r=>r.id).sort(),['other','shared'])
  assert.deepEqual(read('topg_saved_materials:user-a').sort(),['on-laptop','on-this-phone'])
  assert.equal(read('topg_user').role,'student')
  const second=await importProgressBackup(file(laptop),user)
  assert.deepEqual([second.sessionsAdded,second.gamesAdded,second.savedAdded],[0,0,0])
  assert.equal(second.patch.xp,145)
  assert.equal(second.patch.coins,13)
  const reverse=mergeProgressBackups(laptop,phone)
  assert.equal(reverse.rewards.xp,145)
  assert.equal(reverse.sessions.length,2)
  memory=localBefore
  await importProgressBackup(file(phone),user)
  assert.equal(read('topg_profiles').other.xp,999)
})

test('old TopG exports import without changing role, name, email, academic profile or prefs', async()=>{
  const legacy={exportedAt:timestamp,profile:{...user,role:'admin',name:'Injected',email:'different@example.com',level:'500',xp:60,coins:5},sessions:[sample('r1')],games:[],streak:{current:1,longest:1,lastActive:day,history:[day]}}
  await importProgressBackup(file(legacy),user)
  const current=read('topg_user')
  assert.deepEqual({role:current.role,name:current.name,email:current.email,level:current.level,preferences:current.preferences},{role:user.role,name:user.name,email:user.email,level:user.level,preferences:user.preferences})
  assert.equal(current.xp,60)
  assert.equal(current.coins,5)
})

test('mismatched account, logged-out import and invalid input are rejected before writes',async()=>{
  store({...user,id:'other',xp:60,coins:5},[sample('foreign')])
  const foreign=exportProgressBackup({...user,id:'other',xp:60,coins:5})
  store(user)
  let before=new Map(memory)
  await assert.rejects(importProgressBackup(file(foreign),user),/another account/)
  assert.deepEqual(memory,before)
  const backup=exportProgressBackup(user)
  await assert.rejects(importProgressBackup(file({...backup,sessions:[{id:'bad'}]}),user),/Invalid TopG/)
  assert.deepEqual(memory,before)
  memory.delete('topg_user')
  before=new Map(memory)
  await assert.rejects(importProgressBackup(file(backup),user),/Sign in/)
  assert.deepEqual(memory,before)
})

test('conflicting IDs are rejected without destroying current history',async()=>{
  store({...user,xp:60,coins:5},[sample('same')])
  const backup=exportProgressBackup({...user,xp:60,coins:5})
  const before=new Map(memory)
  const incoming={...backup,sessions:[sample('same',2)]}
  await assert.rejects(importProgressBackup(file(incoming),user),/conflicting session ID/)
  assert.deepEqual(memory,before)
})

test('streak merging recognizes consecutive days and multiple daily attempts earn one daily reward',()=>{
  const yesterday=new Date(date); yesterday.setDate(yesterday.getDate()-1)
  const previous=localDate(yesterday)
  store({...user,xp:150,coins:20},[],[dayGame('game-a',5)],[],[previous])
  const left=exportProgressBackup({...user,xp:150,coins:20})
  store({...user,xp:160,coins:20},[],[dayGame('game-b',6)],[],[day])
  const right=exportProgressBackup({...user,xp:160,coins:20})
  const merged=mergeProgressBackups(left,right)
  assert.equal(merged.streak.current,2)
  assert.equal(merged.streak.longest,2)
  assert.equal(merged.games.length,2)
  assert.equal(merged.rewards.xp,160)
  assert.equal(merged.rewards.coins,20)
  assert.equal(merged.dailyPlayed,day)
  assert.equal(mergeProgressBackups(merged,right).rewards.xp,160)
})

test('storage errors roll back attempted writes; damaged local records are not overwritten',async()=>{
  const incoming=exportProgressBackup(user)
  const next={...incoming,sessions:[sample('new')],rewards:{...incoming.rewards,xp:60,coins:5}}
  const before=new Map(memory)
  failKey='topg_bookmark_changes:user-a'
  await assert.rejects(importProgressBackup(file(next),user),/enough storage/)
  assert.deepEqual(memory,before)
  failKey=null
  memory.set('topg_results:user-a','not JSON')
  const damaged=new Map(memory)
  await assert.rejects(importProgressBackup(file(next),user),/Existing progress could not be read/)
  assert.deepEqual(memory,damaged)
})

test('unexplained legacy XP and coins are preserved rather than doubled on repeated merge',()=>{
  store({...user,xp:100,coins:7},[sample('shared')])
  const a=exportProgressBackup({...user,xp:100,coins:7})
  const b=parseProgressBackup({...a,rewards:{...a.rewards,xp:120,coins:11,legacyXp:undefined,legacyCoins:undefined}})
  const merged=mergeProgressBackups(a,b)
  assert.equal(merged.rewards.xp,120)
  assert.equal(merged.rewards.coins,11)
  assert.equal(mergeProgressBackups(merged,b).rewards.xp,120)
})


test('switching account while reading a file is rejected without changing either account',async()=>{
  const backup=exportProgressBackup(user)
  let resolveFile
  const incoming={size:1,text:()=>new Promise(resolve=>{resolveFile=resolve})}
  const pending=importProgressBackup(incoming,user)
  store({...user,id:'user-b'})
  const before=new Map(memory)
  resolveFile(JSON.stringify(backup))
  await assert.rejects(pending,/Sign in/)
  assert.deepEqual(memory,before)
})

test('long historical streaks beyond the 365 day history cap remain intact',()=>{
  const backup=exportProgressBackup(user)
  const long={...backup,streak:{current:500,longest:500,lastActive:day,history:[day]}}
  const merged=mergeProgressBackups(long,backup)
  assert.equal(merged.streak.current,500)
  assert.equal(merged.streak.longest,500)
})
