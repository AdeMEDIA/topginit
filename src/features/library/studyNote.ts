type TextKind = 'heading' | 'paragraph' | 'memory' | 'source'
type ListKind = 'bullets' | 'numbers'
export type StudyBlock = { [K in TextKind]: { kind: K; text: string } }[TextKind] | { [K in ListKind]: { kind: K; items: string[] } }[ListKind]

/** Render simple lecturer-note formatting as React text, not raw HTML. */
export function parseStudyNote(body: string): StudyBlock[] {
  const result: StudyBlock[] = []
  const knownHeading = (text: string) => /^(?:study notes|core ideas|core concepts|quick revision|summary|learning objectives?|objectives?|key points?|exam traps?|common mistakes?|clinical relevance|clinical significance|deeper reading|deep dive|additional reading):?$/i.test(text)
  const isMemory = (text: string) => /^(memory (?:aid|code|cue|tip)|mnemonic|remember(?: this)?|recall (?:cue|shortcut))\b/i.test(text)
  for (const chunk of body.split(/\r?\n\s*\r?\n/)) {
    let lines = chunk.trim().split(/\r?\n/).map(line => line.trim()).filter(Boolean)
    if (!lines.length) continue
    while (lines.length && (/^#{1,4}\s+/.test(lines[0]) || knownHeading(lines[0]))) {
      const text = lines[0].replace(/^#{1,4}\s+/, '')
      lines = lines.slice(1)
      if (isMemory(text) && lines.length) { result.push({ kind: 'memory', text: [text, ...lines].join('\n') }); lines = [] }
      else result.push({ kind: isMemory(text) ? 'memory' : 'heading', text })
    }
    if (!lines.length) continue
    if (lines.every(line => /^[-*•]\s+/.test(line))) result.push({ kind: 'bullets', items: lines.map(line => line.replace(/^[-*•]\s+/, '')) })
    else if (lines.every(line => /^\d+[.)]\s+/.test(line))) result.push({ kind: 'numbers', items: lines.map(line => line.replace(/^\d+[.)]\s+/, '')) })
    else {
      const text = lines.join('\n')
      if (/^((?:lecture|study) reference(?:s)?|source(?:s)?|reference(?:s)?|attribution|scope)\s*:/i.test(text)) result.push({ kind: 'source', text })
      else if (isMemory(text)) result.push({ kind: 'memory', text })
      else result.push({ kind: 'paragraph', text })
    }
  }
  return result
}

export type ReadingLayer = 'quick' | 'core' | 'deep'
export const LAYER_LABELS: Record<ReadingLayer, string> = { quick: 'Quick revision', core: 'Core ideas', deep: 'Deeper reading' }
export const LAYER_ORDER: ReadingLayer[] = ['quick', 'core', 'deep']
interface ReadingMaterial { id: string; title: string; body: string; description?: string; kind: string }
interface ReadingPart { material: ReadingMaterial; blocks: StudyBlock[] }
export interface LayerContent { id: ReadingLayer; parts: ReadingPart[]; minutes: number }
export interface TopicReading { layers: LayerContent[]; sources: string[]; materialLayers: Record<string, ReadingLayer>; minutes: number }
const normal = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase()
const blockText = (block: StudyBlock) => 'text' in block ? block.text : block.items.join(' ')
export function readingMinutes(text: string) { const words = text.trim().split(/\s+/).filter(Boolean).length; return words ? Math.max(1, Math.ceil(words / 200)) : 0 }
export function materialLayer(title: string): ReadingLayer {
  const label = title.split(/\s+[\u2013\u2014-]\s+/).pop() ?? title
  if (/^(?:quick revision|quick review|recap|revision|summary)(?:\s*[:(].*)?$/i.test(label.trim())) return 'quick'
  if (/^(?:deeper reading|deep dive|in.depth|extended notes|additional reading|advanced notes)(?:\s*[:(].*)?$/i.test(label.trim())) return 'deep'
  return 'core'
}
const redundantHeading = (text: string, layer: ReadingLayer) => {
  const labels = { quick: /^(quick revision|quick review|revision|recap|summary)[:.]?$/i, core: /^(study notes|core ideas|core concepts|core notes)[:.]?$/i, deep: /^(deeper reading|deep dive|in.depth|extended notes|additional reading|advanced notes)[:.]?$/i }
  return labels[layer].test(text.trim())
}
/** Keep every existing material identity for bookmarks and direct links, while removing only exact repeats in each reading layer. Sources and scope statements are shared once across the topic. */
export function buildTopicReading(materials: readonly ReadingMaterial[]): TopicReading {
  const sources = new Map<string, string>()
  const groups: Record<ReadingLayer, ReadingPart[]> = { quick: [], core: [], deep: [] }
  const seen: Record<ReadingLayer, Set<string>> = { quick: new Set(), core: new Set(), deep: new Set() }
  const materialLayers: Record<string, ReadingLayer> = Object.create(null)
  for (const material of materials) {
    if (material.kind === 'document') continue
    const layer = materialLayer(material.title)
    materialLayers[material.id] = layer
    const blocks: StudyBlock[] = []
    for (const block of parseStudyNote(material.body)) {
      const text = blockText(block)
      if (block.kind === 'source') { const key = normal(text.replace(/^(?:(?:lecture|study)\s+)?references?\s*:/i, 'references:')); if (!sources.has(key)) sources.set(key, text); continue }
      if (block.kind === 'heading' && redundantHeading(text, layer)) continue
      const key = `${block.kind}:${normal(text)}`
      if (seen[layer].has(key)) continue
      seen[layer].add(key)
      blocks.push(block)
    }
    groups[layer].push({ material, blocks })
  }
  const layers = LAYER_ORDER.filter(layer => groups[layer].length > 0).map(id => ({ id, parts: groups[id], minutes: readingMinutes(groups[id].flatMap(part => part.blocks.map(blockText)).join(' ')) }))
  return { layers, sources: [...sources.values()], materialLayers, minutes: layers.reduce((sum, layer) => sum + layer.minutes, 0) }
}
export function resolveReadingLayer(reading: TopicReading, requested?: string | null, hash?: string) {
  let id: string | undefined
  try { if (hash?.startsWith('#material-')) id = decodeURIComponent(hash.slice(10)) } catch { /* malformed hash */ }
  const linked = id && reading.materialLayers[id]
  if (linked) return linked
  return reading.layers.find(layer => layer.id === requested)?.id ?? reading.layers[0]?.id
}
/** Only explicitly published quick-revision layers are eligible for a catch-up plan. */
export function catchupPlan<T extends {id: string; minutes: number}>(topics: readonly T[], days: 1 | 3) {
  const buckets: T[][] = Array.from({ length: days }, () => [])
  topics.forEach((topic, index) => { buckets[Math.min(days - 1, Math.floor(index * days / Math.max(1, topics.length)))].push(topic) })
  return buckets.filter(bucket => bucket.length).map((topics, index) => ({ day: index + 1, topics, minutes: topics.reduce((sum, topic) => sum + topic.minutes, 0) }))
}
export function figureCaption(caption: string) {
  const clean = caption.replace(/\s+/g, ' ').trim()
  const match = clean.match(/^(.+?),\s*(page|slide)\s+(\d+)\s*[\u2013\u2014-]\s*image\s+(\d+)$/i)
  return match ? `${match[1]} · ${match[2]} ${match[3]}, figure ${match[4]}` : clean
}
