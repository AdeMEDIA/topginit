import type { Course, Topic } from '@/types/course'

const mls200 = { level: '200', semester: '1st', faculty: 'science', department: 'mls', requiresPublication: true } as const

const histologyTopics = [
  ['cell', 'Cell histology', 10],
  ['epithelium', 'Epithelial tissue and glands', 10],
  ['connective', 'Connective tissue', 10],
  ['bone', 'Bone histology', 10],
  ['muscle', 'Muscle tissue', 10],
  ['nervous', 'Nervous tissue', 10],
  ['respiratory', 'Respiratory histology', 8],
  ['digestive', 'Gastrointestinal histology', 8],
  ['liver', 'Liver histology', 8],
  ['renal', 'Renal histology', 8],
] as const

function courseWithTopics(id: string, code: string, name: string, unit: number, source: ReadonlyArray<readonly [string, string, number]>, examFormat?: Course['examFormat']): Course {
  let count = 0
  const topics: Topic[] = source.map(([id, name, qCount]) => {
    const startIdx = count
    count += qCount
    return { id, name, startIdx, endIdx: count, qCount }
  })
  return { ...mls200, id, code, name, unit, topics, qCount: count, gameQuestionCount: count, examFormat }
}

export const ANATOMY_COURSES: Course[] = [
  courseWithTopics('ana201', 'ANA 201', 'Anatomy of Upper and Lower Limb', 2, [
    ['upper-bones', 'Shoulder girdle and upper limb bones', 12], ['axilla-arm', 'Axilla, arm and brachial plexus', 12],
    ['forearm-hand', 'Forearm and hand', 12], ['lower-bones', 'Hip, thigh and leg bones', 12],
    ['lower-regions', 'Gluteal region, thigh and knee', 12], ['leg-foot', 'Leg compartments and foot', 12],
  ], 'true-false'),
  courseWithTopics('ana203', 'ANA 203', 'Basic Histology', 1, histologyTopics, 'true-false'),
  courseWithTopics('ana209', 'ANA 209', 'General and Systemic Embryology', 2, [
    ['gametes', 'Gametogenesis and reproductive cycles', 6], ['week-one', 'Fertilization and week one', 6],
    ['week-two-three', 'Implantation, gastrulation and twinning', 6], ['heart', 'Heart tube, looping and septation', 6],
    ['arches-flow', 'Pharyngeal apparatus and fetal circulation', 6], ['organ-pathways', 'Respiratory and urinary development', 6],
  ], 'true-false'),
]

export const MLS200_COURSES: Course[] = [
  ...ANATOMY_COURSES,
  courseWithTopics('pio203', 'PIO 203', 'Physiology of Excitable Tissues', 2, [
    ['homeostasis', 'Homeostasis and feedback', 12], ['nerve-signals', 'Membrane potential and nerve impulses', 12],
    ['synapses', 'Synapses and neuromuscular transmission', 12], ['contraction', 'Muscle contraction and force', 12],
  ]),
  courseWithTopics('mcb201', 'MCB 201', 'Introduction to General Microbiology', 2, [
    ['microbes', 'Microbiology and microbial groups', 12], ['bacteria', 'Bacterial classification and cell structure', 12],
    ['fungi', 'Fungal forms, life cycles and roles', 12], ['viruses', 'Basic viral structure and classification', 12],
  ]),
  courseWithTopics('ent211', 'ENT 211', 'Entrepreneurship and Innovation', 2, [
    ['concepts', 'Entrepreneurship and entrepreneurial traits', 12], ['opportunity', 'Opportunity, risk and entrepreneurial thinking', 12],
    ['innovation', 'Innovation and creative destruction', 12], ['enterprise', 'Enterprise formation and planning', 12],
  ]),
]
