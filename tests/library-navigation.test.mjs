import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'

const toModule = source => 'data:text/javascript;base64,' + Buffer.from(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText).toString('base64')
const read = path => readFile(new URL(path, import.meta.url), 'utf8')
const accessModule = toModule(await read('../src/services/access.ts'))
const library = await import(toModule((await read('../src/features/library/libraryCatalogue.ts')).replace('@/services/access', accessModule)))
const { parseStudyNote, buildTopicReading, materialLayer, resolveReadingLayer, catchupPlan, figureCaption } = await import(toModule(await read('../src/features/library/studyNote.ts')))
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

test('one reader defaults to published quick revision, removes exact repeats and preserves unique sources and scope once', () => {
  const mats = [
    {...note('core','ana201','upper-bones','Shoulder - Study notes'),body:'Core ideas:\nThis is the core idea.\n\n## Learning objectives\n- Learn the terms.\n\n## Clinical relevance\nClinical detail.\n\nLecture references: Provided note.\n\nScope: Limited lecture source.'},
    {...note('copy','ana201','upper-bones','Shoulder - Core ideas'),body:'## Core ideas\nThis is the core idea.\n\nLecture references: Provided note.'},
    {...note('quick','ana201','upper-bones','Shoulder - Quick revision'),body:'Quick revision:\nRecall the key term.\n\nStudy references: Provided note.\n\nScope: Limited lecture source.'},
  ]
  const reading=buildTopicReading(mats)
  assert.deepEqual(reading.layers.map(layer=>layer.id),['quick','core'])
  assert.equal(resolveReadingLayer(reading), 'quick')
  assert.equal(resolveReadingLayer(reading,'deep'), 'quick')
  assert.equal(resolveReadingLayer(reading,'quick','#material-core'),'core')
  assert.equal(reading.layers[1].parts[1].blocks.length,0)
  assert.equal(reading.layers[1].parts[0].blocks.filter(block=>block.kind==='heading').length,2)
  assert.deepEqual(reading.sources,['Lecture references: Provided note.','Scope: Limited lecture source.'])
  assert.equal(reading.materialLayers.copy,'core')
  assert.ok(reading.minutes>0)
  assert.equal(materialLayer('Summary statistics - Study notes'),'core')
  assert.equal(materialLayer('Topic - Deeper reading'),'deep')
  assert.equal(resolveReadingLayer(buildTopicReading([mats[0]])), 'core')
})
test('full text search stays scoped, finds body phrases, preserves deep links and highlights literal terms',()=>{
  const course=MLS200_COURSES.find(course=>course.id==='ana201')
  const material={...note('one','ana201','upper-bones','Title'),body:'The clavicle meets the sternum; remember A+B.'}
  const filters={kind:'all',course:'all',topic:'all',query:'sternum',saved:[]}
  assert.deepEqual(library.filterLibraryMaterials([material],filters,MLS200_COURSES).map(m=>m.id),['one'])
  assert.equal(library.materialReaderUrl(material,course,'sternum'),'/app/library/ana201/upper-bones?q=sternum#material-one')
  assert.match(library.matchingExcerpt(material,'sternum'),/sternum/)
  assert.deepEqual(library.textMatches('A+B, a+b','A+B'),[{text:'A+B',match:true},{text:', ',match:false},{text:'a+b',match:true}])
  assert.equal(library.matchesLibraryMaterial({...material,kind:'document'},'sternum',MLS200_COURSES),false)
})
test('catch-up groups only supplied eligible topics in order and estimates reading time; captions retain source descriptors',()=>{
  const topics=[{id:'a',minutes:2},{id:'b',minutes:3},{id:'d',minutes:1},{id:'f',minutes:4}]
  const one=catchupPlan(topics,1),three=catchupPlan(topics,3)
  assert.deepEqual(one,[{day:1,topics,minutes:10}])
  assert.deepEqual(three.flatMap(day=>day.topics),topics)
  assert.equal(three.length,3)
  assert.equal(three.reduce((sum,day)=>sum+day.minutes,0),10)
  assert.deepEqual(catchupPlan([],3),[])
  assert.equal(figureCaption('FUOYE Histology, page 12 — image 3'),'FUOYE Histology · page 12, figure 3')
  assert.equal(figureCaption('Named diagram: the actual caption'),'Named diagram: the actual caption')
})
