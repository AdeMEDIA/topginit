import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { mergeQuestions, questionKey } from './lib/question-bank-import.mjs'

// Rebuild from the captured, immutable source data. Never import external JavaScript.
const root = new URL('../', import.meta.url)
const directory = new URL('content/question-banks/', root)
const readJSON = async name => JSON.parse(await readFile(new URL(name, directory), 'utf8'))
const writeJSON = async (name, value) => writeFile(new URL(name, directory), JSON.stringify(value, null, 2) + '\n')
const records = await readJSON('source-records.json')
const config = await readJSON('import-config.json')
const decisions = await readJSON('review-decisions.json')
const sourceKey = source => JSON.stringify([source.repository, source.file, source.index])
const original = new Map(records.map(record => [sourceKey(record.source), record]))
assert.equal(original.size, records.length, 'Each source occurrence must have a unique identity.')
const held = new Map()
for (const issue of decisions.withhold) for (const source of issue.sources) {
  assert.ok(original.has(sourceKey(source)), 'Unknown review source: ' + sourceKey(source))
  held.set(sourceKey(source), issue.reason)
}
const repairs = []
const candidates = []
const review = []
for (const record of records) {
  const key = sourceKey(record.source)
  if (held.has(key)) {
    review.push({reason:held.get(key), record})
    continue
  }
  const repair = decisions.repairs.find(item => sourceKey(item.source) === key)
  if (repair) {
    assert.equal(repair.action, 'remove_repeated_incorrect_option')
    const index = typeof record.answer === 'number' ? record.answer : 'ABCD'.indexOf(record.answer)
    const correct = record.options[index]
    assert.equal(record.options.filter(option => option === correct).length, 1, 'Repair must not alter a repeated correct option.')
    const options = [...new Set(record.options)]
    assert.ok(options.length < record.options.length && options.length >= 2)
    const updated = {...record, options, answer:options.indexOf(correct)}
    repairs.push({reason:repair.reason, before:record, after:updated})
    candidates.push(updated)
  } else candidates.push(record)
}
const merged = mergeQuestions(candidates)
for (const item of merged.invalid) review.push(item)
for (const group of merged.conflicts) for (const record of group.variants) {
  review.push({reason:'Conflicting correct answers for the same question and option set.', record})
}
let accepted = merged.questions
const reviewedDuplicates = []
for (const decision of decisions.duplicates) {
  const keeperKey = sourceKey(decision.keep), removedKey = sourceKey(decision.remove)
  assert.ok(original.has(keeperKey) && original.has(removedKey), 'Unknown duplicate source.')
  const keeper = accepted.find(q => q.sources.some(s => sourceKey(s) === keeperKey))
  const removed = accepted.find(q => q.sources.some(s => sourceKey(s) === removedKey))
  // Already withheld content is never reinstated by a duplicate decision.
  if (!keeper || !removed) {
    assert.ok(held.has(keeperKey) || held.has(removedKey), 'Duplicate decision points to an unexpected missing question.')
    continue
  }
  if (keeper === removed) continue // Exact deduplication already accounted for it.
  assert.equal(keeper.courseId, removed.courseId, 'Never merge different courses.')
  keeper.sources.push(...removed.sources)
  if (!keeper.explanation && removed.explanation) keeper.explanation = removed.explanation
  reviewedDuplicates.push({...decision, removed})
  accepted = accepted.filter(q => q !== removed)
}
assert.equal(new Set(accepted.map(questionKey)).size, accepted.length, 'Duplicate question identities remain.')
const acceptedSources = accepted.flatMap(q => q.sources)
const reviewSources = review.flatMap(item => item.record.sources ?? [item.record.source])
const accounted = [...acceptedSources, ...reviewSources].map(sourceKey)
assert.equal(accounted.length, records.length, 'Source occurrence count changed.')
assert.equal(new Set(accounted).size, records.length, 'A source occurrence was lost or counted twice.')

const courses = structuredClone(config.courses)
const provenance = [], courseStats = []
for (const course of courses) {
  const bank = accepted.filter(q => q.courseId === course.id)
  const groups = new Map()
  // Retain the existing topic order, then append new source sections.
  for (const topic of course.topics) if (bank.some(q => q.topicId === topic.id)) groups.set(topic.id,{name:topic.name,questions:[]})
  for (const question of bank) {
    if (!groups.has(question.topicId)) groups.set(question.topicId,{name:question.topicName,questions:[]})
    groups.get(question.topicId).questions.push(question)
  }
  const output = [], topics = []
  for (const [id, group] of groups) {
    const startIdx = output.length
    for (const q of group.questions) {
      const {question, options, answer, explanation} = q
      output.push({question,options,answer,...(explanation?{explanation}:{}),topicId:id})
      provenance.push({courseId:course.id,index:output.length-1,question,contentHash:createHash('sha256').update(JSON.stringify(output.at(-1))).digest('hex'),sources:q.sources})
    }
    topics.push({id,name:group.name,startIdx,endIdx:output.length,qCount:output.length-startIdx})
  }
  course.topics = topics
  course.qCount = output.length
  if (output.length) {
    delete course.locked
    await writeFile(new URL('src/data/questions/'+course.id+'.ts',root),
      "// Generated by npm run import:questions. Source and review records: content/question-banks/.\nimport type { Question } from '@/types/question'\n\nexport const " + course.id + ': Question[] = ' + JSON.stringify(output,null,2) + '\n')
  } else course.locked = true
  const inputs = records.filter(q=>q.courseId===course.id)
  const heldCount = review.filter(item=>item.record.courseId===course.id).reduce((sum,item)=>sum+(item.record.sources?.length??1),0)
  courseStats.push({courseId:course.id,semester:course.semester,sourceRows:inputs.length,published:output.length,duplicateRows:inputs.length-heldCount-output.length,heldRows:heldCount})
}
assert.equal(courseStats.reduce((n,c)=>n+c.published,0), accepted.length)
const catalogPath = new URL('src/data/courses.ts',root)
const currentCatalog = await readFile(catalogPath,'utf8')
const catalogStart = 'const COURSE_CATALOG: Course[] = '
const catalogEnd = '\n\nexport const COURSES = '
const startIndex = currentCatalog.indexOf(catalogStart)
const endIndex = currentCatalog.indexOf(catalogEnd, startIndex)
assert.ok(startIndex >= 0 && endIndex > startIndex, 'Course catalog markers are missing.')
await writeFile(catalogPath, currentCatalog.slice(0, startIndex) + catalogStart + JSON.stringify(courses, null, 2) + currentCatalog.slice(endIndex))
const summary = {
  capturedAt:config.capturedAt, sourceRows:records.length,
  publishedQuestions:accepted.length, publishedBanks:courses.filter(c=>c.qCount).length,
  duplicateRows:acceptedSources.length-accepted.length, heldRows:reviewSources.length,
  exactDuplicateRows:merged.duplicates.length,
  reviewedDuplicateGroups:reviewedDuplicates.length,
  repairedRows:repairs.length,
  sources:config.sources.map(source=>({...source,rows:records.filter(q=>q.source.repository===source.id).length})),
  courses:courseStats,
}
await writeJSON('summary.json',summary)
await writeJSON('provenance.json',provenance)
await writeJSON('review.json',review)
await writeJSON('repairs.json',repairs)
const rows = courseStats.map(c=>`| ${c.courseId.toUpperCase()} | ${c.semester} | ${c.sourceRows} | ${c.published} | ${c.duplicateRows} | ${c.heldRows} |`).join('\n')
await writeFile(new URL('REPORT.md',directory),`# Question bank import — ${config.capturedAt}\n\nThe repositories are different. cbtgm supplies 1,307 rows and cbt supplies 897. Their MLS102 (98 rows) and MLS104 (100 rows) banks are identical. TopG already had 609 rows.\n\n**${summary.publishedQuestions} questions in ${summary.publishedBanks} banks** remain after removing ${summary.duplicateRows} duplicate occurrences and holding ${summary.heldRows} source rows for review. One repeated incorrect distractor was removed without changing its correct answer.\n\n| Course | Semester | Source rows | Published | Duplicate rows | Held rows |\n|---|---|---:|---:|---:|---:|\n${rows}\n\n## What was checked\n\n- Compared question text, unordered options and correct answer text within each course; reordered options do not create another question. Case and mathematical symbols are preserved.\n- Applied explicit reviewed decisions for reworded duplicates. Similar questions testing different facts remain separate. This is not an exhaustive subject-matter fact check or a guarantee that every possible paraphrase was identified.\n- Held conflicting answers, absent correct options, incomplete stems and ambiguous choices in [review.json](review.json). Original rows remain in [source-records.json](source-records.json); no answer keys were guessed.\n- Rebuilt topic ranges and question counts after merging. MLS additions without reliable topic ranges use General Practice.\n- Kept GST103 (library) separate from GST112 (Nigerian culture), corrected MLS104's disease-biology title and added BIO108. CHM101 and MCB102 have no supplied banks.\n- Academic semester settings are not part of this import. Second-semester access remains controlled by the administrator.\n\n## Sources and reproduction\n\n${config.sources.filter(s=>s.url).map(s=>'- ['+s.id+']('+s.url+'/tree/'+s.commit+') — `'+s.commit+'`').join('\n')}\n\nThe original TopG files are identified by SHA-256 in [import-config.json](import-config.json). [provenance.json](provenance.json) maps every published question to its original file, zero-based index and one-based line. [review-decisions.json](review-decisions.json) records manual decisions.\n\nRun \`npm run import:questions\` to reproduce the catalog and local banks from the captured data; run \`npm run export:content\` to validate and prepare the database upserts. Neither command connects to Supabase. Full raw source snapshots and review files are outside the application bundle.\n`)
console.log(JSON.stringify(summary,null,2))
