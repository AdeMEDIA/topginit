import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, BookOpen, Eye, Layers, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { usePublishedRevision } from '@/hooks/usePublishedRevision'
import { revisionUrl } from '@/services/revisionLinks'

export function QuickRevisionPage() {
  const { cards, loading, error, retry } = usePublishedRevision()
  const [params,setParams] = useSearchParams()
  const courseId = params.get('course') ?? ''
  const topicId = params.get('topic') ?? ''
  const courses = [...new Map(cards.map(card=>[card.courseId,card.courseCode])).entries()]
  const topics = [...new Map(cards.filter(card=>!courseId || card.courseId===courseId).map(card=>[card.topicId,card.topicName])).entries()]
  const deck = cards.filter(card=>(!courseId || card.courseId===courseId) && (!topicId || card.topicId===topicId))
  const [index,setIndex] = useState(0)
  const [revealed,setRevealed] = useState(false)
  useEffect(()=>{setIndex(0);setRevealed(false)},[courseId,topicId])
  const position = Math.min(index,Math.max(0,deck.length-1))
  const card = deck[position]
  const select = (course: string, topic = '') => {
    const next = new URLSearchParams()
    if(course)next.set('course',course)
    if(topic)next.set('topic',topic)
    setParams(next)
  }
  const move = (next:number) => {setIndex(next);setRevealed(false)}
  return <div className="page-enter space-y-6 max-w-3xl">
    <Link to="/app/games" className="text-link"><ArrowLeft size={16} /> Back to games</Link>
    <div className="page-heading"><div><span className="eyebrow">Study flashcards</span><h1>Quick revision</h1><p>Recall the key points, then reveal the published summary. No timer or score.</p></div><Layers size={30} className="muted" aria-hidden="true" /></div>
    {loading ? <div className="panel p-6" role="status">Loading your revision notes…</div>
      : error ? <div className="form-alert" role="alert">{error} <button className="text-link" onClick={retry}>Retry</button></div>
      : <>
      {!!cards.length && <div className="panel p-4 flex flex-wrap gap-3">
        <label className="text-sm flex-1 min-w-0">Course<select className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 bg-white dark:bg-slate-800" value={courseId} onChange={e=>select(e.target.value)}><option value="">All courses</option>{courses.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
        {courseId && <label className="text-sm flex-1 min-w-0">Topic<select className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 bg-white dark:bg-slate-800" value={topicId} onChange={e=>select(courseId,e.target.value)}><option value="">All topics</option>{topics.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>}
      </div>}
      {!card ? <section className="panel empty-library"><BookOpen size={30} /><h2>No quick revision notes available{courseId || topicId ? ' for this selection' : ' yet'}</h2><p>Flashcards appear only when your course has published Quick Revision notes.</p>{cards.length>0 && <Link className="text-link" to={revisionUrl()}>Show all revision cards</Link>}<Link className="text-link" to="/app/library">Open library</Link></section> :
      <>
        <section className="panel p-6 sm:p-8 space-y-5" aria-label="Revision card">
          <div className="flex items-center justify-between gap-3"><span className="eyebrow">{card.courseCode}</span><span className="muted text-xs">Card {position+1} of {deck.length}</span></div>
          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden" role="progressbar" aria-label="Card position" aria-valuemin={1} aria-valuemax={deck.length} aria-valuenow={position+1}><span className="block h-full bg-primary-500 transition-all" style={{width:((position+1)/deck.length*100)+'%'}} /></div>
          <h2 className="font-display text-2xl">{card.topicName}</h2>
          {!revealed ? <div className="py-8 text-center space-y-5"><p className="muted">Try to explain the key points from this topic before checking the published revision note.</p><Button onClick={()=>setRevealed(true)}><Eye size={16} /> Reveal summary</Button></div> :
            <div className="space-y-3 text-sm leading-relaxed" aria-live="polite">
              <p className="eyebrow">From your published notes</p>
              {card.blocks.map((block,i)=>block.kind==='bullets'?<ul className="list-disc pl-5 space-y-1" key={i}>{block.items.map((item,j)=><li key={j}>{item}</li>)}</ul>
                :block.kind==='numbers'?<ol className="list-decimal pl-5 space-y-1" key={i}>{block.items.map((item,j)=><li key={j}>{item}</li>)}</ol>
                :block.kind==='heading'?<h3 key={i} className="font-semibold">{block.text}</h3>
                :<p key={i} className={'whitespace-pre-line '+(block.kind==='memory'?'rounded-lg bg-primary-50 dark:bg-primary-900/30 p-3':'')}>{block.text}</p>)}
              <div className="flex flex-wrap items-center gap-4"><Link className="text-link" to={card.noteUrl}>Open the original note <ArrowRight size={15} /></Link><button className="text-link" onClick={()=>setRevealed(false)}>Hide summary</button></div>
            </div>}
        </section>
        <nav className="flex flex-wrap justify-between gap-3" aria-label="Revision card navigation"><Button variant="outline" disabled={position===0} onClick={()=>move(position-1)}><ArrowLeft size={15} /> Previous</Button>{position===deck.length-1?<Button onClick={()=>move(0)}><RotateCcw size={15} /> Start again</Button>:<Button onClick={()=>move(position+1)}>Next <ArrowRight size={15} /></Button>}</nav>
      </>}
      </>}
  </div>
}
