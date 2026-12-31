import { getCourseById } from '@/data/courses'
import { canReadMaterial } from '@/services/materials'
import type { Material } from '@/types/material'
import type { User } from '@/types/user'
import type { AcademicSettings } from '@/types/academic'
import type { ExamResult } from '@/types/exam'
import type { Question } from '@/types/question'
import { materialLayer, parseStudyNote, type StudyBlock } from '@/features/library/studyNote'

export const revisionUrl = (courseId?: string, topicId?: string) => {
  const params = new URLSearchParams()
  if (courseId) params.set('course', courseId)
  if (topicId) params.set('topic', topicId)
  return '/app/games/revision' + (params.size ? '?' + params.toString() : '')
}
function topicExists(courseId: string, topicId: string) {
  return !!getCourseById(courseId)?.topics.some(topic => topic.id === topicId)
}
export function authorizedStudyNotes(materials: readonly Material[], user: User | null, settings: AcademicSettings): Material[] {
  if (!user) return []
  return materials.filter(material => material.kind !== 'document' && !!material.courseId && !!material.topicId &&
    topicExists(material.courseId, material.topicId) && !!material.body.trim() && canReadMaterial(material, user, settings))
}
export function exactTopicNote(notes: readonly Material[], courseId: string, topicId?: string) {
  if (!topicId || !topicExists(courseId, topicId)) return undefined
  const matching = notes.filter(note => note.published && note.kind !== 'document' && note.courseId === courseId && note.topicId === topicId && note.body.trim())
  matching.sort((a,b) => Number(materialLayer(a.title) !== 'core') - Number(materialLayer(b.title) !== 'core') || a.title.localeCompare(b.title) || a.id.localeCompare(b.id))
  const note = matching[0]
  return note ? '/app/library/' + encodeURIComponent(courseId) + '/' + encodeURIComponent(topicId) + '#material-' + encodeURIComponent(note.id) : undefined
}
function hasStudyText(block: StudyBlock) {
  return ('text' in block ? block.text.trim().length > 0 : block.items.some(item => item.trim()))
}
export interface RevisionCard { id: string; courseId: string; courseCode: string; topicId: string; topicName: string; title: string; blocks: StudyBlock[]; noteUrl: string }
export function buildRevisionCards(notes: readonly Material[]): RevisionCard[] {
  const cards: RevisionCard[] = []
  const seen = new Set<string>()
  for (const note of notes) {
    if (seen.has(note.id) || !note.published || note.kind === 'document' || !note.courseId || !note.topicId || materialLayer(note.title) !== 'quick') continue
    const course = getCourseById(note.courseId)
    const topic = course?.topics.find(item => item.id === note.topicId)
    if (!course || !topic) continue
    const blocks = parseStudyNote(note.body).filter(block => block.kind !== 'source' && hasStudyText(block))
    if (!blocks.some(block => block.kind !== 'heading')) continue
    seen.add(note.id)
    cards.push({ id: note.id, courseId: course.id, courseCode: course.code, topicId: topic.id, topicName: topic.name,
      title: note.title, blocks, noteUrl: '/app/library/' + encodeURIComponent(course.id) + '/' + encodeURIComponent(topic.id) + '#material-' + encodeURIComponent(note.id) })
  }
  return cards.sort((a,b) => a.courseCode.localeCompare(b.courseCode) || a.topicName.localeCompare(b.topicName) || a.id.localeCompare(b.id))
}
export function questionTopicId(result: ExamResult, question?: Question): string | undefined {
  if (question?.topicId) return topicExists(result.courseId,question.topicId) ? question.topicId : undefined
  // Older question snapshots were sometimes untagged. A single selected topic
  // safely identifies those questions; never guess in a multi-topic session.
  return result.topicIds.length === 1 && topicExists(result.courseId,result.topicIds[0]) ? result.topicIds[0] : undefined
}
export interface WeakTopic { courseId: string; topicId: string; courseCode: string; name: string; correct: number; total: number; avg: number }
export function weakTopicAccuracy(results: readonly ExamResult[]): WeakTopic[] {
  const topics = new Map<string, Omit<WeakTopic,'avg'>>()
  const add = (result: ExamResult, topicId: string, correct: number, total: number) => {
    const course = getCourseById(result.courseId)
    const topic = course?.topics.find(item => item.id === topicId)
    if (!course || !topic || total <= 0) return
    const key = result.courseId + ':' + topicId
    const item = topics.get(key) ?? { courseId: course.id, topicId, name: topic.name, courseCode: course.code, correct: 0, total: 0 }
    item.correct += correct; item.total += total
    topics.set(key,item)
  }
  // Only real question attempts are counted. Reading progress is deliberately
  // not an input; an opened/reviewed note never changes mastery or accuracy.
  for (const result of results) {
    if (result.questions?.length) {
      result.questions.forEach((question,index) => {
        const tid = questionTopicId(result,question)
        if (tid) add(result,tid,result.answers[index] === question.answer ? 1 : 0,1)
      })
    } else {
      const tid = questionTopicId(result)
      if (tid) add(result,tid,result.correct,result.total)
    }
  }
  return [...topics.values()].map(item => ({ ...item, avg: Math.round(item.correct / item.total * 100) }))
    .filter(item => item.avg < 60).sort((a,b) => a.avg-b.avg || b.total-a.total || a.courseId.localeCompare(b.courseId) || a.topicId.localeCompare(b.topicId))
}
