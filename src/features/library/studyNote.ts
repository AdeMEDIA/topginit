type TextKind = 'heading' | 'paragraph' | 'memory' | 'source'
type ListKind = 'bullets' | 'numbers'
export type StudyBlock = { [K in TextKind]: { kind: K; text: string } }[TextKind] | { [K in ListKind]: { kind: K; items: string[] } }[ListKind]

/** Render simple lecturer-note formatting as React text, not raw HTML. */
export function parseStudyNote(body: string): StudyBlock[] {
  const result: StudyBlock[] = []
  const isMemory = (text: string) => /^(memory (?:aid|code|cue|tip)|mnemonic|remember(?: this)?|recall (?:cue|shortcut))\b/i.test(text)
  for (const chunk of body.split(/\r?\n\s*\r?\n/)) {
    let lines = chunk.trim().split(/\r?\n/).map(line => line.trim()).filter(Boolean)
    if (!lines.length) continue
    while (lines.length && /^#{1,4}\s+/.test(lines[0])) {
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
      if (/^(lecture reference(?:s)?|source(?:s)?|reference(?:s)?|attribution)\s*:/i.test(text)) result.push({ kind: 'source', text })
      else if (isMemory(text)) result.push({ kind: 'memory', text })
      else result.push({ kind: 'paragraph', text })
    }
  }
  return result
}
