import test from 'node:test'
import assert from 'node:assert/strict'
import { extractQuestionBanks, mergeQuestions, questionKey } from '../scripts/lib/question-bank-import.mjs'

const source = index => ({ repository: 'cbtgm', file: 'questions_bio101.js', index, line: index + 1, commit: 'abc123' })
const question = (overrides = {}, index = 0) => ({
  courseId: 'bio101', question: 'Which genotype is homozygous dominant?',
  options: ['TT', 'Tt', 'tt'], answer: 'A', source: source(index), ...overrides,
})

test('extracts both repository formats and typed local banks with source locations', () => {
  const text = [
    'const questionBankBIO101 = [{ question: "First?", options: ["A", "B"], answer: 0 }];',
    'window.questionBank["BIO 102"] = [{ question: `Second?`, options: ["C", "D"], answer: "B" }];',
    'export const gst102: Question[] = ([{ question: "Third?", options: ["E", "F"], answer: "A", explanation: "Because.", topicId: "grammar" }] as const);',
  ].join('\n')
  const banks = extractQuestionBanks(text, 'banks.ts')
  assert.deepEqual(banks.map(bank => bank.courseId), ['bio101', 'bio102', 'gst102'])
  assert.equal(banks[0].questions[0].answer, 0)
  assert.equal(banks[1].questions[0].question, 'Second?')
  assert.equal(banks[2].questions[0].sourceIndex, 0)
  assert.equal(banks[2].questions[0].sourceLine, 3)
  assert.equal(banks[2].questions[0].topicId, 'grammar')
})

test('static extraction never executes surrounding code or bank expressions', () => {
  globalThis.__questionImporterExecuted = false
  try {
    const text = 'globalThis.__questionImporterExecuted = true; const questionBankBIO101 = [{question: "Safe?", options:["Yes","No"], answer:0}];'
    assert.equal(extractQuestionBanks(text).length, 1)
    assert.equal(globalThis.__questionImporterExecuted, false)
    const unsafe = 'const questionBankBIO101 = [{question: (() => {globalThis.__questionImporterExecuted = true; return "Unsafe"})(), options:["A","B"], answer:0}];'
    assert.throws(() => extractQuestionBanks(unsafe, 'unsafe.js'), /unsafe.js:1: Only static literal data/)
    assert.equal(globalThis.__questionImporterExecuted, false)
  } finally { delete globalThis.__questionImporterExecuted }
})

test('rejects spreads, getters, computed properties, references, templates, and invalid syntax', () => {
  for (const expression of [
    '[...other]',
    '[{ ...other }]',
    '[{ get question() { return "Q"; } }]',
    '[{ ["question"]: "Q" }]',
    '[{ question: externalVariable }]',
    '[{ question: `Q${run()}` }]',
    '[{ question: "Q", question: "Other" }]',
    '[,]',
  ]) assert.throws(() => extractQuestionBanks(`const questionBankBIO101 = ${expression};`))
  assert.throws(() => extractQuestionBanks('const questionBankBIO101 = [{question: "Q";'), /questions.js:1:/)
})

test('supports literal boolean, null, and negative numeric values without accepting invalid answers', () => {
  const banks = extractQuestionBanks('const questionBankBIO101 = [{question:"Q?", options:["Yes","No"], answer:-1, explanation:null, extra:true}];')
  const result = mergeQuestions(banks[0].questions.map(value => question(value)))
  assert.equal(result.questions.length, 0)
  assert.match(result.invalid[0].reason, /available option/)
})

test('converts zero-based numeric and case-insensitive letter answer labels', () => {
  const result = mergeQuestions([
    question({ answer: 1 }),
    question({ question: 'Another?', answer: ' c ' }, 1),
  ])
  assert.deepEqual(result.questions.map(value => value.answer), ['B', 'C'])
  assert.equal(result.invalid.length, 0)
})

test('reordered duplicates compare correct answer text and preserve the first ordering', () => {
  const result = mergeQuestions([
    question(),
    question({ options: ['tt', 'TT', 'Tt'], answer: 'B', explanation: 'TT has two dominant alleles.' }, 1),
  ])
  assert.equal(result.questions.length, 1)
  assert.equal(result.duplicates.length, 1)
  assert.equal(result.conflicts.length, 0)
  assert.deepEqual(result.questions[0].options, ['TT', 'Tt', 'tt'])
  assert.equal(result.questions[0].answer, 'A')
  assert.equal(result.questions[0].explanation, 'TT has two dominant alleles.')
  assert.equal(result.questions[0].sources.length, 2)
  assert.equal(result.duplicates[0].record.sources[0].index, 1)
})

test('conflicting answers hold out the entire group, including matching duplicates', () => {
  const result = mergeQuestions([
    question(),
    question({ answer: 'B' }, 1),
    question({ options: ['tt', 'TT', 'Tt'], answer: 'B' }, 2),
    question({ question: 'Unrelated question?' }, 3),
  ])
  assert.equal(result.questions.length, 1)
  assert.equal(result.questions[0].question, 'Unrelated question?')
  assert.equal(result.conflicts.length, 1)
  assert.equal(result.conflicts[0].variants.length, 3)
  assert.equal(result.conflicts[0].sources.length, 3)
  assert.equal(result.duplicates.length, 0)
})

test('case-sensitive genetics, grammar, and stress content remains distinct', () => {
  const result = mergeQuestions([
    question(),
    question({ question: 'Select the stressed syllable.', options: ['REcord', 'reCORD'], answer: 0 }, 1),
    question({ question: 'Select the stressed syllable.', options: ['REcord', 'Record'], answer: 0 }, 2),
    question({ question: 'Which Genotype is homozygous dominant?' }, 3),
  ])
  assert.equal(result.questions.length, 4)
  assert.equal(result.invalid.length, 0)
})

test('generic stems with different options and different courses are not duplicates', () => {
  const result = mergeQuestions([
    question({ question: 'Which is correct?', options: ['A cell', 'An atom'] }),
    question({ question: 'Which is correct?', options: ['A plant', 'An animal'] }, 1),
    question({ question: 'Which is correct?', options: ['A cell', 'An atom'], courseId: 'bio102' }, 2),
  ])
  assert.equal(result.questions.length, 3)
  assert.equal(result.duplicates.length, 0)
})

test('normalizes NFC, whitespace, and typography while preserving mathematical meaning', () => {
  const first = question({ question: '  “Cafe\u0301” —  example? ', options: ['Yes\n indeed', 'No'] })
  const second = question({ question: '"Café" - example?', options: ['No', 'Yes indeed'], answer: 1 }, 1)
  assert.equal(questionKey(first), questionKey(second))
  assert.equal(mergeQuestions([first, second]).questions.length, 1)
  assert.notEqual(questionKey(question({ question: 'x²' })), questionKey(question({ question: 'x2' })))
  assert.notEqual(questionKey(question({ question: 'x−1' })), questionKey(question({ question: 'x-1' })))
})

test('rejects malformed questions, duplicate options, invalid answers, and missing provenance', () => {
  const malformed = [
    question({ question: ' ' }),
    question({ options: ['A'] }),
    question({ options: ['A', 'B', 'C', 'D', 'E'] }),
    question({ options: ['A', ' A '] }),
    question({ options: ['A', ''] }),
    question({ options: ['A', 5] }),
    question({ answer: 3 }),
    question({ answer: -1 }),
    question({ answer: 1.5 }),
    question({ answer: '0' }),
    question({ answer: 'E' }),
    question({ explanation: {} }),
    question({ source: undefined }),
    question({ courseId: 'unknown' }),
    null,
  ]
  const result = mergeQuestions(malformed)
  assert.equal(result.invalid.length, malformed.length)
  assert.equal(result.questions.length, 0)
  assert.ok(result.invalid.every(value => typeof value.reason === 'string' && value.reason))
})

test('combines existing local banks, retains topics, and can merge prior results without mutation', () => {
  const local = question({ source: { repository: 'TopG local', file: 'src/data/questions/bio101.ts', index: 0 }, topicId: 'genetics', topicName: 'Genetics' })
  const incoming = question({ source: { ...source(0), repository: 'cbt' }, explanation: 'Existing explanation.' })
  const original = structuredClone([local, incoming])
  const first = mergeQuestions([local, incoming])
  assert.deepEqual([local, incoming], original)
  assert.equal(first.questions[0].topicId, 'genetics')
  assert.equal(first.questions[0].sources.length, 2)
  const second = mergeQuestions([...first.questions, incoming])
  assert.equal(second.questions.length, 1)
  assert.equal(second.questions[0].sources.length, 2)
  assert.equal(second.questions[0].explanation, 'Existing explanation.')
})
