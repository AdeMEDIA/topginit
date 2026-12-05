export type MaterialKind = 'document' | 'note' | 'tip'
export interface Material {
  id: string
  title: string
  description: string
  kind: MaterialKind
  courseId: string | null
  body: string
  filePath: string | null
  fileName: string | null
  fileSize: number | null
  published: boolean
  updatedAt: string
}
export type MaterialDraft = Pick<Material, 'title' | 'description' | 'kind' | 'courseId' | 'body'>
