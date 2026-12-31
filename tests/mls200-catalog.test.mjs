import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'

async function loadTS(path) {
  const raw = await readFile(new URL(path, import.meta.url), 'utf8')
  const compiled = ts.transpileModule(raw, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText
  return import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'))
}
const { MLS200_COURSES } = await loadTS('../src/data/anatomyCourses.ts')
const { courseAccess } = await loadTS('../src/services/access.ts')
const expected = ['ana201','ana203','ana209','bch201','bch203','ent211','gst201','gst203','mcb201','mls201','pio201','pio203','sta201']
test('MLS 200L first-semester catalog includes 13 courses totaling 24 credits', () => {
  assert.deepEqual(MLS200_COURSES.map(c => c.id).sort(), expected)
  assert.equal(MLS200_COURSES.reduce((sum,c) => sum+c.unit,0), 24)
})
test('All seven new MLS banks remain gated until published, with exact per-topic counts', () => {
  const user = { level: '200', faculty:'science', department:'mls', onboardingComplete:true }
  const settings = { semester:'1st', levelSemesters:{}, publishedCourseIds:[] }
  const newIds = ['bch201','bch203','gst201','gst203','mls201','pio201','sta201']
  for (const id of newIds) {
    const c = MLS200_COURSES.find(x => x.id===id)
    assert.equal(c.qCount,id==='sta201' ? 70 : 20)
    assert.equal(c.topics.length,id==='sta201' ? 5 : 4)
    assert.equal(c.topics.reduce((s,t)=>s+t.qCount,0),c.qCount)
    let idx=0
    for (const t of c.topics) {
      assert.equal(t.startIdx,idx)
      idx+=t.qCount
      assert.equal(t.endIdx,idx)
    }
    assert.equal(courseAccess(c,user,settings),'questions-pending')
    assert.equal(courseAccess(c,user,{...settings,publishedCourseIds:[id]}),'available')
    assert.equal(courseAccess(c,{...user,department:'bio'},{...settings,publishedCourseIds:[id]}),'not-enrolled')
  }
})

test('MLS 200L availability remains thirteen even when the backend advertises unrelated course IDs', () => {
  const user = { level: '200', faculty: 'science', department: 'mls', onboardingComplete: true }
  const settings = { semester: '1st', levelSemesters: {}, publishedCourseIds: [...expected, 'mls203', 'ent201', 'fst201', 'chm201'] }
  const available = MLS200_COURSES.filter(course => courseAccess(course, user, settings) === 'available')
  assert.deepEqual(available.map(course => course.id).sort(), expected)
  assert.equal(available.reduce((sum, course) => sum + course.unit, 0), 24)
})
