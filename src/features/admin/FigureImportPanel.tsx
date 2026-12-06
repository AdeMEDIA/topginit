import { useState } from 'react'
import { Image, Upload } from 'lucide-react'
import { z } from 'zod'
import { Button } from '@/components/ui/Button'
import { getCourseById } from '@/data/courses'
import { supabase } from '@/lib/backend'

const bundle = z.object({ version: z.literal(1), figures: z.array(z.object({
  id: z.string().regex(/^[a-f0-9]{64}$/),
  course_id: z.string().regex(/^[a-z0-9]{3,24}$/),
  topic_id: z.string().regex(/^[a-z][a-z0-9_-]{0,79}$/),
  position: z.number().int().min(0).max(10000),
  caption: z.string().trim().min(3).max(240),
  image_base64: z.string().min(32).max(240000).regex(/^\/9j\/[A-Za-z0-9+/]+={0,2}$/),
})).min(1).max(500) })

export function FigureImportPanel() {
  const [file, setFile] = useState<File>()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const publish = async () => {
    if (!file || !supabase) return
    setBusy(true); setMessage(''); setError('')
    let done = 0
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error('Choose a figure bundle under 20 MB.')
      const parsed = bundle.safeParse(JSON.parse(await file.text()))
      if (!parsed.success) {
        const [, index, field] = parsed.error.issues[0].path
        throw new Error(typeof index === 'number' && typeof field === 'string'
          ? `Figure ${index + 1} has an invalid ${field.replaceAll('_', ' ')}.`
          : 'Choose a valid TopG figure bundle.')
      }
      const { figures } = parsed.data
      if (new Set(figures.map(figure => figure.id)).size !== figures.length || figures.some(figure => !getCourseById(figure.course_id)?.topics.some(topic => topic.id === figure.topic_id))) {
        throw new Error('The bundle contains duplicate figures or unknown course topics.')
      }
      for (let offset = 0; offset < figures.length; offset += 5) {
        const batch = figures.slice(offset, offset + 5)
        const { error: uploadError } = await supabase.from('course_figures').upsert(batch)
        if (uploadError) throw new Error(`Publishing stopped after ${done} figures. Check that the course update has been applied, then retry the same bundle.`)
        done += batch.length
        setMessage(`${done} of ${figures.length} figures published`)
      }
      setMessage(`${done} figures published. They are now visible in the course reader.`)
    } catch (cause) {
      setError(cause instanceof SyntaxError ? 'Choose a valid TopG figure bundle.' : cause instanceof Error ? cause.message : 'Publishing failed.')
    } finally { setBusy(false) }
  }

  return <section className="panel admin-form">
    <div><h2 className="text-lg font-semibold">Course figures</h2><p className="text-sm muted">Publish a prepared figure bundle to its course topics.</p></div>
    <label className="upload-field"><Image size={24} /><strong>TopG figure bundle</strong><input type="file" accept=".json,application/json" disabled={busy} onChange={event => { setFile(event.target.files?.[0]); setMessage(''); setError('') }} /></label>
    {error && <p className="form-alert" role="alert">{error}</p>}
    {message && <p role="status" className="muted">{message}</p>}
    <Button type="button" loading={busy} disabled={!file} onClick={() => void publish()}><Upload size={16} /> Publish figures</Button>
  </section>
}
