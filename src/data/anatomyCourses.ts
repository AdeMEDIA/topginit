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

  courseWithTopics('sta201', 'STA 201', 'Biostatistics', 2, [
    ['foundations', 'Foundations of biostatistics', 10], ['investigation', 'Statistical investigation and MLS applications', 10],
    ['samples-variables', 'Populations, sampling and variables', 12], ['center', 'Mean, median and mode', 14],
    ['spread', 'Dispersion and variability', 24],
  ]),
  // Starter practice aligned to course titles; lecturer materials pending.
  courseWithTopics('bch201', 'BCH 201', 'General Biochemistry I', 2, [
    ['carbs-lipids', 'Carbohydrates and lipids', 5],
    ['proteins', 'Amino acids and protein structure', 5],
    ['enzymes', 'Enzymes, ATP and metabolism', 5],
    ['nucleic-water', 'Nucleic acids and molecular fundamentals', 5],
  ]),
  courseWithTopics('bch203', 'BCH 203', 'General Biochemistry Practical I', 2, [
    ['concentration', 'Solution concentration and dilutions', 5],
    ['buffers', 'pH and buffer principles', 5],
    ['measurement', 'Measurement and analytical quality', 5],
    ['safe-practice', 'Safe practical work and records', 5],
  ]),
  courseWithTopics('mls201', 'MLS 201', 'Introduction to Medical Laboratory Science', 2, [
    ['specialties', 'Medical laboratory science and specialties', 5],
    ['workflow', 'Stages of the testing process', 5],
    ['quality', 'Quality systems, controls and errors', 5],
    ['biosafety-ethics', 'Biosafety and professional conduct', 5],
  ]),
  courseWithTopics('pio201', 'PIO 201', 'Introductory Physiology and Blood', 2, [
    ['homeostasis', 'Introductory physiology and homeostasis', 5],
    ['transport', 'Membrane transport and body fluids', 5],
    ['blood-components', 'Blood components and plasma', 5],
    ['hematopoiesis-hemostasis', 'Blood cell formation and hemostasis', 5],
  ]),
  courseWithTopics('gst201', 'GST 201', 'Introduction to Philosophy, Logic and Human Existence', 2, [
    ['branches', 'Philosophy, knowledge and reality', 5],
    ['logic', 'Arguments, validity and inference', 5],
    ['fallacies', 'Informal fallacies and critical reasoning', 5],
    ['human-ethics', 'Human existence, freedom and ethics', 5],
  ]),
  courseWithTopics('gst203', 'GST 203', 'Feasibility Plan and Investment Decision Making', 1, [
    ['feasibility', 'Feasibility study and market assessment', 5],
    ['cost-volume', 'Costs, contribution and break-even', 5],
    ['investment', 'Investment appraisal: payback and NPV', 5],
    ['risk-decisions', 'Cash flow, sensitivity and feasibility decisions', 5],
  ]),
]
