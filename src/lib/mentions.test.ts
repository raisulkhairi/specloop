import { describe, expect, it } from 'vitest'
import { decodeMentions, encodeMentions, mentionLabel, parseMentions } from './mentions'
import { makeNode } from './nodeFactory'

const shape = (id: string, label: string) => makeNode({ kind: 'shape', shape: 'process', label }, { x: 0, y: 0 }, id)

describe('encodeMentions', () => {
  it('@Label yang tercatat → token pasti; teks lain tidak berubah', () => {
    const t = encodeMentions('ubah @Validasi login jadi merah', [{ id: 'login', label: 'Validasi login' }])
    expect(t).toBe('ubah @[Validasi login](login) jadi merah')
  })
  it('label sama dua kali → id dipakai berurutan; label terpanjang didahulukan', () => {
    const ms = [{ id: 'a', label: 'Login' }, { id: 'b', label: 'Login' }, { id: 'c', label: 'Login API' }]
    expect(encodeMentions('@Login API lalu @Login dan @Login', ms)).toBe('@[Login API](c) lalu @[Login](a) dan @[Login](b)')
  })
  it('mention yang sudah diedit user jadi teks biasa', () => {
    expect(encodeMentions('cek @Validasi', [{ id: 'login', label: 'Validasi login' }])).toBe('cek @Validasi')
  })
})

describe('parseMentions', () => {
  it('memecah teks dan token', () => {
    expect(parseMentions('hapus @[Error](err) dan @[Done](done).')).toEqual([
      { text: 'hapus ' }, { mention: { label: 'Error', id: 'err' } }, { text: ' dan ' }, { mention: { label: 'Done', id: 'done' } }, { text: '.' },
    ])
    expect(parseMentions('tanpa mention')).toEqual([{ text: 'tanpa mention' }])
  })
})

describe('mentionLabel', () => {
  it('label aman untuk token', () => {
    expect(mentionLabel(shape('x', 'Cek [stok]\ngudang'))).toBe('Cek stok gudang')
    expect(mentionLabel(shape('y', 'x'.repeat(60))).length).toBe(40)
  })
})

describe('decodeMentions (untuk mengedit)', () => {
  it('token → @Label + referensi; encode lagi menghasilkan teks semula', () => {
    const src = 'sambungkan @[Validasi login](login) ke @[Dashboard](dash)'
    const d = decodeMentions(src)
    expect(d).toEqual({ text: 'sambungkan @Validasi login ke @Dashboard', refs: [{ id: 'login', label: 'Validasi login' }, { id: 'dash', label: 'Dashboard' }] })
    expect(encodeMentions(d.text, d.refs)).toBe(src)
  })
})
