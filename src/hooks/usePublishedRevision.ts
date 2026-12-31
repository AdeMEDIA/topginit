import { useEffect, useMemo, useState } from 'react'
import { useAuthStore } from '@/stores/authStore'
import { useAcademicStore } from '@/stores/academicStore'
import { listMaterials } from '@/services/materials'
import { authorizedStudyNotes, buildRevisionCards } from '@/services/revisionLinks'
import type { Material } from '@/types/material'

export function usePublishedRevision(courseId?: string, enabled = true) {
  const { user } = useAuthStore()
  const { settings } = useAcademicStore()
  const key = JSON.stringify([user?.id,user?.faculty,user?.department,user?.level,user?.onboardingComplete,settings.revision,courseId,enabled])
  const [state,setState] = useState<{key:string; data:Material[]; loading:boolean; error:string}>({key:'',data:[],loading:true,error:''})
  const [retry,setRetry] = useState(0)
  useEffect(() => {
    let active = true
    if (!enabled || !user) { setState({key,data:[],loading:false,error:''}); return }
    setState({key,data:[],loading:true,error:''})
    listMaterials(false,courseId).then(data => { if(active) setState({key,data,loading:false,error:''}) })
      .catch(() => { if(active) setState({key,data:[],loading:false,error:'Published revision notes could not be loaded.'}) })
    return () => { active = false }
  },[key,retry])
  const current = state.key === key ? state : {data:[],loading:true,error:''}
  const notes = useMemo(() => authorizedStudyNotes(current.data,user,settings),[current.data,user,settings])
  const cards = useMemo(() => buildRevisionCards(notes),[notes])
  return {notes,cards,loading:current.loading,error:current.error,retry:() => setRetry(value=>value+1)}
}
