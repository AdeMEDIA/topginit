import test, { after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

let memory = new Map()
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,String(v)),removeItem:k=>memory.delete(k)}})
const server=await createServer({root:fileURLToPath(new URL('../',import.meta.url)),configFile:false,appType:'custom',
  resolve:{alias:{'@':fileURLToPath(new URL('../src',import.meta.url))}},
  define:{'import.meta.env.VITE_SUPABASE_URL':'""','import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':'""','import.meta.env.VITE_SUPABASE_ANON_KEY':'""'},
  server:{middlewareMode:true,hmr:false},optimizeDeps:{noDiscovery:true}})
after(()=>server.close())
const reading=await server.ssrLoadModule('/src/services/libraryReadingProgress.ts')
const db=await server.ssrLoadModule('/src/services/db.ts')
const {exportProgressBackup,mergeProgressBackups,parseProgressBackup}=await server.ssrLoadModule('/src/services/progressBackup.ts')
const {authorizedStudyNotes,exactTopicNote,buildRevisionCards,weakTopicAccuracy,questionTopicId,revisionUrl}=await server.ssrLoadModule('/src/services/revisionLinks.ts')
const user={id:'account-a',name:'Student',email:'fixture@example.com',faculty:'science',department:'mls',level:'200',semester:'1st',role:'student',xp:0,coins:0,streak:0,lastActive:'',preferences:{theme:'system',notifications:true},onboardingComplete:true}
const other={...user,id:'account-b'}
const time=new Date().toISOString()
const progressKey='topg_progress:'+user.id
function activate(profile=user,progress={}){
  memory=new Map([['topg_user',JSON.stringify(profile)],['topg_profiles',JSON.stringify({[profile.id]:profile})],['topg_progress:'+profile.id,JSON.stringify(progress)]])
}
beforeEach(()=>activate())
const open=(course,topic,layer)=>reading.openLibraryTopic(user.id,course,topic,layer)
const complete=(course,topic,value)=>reading.setLibraryTopicComplete(user.id,course,topic,value)
const current=()=>reading.getLibraryReadingProgress(user.id)
const material=(id,overrides={})=>({id,title:'Shoulder girdle – Quick Revision',kind:'note',description:'Published revision summary',body:'Recall the existing point.\n\n- First source point\n- Second source point\n\nReference: source text',courseId:'ana201',topicId:'upper-bones',filePath:null,fileName:null,fileSize:null,published:true,updatedAt:time,...overrides})
const settings={id:'current',sessionName:'2026/27',semester:'1st',levelSemesters:{},revision:1,updatedAt:time,publishedCourseIds:['ana201']}

test('opening a reader records resume and read status only; explicit review can be undone',()=>{
  open('ana201','upper-bones','quick')
  assert.deepEqual(current().lastRead,{courseId:'ana201',topicId:'upper-bones',layer:'quick'})
  assert.equal(current().readTopics['ana201:upper-bones'],true)
  assert.equal(current().completedTopics['ana201:upper-bones'],undefined)
  complete('ana201','upper-bones',true)
  assert.equal(current().completedTopics['ana201:upper-bones'],true)
  complete('ana201','upper-bones',false)
  assert.equal(current().completedTopics['ana201:upper-bones'],false)
  assert.equal(current().readTopics['ana201:upper-bones'],true)
  open('ana201','lower-bones','core')
  assert.deepEqual(current().lastRead,{courseId:'ana201',topicId:'lower-bones',layer:'core'})
  assert.equal(reading.libraryResumeUrl(current().lastRead),'/app/library/ana201/lower-bones?layer=core')
  open('ana201','lower-bones','material-note-123')
  assert.equal(reading.libraryResumeUrl(current().lastRead),'/app/library/ana201/lower-bones#material-note-123')
  const previous=memory.get(progressKey)
  open('ana201','lower-bones','material-note-123')
  assert.equal(memory.get(progressKey),previous,'same route must not loop or continuously sync')
})

test('reading state merges using the deployed existing topicProgress snapshot format',()=>{
  activate(user,{ana201:{'upper-bones':{completed:2,correct:3,total:4,lastAttempt:time}}})
  open('ana201','upper-bones','quick')
  complete('ana201','upper-bones',true)
  const first=exportProgressBackup(user)
  // Second device already pulled the first snapshot; updates its resume and explicitly undoes.
  activate(user,first.topicProgress)
  open('ana201','lower-bones','core')
  complete('ana201','upper-bones',false)
  const second=exportProgressBackup(user)
  const merged=mergeProgressBackups(parseProgressBackup(first),parseProgressBackup(second))
  const state=reading.readingStateFromProgress(merged.topicProgress)
  assert.equal(state.completedTopics['ana201:upper-bones'],false)
  assert.equal(state.readTopics['ana201:upper-bones'],true)
  assert.equal(state.readTopics['ana201:lower-bones'],true)
  assert.equal(state.lastRead.topicId,'lower-bones')
  assert.equal(merged.topicProgress.ana201['upper-bones'].correct,3)
  assert.equal(merged.sessions.length,0)
  assert.equal(merged.rewards.xp,0)
  assert.deepEqual(weakTopicAccuracy(merged.sessions),[])
  assert.deepEqual(Object.keys(db.getProgress()),['ana201'])
  db.updateProgress('ana201','upper-bones',1,2)
  assert.equal(reading.getLibraryReadingProgress(user.id).lastRead.topicId,'lower-bones')
})

test('old snapshot without reading namespace still merges; read progress isolated by signed-in account',()=>{
  const old=exportProgressBackup(user)
  open('ana201','upper-bones','deep')
  const fresh=exportProgressBackup(user)
  const merged=mergeProgressBackups(old,fresh)
  assert.equal(reading.readingStateFromProgress(merged.topicProgress).lastRead.layer,'deep')
  memory.set('topg_user',JSON.stringify(other))
  assert.deepEqual(reading.getLibraryReadingProgress(user.id),{completedTopics:{},readTopics:{}})
  assert.throws(()=>open('ana201','upper-bones','core'),/Sign in/)
  const original=memory.get(progressKey)
  reading.openLibraryTopic(other.id,'ana201','lower-bones','quick')
  assert.equal(memory.get(progressKey),original)
  assert.equal(reading.getLibraryReadingProgress(other.id).lastRead.topicId,'lower-bones')
})

test('malformed cache and invalid topic/layer are refused without overwriting other progress',()=>{
  assert.throws(()=>open('unknown','missing','quick'),/not available/)
  assert.throws(()=>open('ana201','upper-bones','invalid'),/not available/)
  memory.set(progressKey,'not JSON')
  assert.throws(()=>open('ana201','upper-bones','quick'))
  assert.equal(memory.get(progressKey),'not JSON')
})

test('flashcards and exact note links derive only from authorized existing published material',()=>{
  const notes=authorizedStudyNotes([
    material('quick-1'),material('core-1',{title:'Shoulder girdle – Study notes'}),
    material('unpublished',{published:false}),material('wrong-course',{courseId:'bio101',topicId:'general'}),
    material('doc',{kind:'document'}),material('wrong-topic',{topicId:'not-real'}),
    material('unlinked',{topicId:undefined}),material('source-only',{body:'Reference: only source'}),
  ],user,settings)
  assert.deepEqual(notes.map(note=>note.id),['quick-1','core-1','source-only'])
  assert.equal(exactTopicNote(notes,'ana201','upper-bones'),'/app/library/ana201/upper-bones#material-core-1')
  assert.equal(exactTopicNote(notes,'ana201','lower-bones'),undefined)
  const cards=buildRevisionCards(notes)
  assert.equal(cards.length,1)
  assert.equal(cards[0].noteUrl,'/app/library/ana201/upper-bones#material-quick-1')
  assert.equal(cards[0].blocks.some(block=>block.kind==='source'),false)
  assert.ok(cards[0].blocks.some(block=>block.kind==='bullets'&&block.items[0]==='First source point'))
  assert.equal(revisionUrl('ana201','upper-bones'),'/app/games/revision?course=ana201&topic=upper-bones')
  assert.deepEqual(authorizedStudyNotes(notes,{...user,department:'bio'},settings),[])
})

test('weak topic statistics count actual tagged questions and do not guess untagged multi-topic records',()=>{
  const q=(topicId,answer='A')=>({question:'Fixture',options:['A','B'],answer,topicId})
  const result={id:'r1',courseId:'ana201',courseCode:'ANA 201',courseName:'Anatomy',mode:'practice',score:25,correct:1,total:4,timeTaken:10,createdAt:time,topicIds:['upper-bones','lower-bones'],questions:[q('upper-bones'),q('upper-bones'),q('lower-bones'),q(undefined)],answers:{0:'A',1:'B',2:'B',3:'B'}}
  const legacy={...result,id:'r2',topicIds:['upper-bones'],questions:undefined,correct:0,total:2,score:0}
  assert.equal(questionTopicId(result,result.questions[3]),undefined)
  assert.equal(questionTopicId(legacy), 'upper-bones')
  const weak=weakTopicAccuracy([result,legacy])
  assert.deepEqual(weak.map(t=>[t.topicId,t.correct,t.total,t.avg]),[['lower-bones',0,1,0],['upper-bones',1,4,25]])
  open('ana201','upper-bones','quick');complete('ana201','upper-bones',true)
  assert.deepEqual(weakTopicAccuracy([result,legacy]),weak)
})
