import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import ts from 'typescript'

// Source files and generated banks are private local artifacts; never publish them to Git.
const dir = new URL('../artifacts/qa/mls200/', import.meta.url)
const ids = ['bch201','bch203','mls201','pio201','gst201','gst203','sta201']
const raw = await readFile(new URL('../src/data/anatomyCourses.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(raw, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText
const { MLS200_COURSES } = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'))
const quote = value => "'" + String(value).replaceAll("'", "''") + "'"
const values = fields => '(' + fields.map(quote).join(', ') + ')'
const letters = 'ABCD'
const allQuestions = new Set()
const sql = [
  '-- Seven newly prepared MLS 200L course banks only. Six starter banks are not lecturer-verified; STA201 covers supplied mid-semester notes/test.',
  '-- Apply once with owner authorization via the existing admin SQL editor. Rerunning preserves already-created banks and note edits.',
  'begin;',
  'alter table public.materials add column if not exists topic_id text;',
]
let questionTotal = 0, noteTotal = 0
for (const id of ids) {
  const course = MLS200_COURSES.find(c => c.id === id)
  assert.ok(course)
  const isSTA = id === 'sta201'
  const source = JSON.parse(await readFile(new URL(isSTA ? 'sta201-source.json' : id + '-starter-source.json', dir), 'utf8'))
  assert.deepEqual(Object.keys(source), course.topics.map(t => t.id))
  const questions = [], notes = []
  // Balanced answer keys in each new 20-item bank without a repeating A-B-C-D pattern.
  const ranked = Object.values(source).flatMap(t => t.q.map(q => q[0]))
    .map(text => ({text, digest: createHash('sha256').update(id + '/' + text).digest('hex')}))
    .sort((a,b) => a.digest.localeCompare(b.digest))
  const balancedPositions = new Map(ranked.map(({text}, index) => [text,index % 4]))
  const sourceSuffix = isSTA
    ? 'Scope: supplied mid-semester notebook and practice-test material only; additional lecture content is pending.'
    : 'Scope: general 200L starter practice based on the open references above, not verified against FUOYE lecturer notes or an authoritative exam syllabus. Additional lecturer material is pending.'
  for (const topic of course.topics) {
    const row = source[topic.id]
    assert.equal(row.title, topic.name)
    assert.equal(questions.length, topic.startIdx)
    assert.equal(row.q.length, topic.qCount)
    assert.ok(row.note.trim() && row.quick.trim() && row.source.trim())
    for (const [question, correct, a, b, c, explanation] of row.q) {
      const options = [a,b,c]
      const correctIndex = isSTA ? questions.length % 4 : balancedPositions.get(question)
      assert.ok(Number.isInteger(correctIndex))
      options.splice(correctIndex,0,correct)
      assert.ok([question, correct, a,b,c, explanation].every(x => typeof x === 'string' && x.trim()))
      assert.equal(new Set(options.map(x => x.trim().toLowerCase())).size,4)
      const answer = letters[correctIndex]
      assert.equal(options[letters.indexOf(answer)],correct)
      const key = question.trim().toLowerCase()
      assert.ok(!allQuestions.has(key), 'Duplicate question across new course banks: ' + question)
      allQuestions.add(key)
      questions.push({ topicId:topic.id, format:'multiple-choice', question, options, answer, explanation })
    }
    assert.equal(questions.length, topic.endIdx)
    for (const [label,body] of [['Study notes',row.note],['Quick revision',row.quick]]) {
      const hash = createHash('sha256').update(id + '/' + topic.id + '/' + label).digest('hex')
      const noteId = [hash.slice(0,8),hash.slice(8,12),'4'+hash.slice(13,16),'8'+hash.slice(17,20),hash.slice(20,32)].join('-')
      notes.push(values([noteId,id,topic.id,topic.name+' – '+label,isSTA ? 'Private test-preparation coverage from supplied STA201 notes.' : 'Starter practice based on open educational references; lecturer notes pending.','note',body+'\n\n'+(isSTA ? 'Lecture references: ' : 'Study references: ')+row.source+'.\n\n'+sourceSuffix,true]))
    }
  }
  assert.equal(questions.length,course.qCount)
  assert.equal(questions.length,isSTA ? 70 : 20)
  if (!isSTA) for (const letter of letters) assert.equal(questions.filter(q=>q.answer===letter).length,5)
  questionTotal += questions.length
  noteTotal += notes.length
  await writeFile(new URL('../src/data/questions/'+id+'.ts',import.meta.url),
    "import type { Question } from '@/types/question'\n\nexport const "+id+": Question[] = "+JSON.stringify(questions,null,2)+'\n')
  const candidateTopics = quote(JSON.stringify(course.topics))+'::jsonb'
  sql.push(
    'do $$ begin',
    "if exists (select 1 from public.courses c where c.id="+quote(id)+" and c.topics is distinct from "+candidateTopics+" and (c.topics <> '[]'::jsonb or exists (select 1 from public.question_banks b where b.course_id=c.id))) then",
    'raise notice '+quote('Skipping '+course.code+': an existing different topic layout was preserved.')+';',
    'else',
    'insert into public.courses (id,code,name,level,semester,faculty,department,topics) values '+values([id,course.code,course.name,course.level,course.semester,course.faculty,course.department,JSON.stringify(course.topics)]),
    "on conflict (id) do update set code=excluded.code,name=excluded.name,level=excluded.level,semester=excluded.semester,faculty=excluded.faculty,department=excluded.department,topics=excluded.topics where public.courses.topics='[]'::jsonb and not exists (select 1 from public.question_banks b where b.course_id=excluded.id);",
    'insert into public.question_banks (course_id,questions) values '+values([id,JSON.stringify(questions)]),
    'on conflict (course_id) do nothing;',
    'insert into public.materials (id,course_id,topic_id,title,description,kind,body,published) values\n'+notes.join(',\n'),
    'on conflict (id) do nothing;',
    'end if;',
    'end $$;'
  )
  console.log(course.code+': '+questions.length+' MCQ, '+notes.length+' notes, '+course.topics.length+' topics')
}
assert.equal(questionTotal,190)
assert.equal(noteTotal,58)
sql.push('commit;',
  "select c.code,jsonb_array_length(q.questions) as questions,jsonb_array_length(c.topics) as topics,(select count(*) from public.materials m where m.course_id=c.id and m.published) as published_notes from public.courses c join public.question_banks q on c.id=q.course_id where c.id in ("+ids.map(quote).join(',')+") order by c.code;")
await writeFile(new URL('publish-seven-mls200-starters.sql',dir),sql.join('\n')+'\n')
console.log('Total: '+questionTotal+' questions, '+noteTotal+' notes.')
