import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import ts from 'typescript'

const output = new URL('../artifacts/qa/ana203/', import.meta.url)
const { default: lessons } = await import(new URL('expanded-lessons.mjs', output))
const metadata = await readFile(new URL('../src/data/anatomyCourses.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(metadata, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText
const { ANATOMY_COURSES } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)
const course = ANATOMY_COURSES.find(({ id }) => id === 'ana203')
const letters = 'ABCD'
const exam = []
const practice = []
const materials = []

for (const [topicIndex, topic] of course.topics.entries()) {
  const lesson = lessons[topic.id]
  assert.equal(lesson.rows.length, topic.qCount, topic.name)
  for (const [statement, answer, explanation, question, choices] of lesson.rows) {
    assert.ok(statement && question && explanation && typeof answer === 'boolean')
    assert.equal(new Set(choices).size, 4, question)
    exam.push({ topicId: topic.id, format: 'true-false', question: statement, options: ['True', 'False'], answer: answer ? 'A' : 'B', explanation })
    const offset = createHash('sha256').update(question).digest()[0] % choices.length
    const options = [...choices.slice(offset), ...choices.slice(0, offset)]
    practice.push({ topicId: topic.id, format: 'multiple-choice', question, options, answer: letters[options.indexOf(choices[0])], explanation })
  }
  for (const [index, title, body] of [[1, 'Study notes', lesson.note], [2, 'Quick revision', lesson.quick]]) {
    const id = `b2030000-0000-4000-8000-${String(topicIndex * 5 + index).padStart(12, '0')}`
    materials.push({ id, topicId: topic.id, title: `${topic.name} · ${title}`, description: title === 'Study notes' ? 'Read the core concepts with cues for identifying tissue on slides.' : 'Review the distinguishing features before you practise.', body: `${body}\n\nLecture reference: ${lesson.source}` })
  }
}
assert.equal(exam.length, course.qCount)
assert.equal(practice.length, course.gameQuestionCount)

const bank = [...exam, ...practice]
const figureDir = new URL('figures/', output)
const figures = await Promise.all(JSON.parse(await readFile(new URL('manifest.json', figureDir), 'utf8')).map(async (figure, position) => {
  assert.ok(course.topics.some(topic => topic.id === figure.topicId), 'Unexpected figure topic')
  const image = await readFile(new URL(figure.file, figureDir))
  const image_base64 = image.toString('base64')
  assert.ok(image_base64.startsWith('/9j/') && image_base64.length <= 240000, 'Expected bounded JPEG data')
  const id = createHash('sha256').update(figure.topicId).update(image).digest('hex')
  return { id, course_id: course.id, topic_id: figure.topicId, position, caption: figure.caption, image_base64 }
}))
assert.equal(new Set(figures.map(figure => figure.id)).size, figures.length)
const gallerySchema = await readFile(new URL('../supabase/migrations/003_course_figures.sql', import.meta.url), 'utf8')
const quote = value => `'${String(value).replaceAll("'", "''")}'`
const values = fields => `(${fields.map(quote).join(', ')})`
const statements = [
  '-- Private TopG ANA 203 release. Apply in the existing TopG Supabase SQL Editor.',
  '-- Contains original teaching summaries and answer keys. Keep out of the public repository.',
  'begin;',
  'alter table public.materials add column if not exists topic_id text;',
  gallerySchema,
  `insert into public.courses (id, code, name, level, semester, faculty, department, topics) values ${values([course.id, course.code, course.name, course.level, course.semester, course.faculty, course.department, JSON.stringify(course.topics)])}`,
  'on conflict (id) do update set code=excluded.code, name=excluded.name, level=excluded.level, semester=excluded.semester, faculty=excluded.faculty, department=excluded.department, topics=excluded.topics;',
  `insert into public.question_banks (course_id, questions) values ${values([course.id, JSON.stringify(bank)])}`,
  'on conflict (course_id) do update set questions=excluded.questions, updated_at=now();',
  'insert into public.materials (id, topic_id, course_id, title, description, kind, body, published) values',
  materials.map(note => `  ${values([note.id, note.topicId, course.id, note.title, note.description, 'note', note.body, true])}`).join(',\n'),
  'on conflict (id) do update set topic_id=excluded.topic_id, title=excluded.title, description=excluded.description, body=excluded.body, updated_at=now()',
  'where materials.course_id=excluded.course_id and materials.kind=excluded.kind;',
  'commit;',
  `select (select jsonb_array_length(questions) from public.question_banks where course_id='ana203') as questions,`,
  `       (select count(*) from public.materials where course_id='ana203' and published) as published_notes;`,
]
await mkdir(output, { recursive: true })
await writeFile(new URL('publish-ana203.sql', output), statements.join('\n') + '\n')
await writeFile(new URL('ana203-figures.json', output), JSON.stringify({ version: 1, figures }))
await writeFile(new URL('../src/data/questions/ana203.ts', import.meta.url), `import type { Question } from '@/types/question'\n\nexport const ana203: Question[] = ${JSON.stringify(bank, null, 2)}\n`)
console.log(`Prepared ${exam.length} True/False questions, ${practice.length} multiple-choice questions, ${materials.length} notes, and ${figures.length} figures.`)
