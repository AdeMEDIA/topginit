import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'

const toModule = source => 'data:text/javascript;base64,' + Buffer.from(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText).toString('base64')
const read = path => readFile(new URL(path, import.meta.url), 'utf8')
const accessModule = toModule(await read('../src/services/access.ts'))
const library = await import(toModule((await read('../src/features/library/libraryCatalogue.ts')).replace('@/services/access', accessModule)))
const { parseStudyNote } = await import(toModule(await read('../src/features/library/studyNote.ts')))
const { MLS200_COURSES } = await import(toModule(await read('../src/data/anatomyCourses.ts')))
const student = { level:'200', faculty:'science', department:'mls', onboardingComplete:true }
const settings = { semester:'1st', levelSemesters:{}, publishedCourseIds:[] }
const note = (id, courseId, topicId, title) => ({ id, courseId, topicId, title, description:'Revision material', kind:'note' })

test('library groups all enrolled 200L courses into real subject categories, once each', () => {
  const groups = library.groupLibraryCourses(MLS200_COURSES)
  assert.deepEqual(groups.map(group => group.category.label), ['Anatomy','Biochemistry','Physiology','Microbiology','Medical Laboratory Science','Biostatistics','General Studies and Entrepreneurship'])
  assert.deepEqual(groups.flatMap(group => group.courses.map(course => course.id)).sort(), MLS200_COURSES.map(course => course.id).sort())
  assert.deepEqual(groups[0].courses.map(course => course.id), ['ana201','ana203','ana209'])
})
test('library guards enrolment and semester, independently of bank publication', () => {
  const course = MLS200_COURSES.find(course => course.id==='bch201')
  assert.equal(library.canAccessCourseLibrary(course, student, settings),true)
  assert.equal(library.canAccessCourseLibrary(course, {...student,department:'medicine'}, settings),false)
  assert.equal(library.canAccessCourseLibrary(course, {...student,level:'100'}, settings),false)
  assert.equal(library.canAccessCourseLibrary({...course,semester:'2nd'}, student, settings),false)
  assert.equal(library.canAccessCourseLibrary({...course,semester:'2nd'}, student, {...settings,levelSemesters:{200:'2nd'}}),true)
})
test('default All Materials de-duplicates course readers while search, filters and saved can retrieve course-specific notes', () => {
  const notes = [note('guide',null,undefined,'General guide'),note('ana','ana201','upper-bones','Shoulder girdle — Study notes'),note('review','ana201','upper-bones','Shoulder girdle — Quick revision'),note('pio','pio203','synapses','Transmission notes')]
  const defaults={kind:'all',course:'all',topic:'all',query:'',saved:[]}
  const filter=patch=>library.filterLibraryMaterials(notes,{...defaults,...patch},MLS200_COURSES).map(note=>note.id)
  assert.deepEqual(filter({}),['guide'])
  assert.deepEqual(filter({ query:'ANA201' }),['ana','review'])
  assert.deepEqual(filter({ query:'upper limb bones' }),['ana','review'])
  assert.deepEqual(filter({ course:'pio203' }),['pio'])
  assert.deepEqual(filter({ course:'ana201',topic:'upper-bones' }),['ana','review'])
  assert.deepEqual(filter({ kind:'saved',saved:['guide','review'] }),['guide','review'])
})
test('valid material deep links go to dedicated topic URLs and invalid topics do not create a reader link', () => {
  const course=MLS200_COURSES.find(course=>course.id==='ana201')
  assert.equal(library.materialReaderUrl(note('one','ana201','upper-bones','Title'),course),'/app/library/ana201/upper-bones#material-one')
  assert.equal(library.materialReaderUrl(note('one','ana201','wrong','Title'),course),undefined)
  assert.equal(library.materialReaderUrl({...note('one','ana201','upper-bones','PDF'),kind:'document'},course),undefined)
  assert.equal(library.categoryLibraryUrl('anatomy'),'/app/library/category/anatomy')
})
test('study parser retains text and formats provided memory codes, references and lists without inventing content', () => {
  const data=parseStudyNote('## Structure\nThis is a paragraph.\n\n- One\n- Two\n\n1. First\n2. Second\n\nMemory code: ABC.\n\nLecture reference: Provided notes.\n\n<script>not markup</script>')
  assert.deepEqual(data.map(block=>block.kind),['heading','paragraph','bullets','numbers','memory','source','paragraph'])
  assert.deepEqual(data[2].items,['One','Two'])
  assert.equal(data[4].text,'Memory code: ABC.')
  assert.equal(data[5].text,'Lecture reference: Provided notes.')
  assert.equal(data[6].text,'<script>not markup</script>')
  assert.equal(parseStudyNote('A plain paragraph.').length,1)
})
