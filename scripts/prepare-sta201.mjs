import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import ts from 'typescript'

const dir = new URL('../artifacts/qa/mls200/', import.meta.url)
const source = JSON.parse(await readFile(new URL('sta201-source.json', dir), 'utf8'))
const raw = await readFile(new URL('../src/data/anatomyCourses.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(raw, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText
const { MLS200_COURSES } = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'))
const course = MLS200_COURSES.find(c => c.id === 'sta201')
assert.ok(course)
assert.deepEqual(Object.keys(source), course.topics.map(t => t.id))

const questions = [], notes = []
const sourceSuffix = 'Scope: supplied mid-semester notebook and practice-test material only; additional lecture content is pending.'
const quote = value => "'" + String(value).replaceAll("'", "''") + "'"
const values = fields => '(' + fields.map(quote).join(', ') + ')'
const letters = 'ABCD'
for (const topic of course.topics) {
  const row = source[topic.id]
  assert.equal(row.title, topic.name)
  assert.equal(questions.length, topic.startIdx)
  assert.equal(row.q.length, topic.qCount)
  for (const [question, correct, a, b, c, explanation] of row.q) {
    const options = [a, b, c]
    const correctIndex = questions.length % 4
    options.splice(correctIndex, 0, correct)
    assert.ok([question, correct, a, b, c, explanation].every(x => typeof x === 'string' && x.trim()))
    assert.equal(new Set(options.map(x => x.trim().toLowerCase())).size, 4)
    const answer = letters[correctIndex]
    assert.equal(options[letters.indexOf(answer)], correct)
    questions.push({ topicId: topic.id, format: 'multiple-choice', question, options, answer, explanation })
  }
  assert.equal(questions.length, topic.endIdx)
  for (const [label, body] of [['Study notes', row.note], ['Quick revision', row.quick]]) {
    const hash = createHash('sha256').update(course.id + '/' + topic.id + '/' + label).digest('hex')
    const id = [hash.slice(0,8),hash.slice(8,12),'4'+hash.slice(13,16),'8'+hash.slice(17,20),hash.slice(20,32)].join('-')
    notes.push(values([id, course.id, topic.id, topic.name + ' – ' + label, 'Private test-preparation coverage from supplied STA201 notes.', 'note', body + '\n\nLecture references: ' + row.source + '.\n\n' + sourceSuffix, true]))
  }
}
assert.equal(questions.length, course.qCount)
assert.equal(new Set(questions.map(q => q.question.trim().toLowerCase())).size, questions.length)
const sql = [
  '-- Private STA201 mid-semester practice; not a complete semester syllabus.',
  '-- Review the data before running in the existing TopG admin SQL editor.',
  'begin;',
  'alter table public.materials add column if not exists topic_id text;',
  'insert into public.courses (id,code,name,level,semester,faculty,department,topics) values ' + values([course.id, course.code, course.name, course.level, course.semester, course.faculty, course.department, JSON.stringify(course.topics)]),
  'on conflict (id) do update set code=excluded.code,name=excluded.name,level=excluded.level,semester=excluded.semester,faculty=excluded.faculty,department=excluded.department,topics=excluded.topics;',
  'insert into public.question_banks (course_id,questions) values ' + values([course.id, JSON.stringify(questions)]),
  'on conflict (course_id) do update set questions=excluded.questions,updated_at=now();',
  'insert into public.materials (id,course_id,topic_id,title,description,kind,body,published) values\n' + notes.join(',\n'),
  'on conflict (id) do nothing;',
  'commit;',
  "select c.code,jsonb_array_length(q.questions) as questions,(select count(*) from public.materials m where m.course_id=c.id and m.published) as published_notes from public.courses c join public.question_banks q on q.course_id=c.id where c.id='sta201';"
]
await writeFile(new URL('../src/data/questions/sta201.ts', import.meta.url), "import type { Question } from '@/types/question'\n\nexport const sta201: Question[] = " + JSON.stringify(questions, null, 2) + '\n')
await writeFile(new URL('publish-sta201.sql', dir), sql.join('\n') + '\n')
console.log('STA201: ' + questions.length + ' multiple-choice questions, ' + notes.length + ' notes, ' + course.topics.length + ' topics.')
