/**
 * Elemen "Struktur Folder": pohon folder/file yang ditulis sebagai teks berindentasi.
 * Menerima indentasi spasi/tab, keluaran perintah `tree` (├── └── │), gaya ASCII (|-- `--),
 * dan daftar markdown (- item). Nama berakhiran `/` atau yang punya anak = folder.
 * Komentar setelah `#` atau `//` ditampilkan redup di sampingnya.
 */

export type TreeRow = {
  name: string
  depth: number
  folder: boolean
  comment?: string
  /** anak terakhir dari induknya → konektor └ */
  last: boolean
  /** guides[j] = garis vertikal di kolom j (j < depth - 1) masih berlanjut */
  guides: boolean[]
}

export const TREE = { HEAD: 38, ROW: 24, INDENT: 18, PAD_X: 12, PAD_Y: 8, WIDTH: 300, MIN_WIDTH: 180 } as const
export const DEFAULT_TREE_COLOR = '#f59e0b'
export const DEFAULT_TREE_SOURCE = [
  'my-app/',
  '  src/',
  '    components/',
  '      Button.tsx',
  '    App.tsx',
  '    main.tsx  # entry point',
  '  public/',
  '    logo.svg',
  '  package.json',
  '  README.md',
].join('\n')

// awalan gambar pohon: spasi/tab, garis vertikal, dan cabang (├── └── |-- `-- +--)
const PREFIX = /^(?:[ \t│┃]|[├└┣┗╰|`+][─━-]*\s?)*/
const BULLET = /^[-*+]\s+/
const COMMENT = /\s+(?:#|\/\/)\s?(.*)$/

const width = (prefix: string) => [...prefix].reduce((w, ch) => w + (ch === '\t' ? 4 : 1), 0)

export function parseTree(source: string): TreeRow[] {
  const raw: { name: string; depth: number; folder: boolean; comment?: string }[] = []
  const stack: number[] = []
  for (const line of source.split('\n')) {
    if (!line.trim()) continue
    const prefix = line.match(PREFIX)?.[0] ?? ''
    let rest = line.slice(prefix.length)
    let w = width(prefix)
    const bullet = rest.match(BULLET)?.[0]
    if (bullet) { rest = rest.slice(bullet.length); w += bullet.length }
    if (!rest.trim()) continue
    let comment: string | undefined
    const c = rest.match(COMMENT)
    if (c) { comment = c[1].trim() || undefined; rest = rest.slice(0, c.index) }
    let name = rest.trim()
    const slash = name.length > 1 && name.endsWith('/')
    if (slash) name = name.slice(0, -1)
    // kedalaman relatif: indentasi berapa pun (2, 4, tab) dihitung dari tumpukan leluhur
    while (stack.length && stack[stack.length - 1] >= w) stack.pop()
    raw.push({ name, depth: stack.length, folder: slash, comment })
    stack.push(w)
  }

  const rows: TreeRow[] = raw.map((r, i) => ({ ...r, folder: r.folder || (raw[i + 1]?.depth ?? -1) > r.depth, last: true, guides: [] }))
  // anak terakhir: tidak ada saudara sebelum keluar dari induk
  for (let i = 0; i < rows.length; i++) {
    for (let k = i + 1; k < rows.length && rows[k].depth >= rows[i].depth; k++) {
      if (rows[k].depth === rows[i].depth) { rows[i].last = false; break }
    }
  }
  // garis vertikal leluhur: kolom j lanjut bila leluhur di kedalaman j+1 bukan anak terakhir
  const chain: TreeRow[] = []
  for (const r of rows) {
    chain.length = r.depth
    r.guides = Array.from({ length: Math.max(0, r.depth - 1) }, (_, j) => !chain[j + 1].last)
    chain[r.depth] = r
  }
  return rows
}

/** Ukuran node: tinggi mengikuti jumlah baris (juga baris teks saat diedit), lebar bisa diubah. */
export function treeSize(source: string, w: number = TREE.WIDTH) {
  const lines = Math.max(parseTree(source).length, source.trimEnd().split('\n').length, 1)
  return { width: Math.max(TREE.MIN_WIDTH, w), height: TREE.HEAD + TREE.PAD_Y * 2 + lines * TREE.ROW }
}

/** Teks gaya perintah `tree` (untuk disalin ke README, dsb.). */
export function asciiTree(rows: TreeRow[]): string {
  return rows.map((r) => {
    const lead = r.guides.map((g) => (g ? '│   ' : '    ')).join('') + (r.depth > 0 ? (r.last ? '└── ' : '├── ') : '')
    return `${lead}${r.name}${r.folder ? '/' : ''}${r.comment ? `  # ${r.comment}` : ''}`
  }).join('\n')
}

/** Teks tempelan yang tampak seperti keluaran `tree`. */
export const looksLikeTree = (text: string) => (text.match(/^[\s│|]*[├└|`+][─-]{2}/gm)?.length ?? 0) >= 2

export type FileKind = 'folder' | 'code' | 'style' | 'data' | 'doc' | 'image' | 'config' | 'file'
const EXT: Record<string, FileKind> = {
  ts: 'code', tsx: 'code', js: 'code', jsx: 'code', mjs: 'code', cjs: 'code', py: 'code', go: 'code', rs: 'code', java: 'code', kt: 'code',
  rb: 'code', php: 'code', c: 'code', h: 'code', cpp: 'code', cs: 'code', swift: 'code', vue: 'code', svelte: 'code', sh: 'code', sql: 'code', html: 'code',
  css: 'style', scss: 'style', sass: 'style', less: 'style',
  json: 'data', yaml: 'data', yml: 'data', toml: 'data', xml: 'data', csv: 'data',
  md: 'doc', mdx: 'doc', txt: 'doc', pdf: 'doc', rst: 'doc',
  png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', svg: 'image', webp: 'image', ico: 'image',
  env: 'config', lock: 'config', ini: 'config', conf: 'config',
}
export const FILE_COLOR: Record<FileKind, string> = {
  folder: DEFAULT_TREE_COLOR, code: '#60a5fa', style: '#f472b6', data: '#fbbf24', doc: '#a3a3a3', image: '#34d399', config: '#94a3b8', file: '#94a3b8',
}
export function fileKind(row: Pick<TreeRow, 'name' | 'folder'>): FileKind {
  if (row.folder) return 'folder'
  const n = row.name.toLowerCase()
  if (n.startsWith('.') || n === 'dockerfile' || n === 'makefile') return 'config'
  return EXT[n.split('.').pop() ?? ''] ?? 'file'
}
