import test, { after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('../', import.meta.url))
const memory = new Map()
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: key => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, String(value)),
  removeItem: key => memory.delete(key),
  clear: () => memory.clear(),
} })
const server = await createServer({
  root, configFile: false, appType: 'custom',
  define: {
    'import.meta.env.VITE_SUPABASE_URL': '""',
    'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': '""',
    'import.meta.env.VITE_SUPABASE_ANON_KEY': '""',
  },
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  server: { middlewareMode: true, hmr: false },
  optimizeDeps: { noDiscovery: true },
})
after(() => server.close())
const auth = await server.ssrLoadModule('/src/services/auth.ts')
const db = await server.ssrLoadModule('/src/services/db.ts')
const games = await server.ssrLoadModule('/src/services/games.ts')
const streak = await server.ssrLoadModule('/src/services/streak.ts')
const storage = await server.ssrLoadModule('/src/services/storage.ts')
const questions = await server.ssrLoadModule('/src/services/questions.ts')
const { COURSES } = await server.ssrLoadModule('/src/data/courses.ts')
beforeEach(() => memory.clear())

const sample = () => ({
  id: 'result-1', courseId: 'gst102', courseCode: 'GST 102', courseName: 'Use of English II',
  topicIds: ['grammar'], score: 50, correct: 1, total: 2, timeTaken: 20, mode: 'exam',
  answers: { 0: 'A', 1: 'B' },
  questions: [{ question: 'First displayed question', options: ['Yes', 'No'], answer: 'A' }, { question: 'Second displayed question', options: ['Yes', 'No'], answer: 'A' }],
  createdAt: new Date().toISOString(),
})

test('sign-out preserves the correct profile and normalized sign-in restores it', async () => {
  const user = await auth.signUp(' Ada@Example.com ', 'practice-password', ' Ada ')
  auth.saveUser({ ...user, xp: 160, onboardingComplete: true })
  await auth.signOut()
  assert.equal(auth.getStoredUser(), null)
  const restored = await auth.signIn('ADA@example.com', 'practice-password')
  assert.equal(restored.id, user.id)
  assert.equal(restored.name, 'Ada')
  assert.equal(restored.xp, 160)
  assert.equal(restored.onboardingComplete, true)
  const [credential] = JSON.parse(memory.get('topg_creds'))
  assert.ok(credential.salt)
  assert.notEqual(credential.passwordHash, btoa('practice-password'))
  await assert.rejects(auth.signIn('ada@example.com', 'wrong-password'), /Incorrect/)
})

test('separate accounts keep separate profiles, results, games, and daily participation', async () => {
  const first = await auth.signUp('first@example.com', 'practice-password', 'First Student')
  db.saveResult(sample())
  games.saveGameResult({ gameId: 'daily', score: 7, details: '7/10' })
  games.setDailyPlayedDate()
  await auth.signOut()
  await auth.signUp('second@example.com', 'practice-password', 'Second Student')
  assert.deepEqual(db.getResults(), [])
  assert.deepEqual(games.getGameResults(), [])
  assert.equal(games.isTodayPlayed(), false)
  await auth.signOut()
  const restored = await auth.signIn('first@example.com', 'practice-password')
  assert.equal(restored.id, first.id)
  assert.equal(db.getResults().length, 1)
  assert.equal(games.getGameResults().length, 1)
  assert.equal(games.isTodayPlayed(), true)
})

test('duplicate submissions are idempotent and retain the exact displayed question order', () => {
  auth.startGuestSession()
  const result = sample()
  db.saveResult(result); db.saveResult(result)
  assert.equal(db.getResults().length, 1)
  assert.deepEqual(db.getResults()[0].questions, result.questions)
  assert.deepEqual(db.getResults()[0].answers, result.answers)
})

test('guest sessions resume without exposing registered-account history', async () => {
  auth.startGuestSession()
  db.saveResult(sample())
  await auth.signOut()
  await auth.signUp('student@example.com', 'practice-password', 'Student')
  assert.equal(db.getResults().length, 0)
  await auth.signOut()
  auth.startGuestSession()
  assert.equal(db.getResults().length, 1)
})

test('existing active profiles claim legacy records once, without giving them to another account', async () => {
  const legacy = { id: 'legacy', name: 'Legacy Student', email: 'legacy@example.com', xp: 0 }
  memory.set('topg_user', JSON.stringify(legacy))
  memory.set('topg_results', JSON.stringify([sample()]))
  assert.equal(auth.getStoredUser().id, 'legacy')
  assert.equal(db.getResults().length, 1)
  await auth.signOut()
  await auth.signUp('new@example.com', 'practice-password', 'New Student')
  assert.equal(db.getResults().length, 0)
})

test('legacy encoded passwords upgrade after a successful sign-in', async () => {
  memory.set('topg_user', JSON.stringify({ id: 'legacy', name: 'Legacy', email: 'legacy@example.com' }))
  memory.set('topg_creds', JSON.stringify([{ email: 'legacy@example.com', userId: 'legacy', passwordHash: btoa('old-password') }]))
  auth.getStoredUser(); await auth.signOut()
  await auth.signIn('legacy@example.com', 'old-password')
  assert.ok(JSON.parse(memory.get('topg_creds'))[0].salt)
})

test('a study day counts once and an expired streak is no longer reported as current', () => {
  auth.startGuestSession()
  assert.equal(streak.recordActivity().current, 1)
  assert.equal(streak.recordActivity().current, 1)
  const old = new Date(); old.setDate(old.getDate() - 3)
  const date = storage.localDate(old)
  memory.set('topg_streak:guest', JSON.stringify({ current: 8, longest: 8, lastActive: date, history: [date] }))
  assert.equal(streak.getStreak().current, 0)
  assert.equal(streak.getStreak().longest, 8)
  assert.equal(streak.recordActivity().current, 1)
})

test('each available course has the advertised question count and valid answer mappings', async () => {
  const user = auth.startGuestSession()
  auth.saveUser({...user, faculty: 'science', department: 'mls'})
  memory.set('topg_academic_preview', JSON.stringify({semester: '2nd',levelSemesters:{},revision:1}))
  for (const course of COURSES.filter(c => !c.locked && c.qCount && c.level === user.level)) {
    const bank = await questions.loadQuestions(course.id)
    assert.equal(bank.length, course.qCount, course.code + ' question count')
    bank.forEach((q, index) => {
      assert.ok(q.question.trim(), course.code + ' empty question ' + index)
      assert.ok(q.options.length >= 2 && q.options.length <= 4, course.code + ' options ' + index)
      assert.ok(q.options[q.answer.charCodeAt(0) - 65], course.code + ' invalid answer ' + index)
      const topic = course.topics.find(t => index >= t.startIdx && index < t.endIdx)
      assert.equal(q.topicId, topic?.id)
      assert.ok(q.topicId, course.code + ' unassigned topic ' + index)
    })
  }
})

const academic = await server.ssrLoadModule('/src/services/academic.ts')
const access = await server.ssrLoadModule('/src/services/access.ts')
const materials = await server.ssrLoadModule('/src/services/materials.ts')
const { questionsForMode } = await server.ssrLoadModule('/src/lib/questionFormats.ts')

test('ANA 203 keeps timed exams separate from multiple-choice practice and games', async () => {
  const course = COURSES.find(c => c.id === 'ana203')
  const user = { ...auth.startGuestSession(), faculty: 'science', department: 'mls', level: '200' }
  auth.saveUser(user)
  const settings = await academic.readAcademic()
  assert.equal(access.courseAccess(course, user, { ...settings, publishedCourseIds: [] }), 'questions-pending')
  const trueFalse = { format: 'true-false', question: 'A True/False item', options: ['True', 'False'], answer: 'A' }
  const multipleChoice = { format: 'multiple-choice', question: 'A multiple-choice item', options: ['One', 'Two', 'Three', 'Four'], answer: 'B' }
  assert.deepEqual(questionsForMode(course, [trueFalse, multipleChoice], 'exam'), [trueFalse])
  for (const mode of ['practice', 'game']) assert.deepEqual(questionsForMode(course, [trueFalse, multipleChoice], mode), [multipleChoice])
  if (!course.qCount) {
    await assert.rejects(questions.loadQuestions('ana203', 'exam'), /not been published/)
    return
  }
  for (const mode of ['exam', 'practice', 'game']) {
    const bank = await questions.loadQuestions('ana203', mode)
    assert.equal(bank.length, 92)
    for (const topic of course.topics) assert.equal(bank.filter(q => q.topicId === topic.id).length, topic.qCount)
    assert.ok(bank.every(q => mode === 'exam' ? q.options.join(',') === 'True,False' : q.options.length === 4))
  }
  auth.saveUser({ ...user, department: 'bio' })
  await assert.rejects(questions.loadQuestions('ana203', 'game'), /not included/)
})

test('new students start in first semester and changing their profile cannot unlock second semester', async () => {
  const student = await auth.signUp('semester@example.com', 'practice-password', 'Student')
  assert.equal(student.semester, '1st')
  auth.saveUser({...student, semester:'2nd', faculty:'science', department:'mls', onboardingComplete:true})
  const settings = await academic.readAcademic()
  assert.equal(access.courseAccess(COURSES.find(c=>c.id==='gst102'), auth.getStoredUser(), settings), 'semester-locked')
  await assert.rejects(questions.loadQuestions('gst102'), /administrator activates second semester/)
})

test('semester changes unlock eligible courses, retain first semester, and reject stale updates', async () => {
  const user = {...auth.startGuestSession(), department:'mls'}
  auth.saveUser(user)
  const initial = await academic.readAcademic()
  const second = await academic.saveAcademic({...initial, semester:'2nd'})
  assert.equal(access.courseAccess(COURSES.find(c=>c.id==='mls102'), user, second), 'available')
  assert.equal(access.courseAccess({...COURSES.find(c=>c.id==='gst101'), qCount:1, locked:false}, user, second), 'available')
  await assert.rejects(academic.saveAcademic({...initial, semester:'1st'}), /another tab/)
  const override = await academic.saveAcademic({...second,levelSemesters:{100:'1st'}})
  assert.equal(access.courseAccess(COURSES.find(c=>c.id==='mls102'), user, override), 'semester-locked')
  await assert.rejects(questions.loadQuestions('mls102'), /administrator activates second semester/)
  assert.equal(access.courseAccess(COURSES.find(c=>c.id==='mls102'), {...user,department:'bio'}, second), 'not-enrolled')
})

test('materials respect semester enrolment independently of question publication', async () => {
  const user = {...auth.startGuestSession(), department:'mls'}
  const settings = await academic.readAcademic()
  const item = {published:true,courseId:'gst101'}
  assert.equal(materials.canReadMaterial(item,user,settings), true)
  assert.equal(materials.canReadMaterial({...item,courseId:'gst102'},user,settings), false)
  assert.equal(materials.canReadMaterial({...item,published:false},user,settings), false)
  assert.equal(materials.canReadMaterial({...item,courseId:'mls101'},{...user,department:'bio'},settings), false)
})

test('material validation rejects invalid uploads and saved items stay with their account', async () => {
  const draft = {title:'A test note',description:'',kind:'note',courseId:null,body:'A sufficiently detailed note for study.'}
  materials.validateMaterial(draft)
  assert.throws(()=>materials.validateMaterial({...draft,body:'Short'}), /between 20/)
  assert.throws(()=>materials.validateMaterial({...draft,kind:'document'}), /PDF/)
  assert.throws(()=>materials.validateMaterial({...draft,kind:'document'},{name:'test.pdf',type:'application/pdf',size:21*1024*1024}), /20 MB/)
  auth.startGuestSession()
  materials.saveMaterialIds(['guide-cbt'])
  await auth.signOut()
  await auth.signUp('library@example.com','practice-password','Student')
  assert.deepEqual(materials.getSavedMaterials(),[])
  await auth.signOut()
  auth.startGuestSession()
  assert.deepEqual(materials.getSavedMaterials(),['guide-cbt'])
})
