import type { Doc, Folder, Project } from '../types'

type Folders = Record<string, Folder>

/** id folder beserta seluruh subfolder di bawahnya (rekursif). */
export function descendantFolderIds(folders: Folders, id: string): Set<string> {
  const out = new Set<string>([id])
  let grew = true
  while (grew) {
    grew = false
    for (const f of Object.values(folders)) {
      if (f.parentId && out.has(f.parentId) && !out.has(f.id)) { out.add(f.id); grew = true }
    }
  }
  return out
}

/** Folder boleh dipindah ke `target` asal bukan ke dirinya sendiri / turunannya. `null` = root. */
export function canMoveFolder(folders: Folders, id: string, target: string | null): boolean {
  if (!folders[id]) return false
  if (target === null) return true
  if (!folders[target]) return false
  return !descendantFolderIds(folders, id).has(target)
}

/** Jalur breadcrumb dari root ke folder `id` (tanpa root). Folder yang hilang/siklus dihentikan. */
export function folderPath(folders: Folders, id: string | null): Folder[] {
  const path: Folder[] = []
  const seen = new Set<string>()
  let cur = id ? folders[id] : undefined
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id)
    path.unshift(cur)
    cur = cur.parentId ? folders[cur.parentId] : undefined
  }
  return path
}

/** Folder induk sebuah doc; folder yang sudah tidak ada dianggap root. */
export const docFolder = (folders: Folders, d: Pick<Doc, 'folderId'>): string | null =>
  d.folderId && folders[d.folderId] ? d.folderId : null

/** Isi langsung sebuah folder (`null` = root): subfolder (A–Z) lalu file (terbaru dulu). */
export function folderContents(folders: Folders, docs: Record<string, Doc>, id: string | null) {
  const parentOf = (f: Folder) => (f.parentId && folders[f.parentId] ? f.parentId : null)
  return {
    folders: Object.values(folders).filter((f) => parentOf(f) === id).sort((a, b) => a.name.localeCompare(b.name)),
    docs: Object.values(docs).filter((d) => docFolder(folders, d) === id).sort((a, b) => b.updatedAt - a.updatedAt),
  }
}

/** Jumlah item langsung di dalam folder (subfolder + file). */
export function itemCount(folders: Folders, docs: Record<string, Doc>, id: string): number {
  const c = folderContents(folders, docs, id)
  return c.folders.length + c.docs.length
}

/** Pohon folder rata (urut A–Z per level) dengan kedalaman — untuk dialog "Pindahkan ke". */
export function folderTree(folders: Folders): { folder: Folder; depth: number }[] {
  const out: { folder: Folder; depth: number }[] = []
  const walk = (parent: string | null, depth: number) => {
    for (const f of folderContents(folders, {}, parent).folders) {
      out.push({ folder: f, depth })
      walk(f.id, depth + 1)
    }
  }
  walk(null, 0)
  return out
}

/** Folder & file milik satu project saja. */
export function projectScope(folders: Folders, docs: Record<string, Doc>, projectId: string) {
  const f: Folders = {}, d: Record<string, Doc> = {}
  for (const x of Object.values(folders)) if (x.projectId === projectId) f[x.id] = x
  for (const x of Object.values(docs)) if (x.projectId === projectId) d[x.id] = x
  return { folders: f, docs: d }
}

/** Ringkasan project untuk kartu di Home. */
export function projectStats(folders: Folders, docs: Record<string, Doc>, projectId: string) {
  const scope = projectScope(folders, docs, projectId)
  const files = Object.values(scope.docs).sort((a, b) => b.updatedAt - a.updatedAt)
  return {
    folderCount: Object.keys(scope.folders).length,
    fileCount: files.length,
    /** file kanvas terbaru untuk pratinjau */
    latestCanvas: files.find((x) => (x.kind ?? 'canvas') === 'canvas') ?? null,
    latest: files[0] ?? null,
  }
}

/**
 * Migrasi: folder & file yang belum punya project (data lama) dikumpulkan ke satu project baru.
 * Tidak mengubah apa pun bila semuanya sudah ber-project.
 */
export function adoptOrphans(
  s: { docs: Record<string, Doc>; folders: Folders; projects: Record<string, Project> },
  newProjectId: string,
  name = 'Project saya',
) {
  const orphanDocs = Object.values(s.docs).filter((d) => !d.projectId || !s.projects[d.projectId])
  const orphanFolders = Object.values(s.folders).filter((f) => !f.projectId || !s.projects[f.projectId])
  if (!orphanDocs.length && !orphanFolders.length) return s
  const folders = { ...s.folders }, docs = { ...s.docs }
  for (const f of orphanFolders) folders[f.id] = { ...f, projectId: newProjectId }
  for (const d of orphanDocs) docs[d.id] = { ...d, projectId: newProjectId }
  const updatedAt = Math.max(0, ...orphanDocs.map((d) => d.updatedAt))
  return { docs, folders, projects: { ...s.projects, [newProjectId]: { id: newProjectId, name, updatedAt } } }
}
