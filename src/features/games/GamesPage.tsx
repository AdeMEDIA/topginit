import { Link } from 'react-router-dom'
import { Trophy, CalendarDays, Timer, ArrowUpRight, CheckCircle2, Layers } from 'lucide-react'
import { isTodayPlayed } from '@/services/games'
import { COURSES } from '@/data/courses'
import { courseAccess } from '@/services/access'
import { gameQuestionCount } from '@/lib/questionFormats'
import { useAuthStore } from '@/stores/authStore'
import { useAcademicStore } from '@/stores/academicStore'
import { usePublishedRevision } from '@/hooks/usePublishedRevision'
import { revisionUrl } from '@/services/revisionLinks'
export function GamesPage() {
  const dailyPlayed = isTodayPlayed()
  const { user } = useAuthStore()
  const { settings } = useAcademicStore()
  const { cards, loading: revisionLoading, error: revisionError } = usePublishedRevision()
  const count = COURSES.filter(c => courseAccess(c, user, settings) === 'available').reduce((sum, c) => sum + gameQuestionCount(c), 0)
  return <div className="page-enter space-y-7"><div className="page-heading"><div><h1>Games</h1><p>Practise with question-based challenges and flashcards from your published notes.</p></div></div>
    {!count && <div className="semester-notice"><strong>No challenge questions available yet</strong><p>Challenges open when question banks are published for your active semester.</p></div>}
    <div className="grid gap-5">
      {cards.length > 0 ? <Link to={revisionUrl()} className="panel p-6 sm:p-8 flex items-start sm:items-center gap-5 sm:gap-7 hover:border-primary-300 transition-colors"><div className="w-12 h-12 sm:w-16 sm:h-16 rounded-xl flex items-center justify-center shrink-0 bg-primary-50 text-primary-500"><Layers size={28} strokeWidth={1.5} /></div><div className="flex-1 min-w-0"><h2 className="text-xl font-semibold font-display">Quick revision flashcards</h2><p className="text-sm muted leading-relaxed mt-2">Recall key points, then reveal your published revision notes.</p><p className="text-xs muted mt-4">{cards.length} {cards.length === 1 ? 'card' : 'cards'} from your courses · Self-paced</p></div><ArrowUpRight size={21} className="muted shrink-0" /></Link> :
        <div className="panel p-6 sm:p-8 flex items-start gap-5"><Layers size={28} className="muted shrink-0" /><div><h2 className="font-semibold">Quick revision flashcards</h2><p className="text-sm muted mt-2">{revisionLoading ? 'Checking your published revision notes…' : revisionError ? 'Revision notes could not be loaded. Open the library to retry.' : 'Flashcards become available when Quick Revision notes are published for your courses.'}</p></div></div>}
      {[
      { id:'daily', icon:CalendarDays, color:'bg-primary-50 text-primary-500', title:'Daily challenge', description:'Answer 10 questions from your available courses. One attempt per day.', detail:'10 questions · New set each day', reward:'100–200 XP + 20 coins', done:dailyPlayed, minimum:10 },
      { id:'timeattack', icon:Timer, color:'bg-warning-50 text-warning-600', title:'Time attack', description:'Start with 60 seconds. Correct answers add 2 seconds; incorrect answers subtract 3.', detail:'60 seconds · Mixed courses', reward:'5 XP + 1 coin per correct answer', done:false, minimum:1 },
      { id:'millionaire', icon:Trophy, color:'bg-slate-100 text-slate-600', title:'Millionaire', description:'Answer 15 questions from one course. Three lifelines are available.', detail:'15 questions · Choose a course', reward:'Virtual prizes · Up to 50,000 XP', done:false, minimum:15 },
    ].map(({id, icon:Icon, color, title, description, detail, reward, done, minimum}) => {
      const content = <><div className={'w-12 h-12 sm:w-16 sm:h-16 rounded-xl flex items-center justify-center shrink-0 '+color}><Icon size={28} strokeWidth={1.5} /></div><div className="flex-1 min-w-0"><h2 className="text-xl font-semibold font-display">{title}</h2><p className="text-sm muted leading-relaxed mt-2 max-w-xl">{description}</p><p className="text-xs muted mt-4">{detail}</p><span className="inline-flex gap-1.5 items-center text-xs text-primary-500 mt-3">{done ? <><CheckCircle2 size={14} /> Completed today</> : count < minimum ? 'Awaiting questions' : reward}</span></div><ArrowUpRight size={21} className="muted shrink-0" /></>
      const cls = 'panel p-6 sm:p-8 flex items-start sm:items-center gap-5 sm:gap-7'
      return count >= minimum ? <Link key={id} to={'/app/games/'+id} className={cls + ' hover:border-primary-300 transition-colors'}>{content}</Link> : <div key={id} className={cls + ' opacity-70'}>{content}</div>
    })}</div>
    <p className="text-xs muted text-center">Prizes and coins have no cash value.</p>
  </div>
}
