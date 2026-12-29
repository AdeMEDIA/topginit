import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import ts from 'typescript'

const privateDir = new URL('../artifacts/qa/mls200/', import.meta.url)
const { default: lessons } = await import(new URL('lessons.mjs', privateDir))
const { default: additionalQuestions } = await import(new URL('additional-questions.mjs', privateDir))
const catalog = await readFile(new URL('../src/data/anatomyCourses.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(catalog, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText
const { MLS200_COURSES } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)
const originalCourseIds = new Set(['ana201', 'ana209', 'pio203', 'mcb201', 'ent211'])
const courses = MLS200_COURSES.filter(course => originalCourseIds.has(course.id))
assert.deepEqual(Object.keys(lessons).sort(), courses.map(course => course.id).sort())
const expandedOnly = process.argv.includes('--expanded-only')
const selectedCourses = expandedOnly ? courses.filter(course => additionalQuestions[course.id]) : courses
const quote = value => `'${String(value).replaceAll("'", "''")}'`
const values = fields => `(${fields.map(quote).join(', ')})`
const letters = 'ABCD'
const sql = ['-- Private MLS 200L study content for the existing TopG project.', 'begin;', 'alter table public.materials add column if not exists topic_id text;']

for (const course of selectedCourses) {
  const exam = []
  const practice = []
  const notes = []
  assert.deepEqual(Object.keys(lessons[course.id]).sort(), course.topics.map(topic => topic.id).sort())
  for (const topic of course.topics) {
    const [source, note, glossary] = lessons[course.id][topic.id]
    const rows = glossary.split('\n').map(row => row.split('|').map(text => text.trim()))
    const extra = additionalQuestions[course.id]?.[topic.id] ?? []
    assert.equal(rows.length + extra.length, topic.qCount, `${course.code}: ${topic.name}`)
    assert.equal(new Set(rows.map(([term]) => term)).size, rows.length)
    rows.forEach(([term, description], index) => {
      assert.ok(term && description)
      const question = `Which term best matches this description: ${description}?`
      const otherTerms = rows.filter((_, number) => number !== index).map(([other]) => other)
      const offset = createHash('sha256').update(question).digest()[0]
      const distractors = Array.from({ length: 3 }, (_, number) => otherTerms[(offset + number) % otherTerms.length])
      const options = [...distractors]
      options.splice(offset % 4, 0, term)
      const explanation = `${term}: ${description}.`
      practice.push({ topicId: topic.id, format: 'multiple-choice', question, options, answer: letters[options.indexOf(term)], explanation })
      if (course.examFormat === 'true-false') {
        const correct = index % 2 === 0
        const testTerm = correct ? term : distractors[0]
        exam.push({ topicId: topic.id, format: 'true-false', question: `The term “${testTerm}” refers to ${description}.`, options: ['True', 'False'], answer: correct ? 'A' : 'B', explanation })
      }
    })
    extra.forEach(([question, correctAnswer, ...rest], index) => {
      const [a, b, c, explanation] = rest
      const distractors = [a, b, c]
      assert.ok([question, correctAnswer, ...distractors, explanation].every(value => value?.trim()))
      assert.equal(new Set([correctAnswer, ...distractors]).size, 4, question)
      const hash = createHash('sha256').update(question).digest()[0]
      const options = [...distractors]
      options.splice(hash % 4, 0, correctAnswer)
      practice.push({ topicId: topic.id, format: 'multiple-choice', question, options, answer: letters[options.indexOf(correctAnswer)], explanation })
      if (course.examFormat === 'true-false') {
        const isCorrect = index % 2 !== 0
        const proposed = isCorrect ? correctAnswer : distractors[hash % 3]
        exam.push({ topicId: topic.id, format: 'true-false', question: `${question} Proposed answer: ${proposed}.`, options: ['True', 'False'], answer: isCorrect ? 'A' : 'B', explanation })
      }
    })
    const quick = rows.map(([term, description]) => `${term} — ${description}.`).join('\n\n')
    for (const [label, body] of [['Study notes', note], ['Quick revision', quick]]) {
      const hash = createHash('sha256').update(`${course.id}/${topic.id}/${label}`).digest('hex')
      const id = `${hash.slice(0,8)}-${hash.slice(8,12)}-4${hash.slice(13,16)}-8${hash.slice(17,20)}-${hash.slice(20,32)}`
      notes.push(values([id, course.id, topic.id, `${topic.name} · ${label}`, label === 'Study notes' ? 'Review the core idea and how its parts fit together.' : 'Recall the terms before opening topic practice.', 'note', `${body}\n\nLecture references: ${source}.`, true]))
    }
  }
  assert.equal(practice.length, course.qCount)
  assert.equal(exam.length, course.examFormat === 'true-false' ? course.qCount : 0)
  const questions = [...exam, ...practice]
  assert.equal(new Set(questions.map(question => question.question)).size, questions.length)
  sql.push(
    `insert into public.courses (id,code,name,level,semester,faculty,department,topics) values ${values([course.id, course.code, course.name, course.level, course.semester, course.faculty, course.department, JSON.stringify(course.topics)])}`,
    'on conflict (id) do update set code=excluded.code,name=excluded.name,level=excluded.level,semester=excluded.semester,faculty=excluded.faculty,department=excluded.department,topics=excluded.topics;',
    `insert into public.question_banks (course_id,questions) values ${values([course.id, JSON.stringify(questions)])}`,
    'on conflict (course_id) do update set questions=excluded.questions,updated_at=now();',
    `insert into public.materials (id,course_id,topic_id,title,description,kind,body,published) values\n${notes.join(',\n')}`,
    expandedOnly ? 'on conflict (id) do nothing;' : 'on conflict (id) do update set title=excluded.title,description=excluded.description,topic_id=excluded.topic_id,body=excluded.body,updated_at=now() where materials.course_id=excluded.course_id and materials.kind=excluded.kind;',
  )
  await writeFile(new URL(`../src/data/questions/${course.id}.ts`, import.meta.url), `import type { Question } from '@/types/question'\n\nexport const ${course.id}: Question[] = ${JSON.stringify(questions, null, 2)}\n`)
  console.log(`${course.code}: ${exam.length} True/False, ${practice.length} multiple choice, ${notes.length} notes.`)
}

sql.push('commit;', `select c.code,jsonb_array_length(q.questions) as questions,(select count(*) from public.materials m where m.course_id=c.id and m.published) as published_notes from public.courses c join public.question_banks q on q.course_id=c.id where c.id in (${selectedCourses.map(course => quote(course.id)).join(',')}) order by c.code;`)
await writeFile(new URL(expandedOnly ? 'expand-four-courses.sql' : 'publish-mls200.sql', privateDir), sql.join('\n') + '\n')
