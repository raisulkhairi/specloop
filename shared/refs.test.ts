import { describe, expect, it } from 'vitest'
import { filePathToHash, hashToFilePath, rewriteRefs } from './refs.ts'

describe('filePathToHash / hashToFilePath', () => {
  it('setiap segmen di-encode, / dipertahankan', () => {
    expect(filePathToHash('flows/my login.canvas.json')).toBe('#/f/flows/my%20login.canvas.json')
  })
  it('path ber-spasi & unicode bolak-balik lewat hash (dengan/tanpa ?node=)', () => {
    const p = 'dokumen/rencana ü.md'
    expect(hashToFilePath(filePathToHash(p) + '?node=x')).toBe(p)
    expect(hashToFilePath(filePathToHash(p))).toBe(p)
  })
  it('hash lain → null', () => {
    expect(hashToFilePath('#/p/prj/doc')).toBeNull()
    expect(hashToFilePath('')).toBeNull()
  })
})

describe('rewriteRefs', () => {
  it('rewrite file: embed & link; prefiks mirip tidak tersentuh', () => {
    const md = '```embed\ndoc: flows/login.canvas.json\nnode: a\n```\n[x](#/f/flows/login.canvas.json?node=a) [y](#/f/flows/login.canvas.json.bak)'
    expect(rewriteRefs(md, 'flows/login.canvas.json', 'auth/masuk.canvas.json'))
      .toBe('```embed\ndoc: auth/masuk.canvas.json\nnode: a\n```\n[x](#/f/auth/masuk.canvas.json?node=a) [y](#/f/flows/login.canvas.json.bak)')
  })
  it('rewrite folder: semua file di bawahnya, bukan folder berprefiks sama', () => {
    expect(rewriteRefs('doc: flows/a.canvas.json\n#/f/flows/b%20c.md #/f/flowsX/a.md', 'flows', 'alur'))
      .toBe('doc: alur/a.canvas.json\n#/f/alur/b%20c.md #/f/flowsX/a.md')
  })
  it('path baru ber-spasi ditulis ter-encode di link, mentah di doc:', () => {
    expect(rewriteRefs('doc: a.md\n[a](#/f/a.md)', 'a.md', 'b c.md')).toBe('doc: b c.md\n[a](#/f/b%20c.md)')
  })
  it('di dalam string JSON (komentar kanvas) ikut diganti', () => {
    const json = JSON.stringify({ text: 'lihat #/f/flows/login.canvas.json?node=x' })
    expect(JSON.parse(rewriteRefs(json, 'flows', 'alur')).text).toBe('lihat #/f/alur/login.canvas.json?node=x')
  })
  it('tanpa referensi → teks sama persis', () => {
    expect(rewriteRefs('tidak ada apa-apa', 'a.md', 'b.md')).toBe('tidak ada apa-apa')
  })
})

describe('rewriteRefs path berspasi (temuan review C1)', () => {
  it('rename file berspasi memperbarui baris doc:', () => {
    expect(rewriteRefs('```embed\ndoc: Editor baru.canvas.json\n```', 'Editor baru.canvas.json', 'Login.canvas.json')).toBe('```embed\ndoc: Login.canvas.json\n```')
  })
})
