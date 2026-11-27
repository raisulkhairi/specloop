import { useCallback, useEffect, useState } from 'react'
import { useDocStore } from './store/useDocStore'
import { Home } from './pages/Home'
import { ProjectPage } from './pages/ProjectPage'
import { Toaster } from './components/Toast'
import { DialogHost } from './components/Dialog'
import { splitHash } from './lib/elementLink'
import { useFocusRequest } from './lib/embedContext'

/** `#/p/<project>` atau `#/p/<project>/<file>`; kosong = Home (daftar project) */
type Route = { project: string | null; doc: string | null }
const parseHash = (): Route => {
  // link elemen `…/<file>?node=<id>`: minta Editor menyorot elemennya, lalu buang query dari URL
  const { path, node } = splitHash(location.hash)
  if (node) {
    useFocusRequest.setState({ nodeId: node })
    history.replaceState(null, '', path || '#')
  }
  const m = path.match(/^#\/p\/([^/]+)(?:\/(.+))?$/)
  if (m) return { project: m[1], doc: m[2] ?? null }
  // tautan lama `#/d/<file>` → arahkan ke project pemilik file
  const legacy = location.hash.match(/^#\/d\/(.+)$/)?.[1]
  const d = legacy ? useDocStore.getState().docs[legacy] : undefined
  return d?.projectId ? { project: d.projectId, doc: d.id } : { project: null, doc: null }
}

export default function App() {
  const [route, setRoute] = useState<Route>(parseHash)
  const projectExists = useDocStore((s) => (route.project ? Boolean(s.projects[route.project]) : false))

  useEffect(() => {
    const onHash = () => setRoute(parseHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const openProject = useCallback((projectId: string, docId?: string) => { location.hash = `/p/${projectId}${docId ? `/${docId}` : ''}` }, [])
  const openDoc = useCallback((docId: string, replace = false) => {
    const d = useDocStore.getState().docs[docId]
    if (!d?.projectId) return
    const hash = `#/p/${d.projectId}/${docId}`
    // pemilihan otomatis tidak menambah riwayat back
    if (replace) { history.replaceState(null, '', hash); setRoute(parseHash()) }
    else location.hash = hash
  }, [])
  const home = useCallback(() => { location.hash = '' }, [])

  return (
    <>
      {route.project && projectExists
        ? <ProjectPage key={route.project} projectId={route.project} docId={route.doc} onOpenDoc={openDoc} onHome={home} />
        : <Home onOpenProject={openProject} />}
      <Toaster />
      <DialogHost />
    </>
  )
}
