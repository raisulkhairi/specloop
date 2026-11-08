import { describe, expect, it } from 'vitest'
import { flipCard, isManyEnd, looksLikeSql, parseMermaidEr, parseSql, rowCenter, serializeSql, TABLE, tableSize, type ErdParse } from './erd.ts'

const ok = (r: ErdParse) => { if (!r.ok) throw new Error(`line ${r.line}: ${r.error}`); return r }
const cols = (r: ReturnType<typeof ok>, table: string) =>
  r.tables.find((t) => t.name === table)!.columns.map((c) => `${c.name}:${c.type}${c.pk ? ':pk' : ''}${c.fk ? ':fk' : ''}${c.unique ? ':uq' : ''}${c.nullable ? ':null' : ''}`)
const rels = (r: ReturnType<typeof ok>) => r.relations.map((x) => `${x.from}.${x.fromColumn ?? '*'} ${x.card} ${x.to}.${x.toColumn ?? '*'}${x.optional ? ' opt' : ''}`)

describe('parseSql', () => {
  it('kolom, tipe bertingkat & berkurung, constraint inline', () => {
    const r = ok(parseSql(`CREATE TABLE users (
      id SERIAL PRIMARY KEY,
      email VARCHAR(255) NOT NULL UNIQUE,
      total NUMERIC(12, 2) DEFAULT 0,
      seen_at TIMESTAMP WITH TIME ZONE NOT NULL,
      name text
    );`))
    expect(cols(r, 'users')).toEqual(['id:SERIAL:pk', 'email:VARCHAR(255):uq', 'total:NUMERIC(12, 2):null', 'seen_at:TIMESTAMP WITH TIME ZONE', 'name:text:null'])
  })

  it('kutip, skema, IF NOT EXISTS, komentar -- dan /* */', () => {
    const r = ok(parseSql('-- awal\nCREATE TABLE IF NOT EXISTS public."User Account" (\n  `id` int NOT NULL, /* kunci */\n  [Full Name] nvarchar(100)\n);'))
    expect(r.tables[0].name).toBe('User Account')
    expect(cols(r, 'User Account')).toEqual(['id:int', 'Full Name:nvarchar(100):null'])
  })

  it('FK inline, tingkat tabel, ALTER TABLE; PK komposit; 1-1 bila FK unik/satu-satunya PK', () => {
    const r = ok(parseSql(`
      CREATE TABLE users (id bigint PRIMARY KEY);
      CREATE TABLE orders (id bigint PRIMARY KEY, user_id bigint NOT NULL REFERENCES users(id), coupon_id int);
      CREATE TABLE profiles (user_id bigint PRIMARY KEY, CONSTRAINT fk FOREIGN KEY (user_id) REFERENCES users (id));
      CREATE TABLE items (order_id bigint, sku varchar(20), PRIMARY KEY (order_id, sku));
      CREATE TABLE coupons (id int PRIMARY KEY);
      ALTER TABLE items ADD CONSTRAINT fk_o FOREIGN KEY (order_id) REFERENCES orders(id);
      ALTER TABLE ONLY orders ADD FOREIGN KEY (coupon_id) REFERENCES coupons;`))
    expect(rels(r)).toEqual([
      'orders.user_id n-1 users.id',
      'profiles.user_id 1-1 users.id',
      'items.order_id n-1 orders.id',
      'orders.coupon_id n-1 coupons.id opt', // kolom referensi default = PK induk; FK nullable → opsional
    ])
    expect(cols(r, 'items')).toEqual(['order_id:bigint:pk:fk', 'sku:varchar(20):pk'])
  })

  it('pernyataan lain diabaikan dengan peringatan; FK ke tabel di luar SQL tetap dibawa', () => {
    const r = ok(parseSql('CREATE TABLE a (id int, b_id int REFERENCES b(id), c_id int REFERENCES c); CREATE INDEX i ON a(id); INSERT INTO a VALUES (1);'))
    expect(r.warnings).toEqual(['CREATE INDEX diabaikan', 'INSERT INTO diabaikan'])
    expect(rels(r)).toEqual(['a.b_id n-1 b.id opt', 'a.c_id n-1 c.* opt'])
  })

  it.each([
    ['SELECT 1;', 1, /tidak dikenali/],
    ['CREATE TABLE a (id int);\n\nFOO bar;', 3, /tidak dikenali/],
    ['CREATE TABLE a (id int); CREATE TABLE a (x int);', 1, /dua kali/],
    ['-- kosong', 1, /Tidak ada CREATE TABLE/],
  ])('error bernomor baris: %j', (src, line, msg) => {
    const r = parseSql(src)
    expect(r.ok).toBe(false)
    if (!r.ok) { expect(r.line).toBe(line); expect(r.error).toMatch(msg) }
  })

  it('looksLikeSql', () => {
    expect(looksLikeSql('create table x (id int)')).toBe(true)
    expect(looksLikeSql('flowchart TD')).toBe(false)
  })
})

describe('serializeSql', () => {
  it('round-trip stabil: PK tunggal/komposit, NOT NULL, UNIQUE, FK, nama berkutip', () => {
    const src = `CREATE TABLE users (id bigserial PRIMARY KEY, "E-mail" varchar(255) NOT NULL UNIQUE, nick text);
      CREATE TABLE orders (id bigint PRIMARY KEY, user_id bigint NOT NULL REFERENCES users(id));
      CREATE TABLE tags (post_id int, tag text, PRIMARY KEY (post_id, tag));`
    const once = serializeSql(ok(parseSql(src)).tables, ok(parseSql(src)).relations)
    const r2 = ok(parseSql(once))
    expect(serializeSql(r2.tables, r2.relations)).toBe(once)
    expect(once).toContain('"E-mail" varchar(255) NOT NULL UNIQUE')
    expect(once).toContain('FOREIGN KEY (user_id) REFERENCES users(id)')
    expect(once).toContain('PRIMARY KEY (post_id, tag)')
    expect(once).toContain('  nick text\n') // nullable → tanpa NOT NULL (kolom terakhir, tanpa koma)
  })

  it('relasi tanpa kolom ditulis sebagai komentar', () => {
    expect(serializeSql([{ name: 'a', columns: [] }], [{ from: 'a', to: 'b', card: '1-n', label: 'punya' }])).toContain('-- relasi a 1-N b (punya)')
  })
})

describe('parseMermaidEr', () => {
  it('entitas, atribut (PK/FK/UK, komentar, tipe berkurung), alias, relasi & kardinalitas', () => {
    const r = ok(parseMermaidEr(`erDiagram
      CUSTOMER ||--o{ ORDER : places
      ORDER ||--|{ LINE_ITEM : "contains"
      CUSTOMER {
        string id PK
        string email UK "login"
        varchar(20) phone
        int org_id FK
      }
      p["Person"] {
        int id PK
      }
      p }|..|| CUSTOMER : is
      DELIVERY`))
    expect(r.tables.map((t) => t.name)).toEqual(['CUSTOMER', 'ORDER', 'LINE_ITEM', 'Person', 'DELIVERY'])
    expect(cols(r, 'CUSTOMER')).toEqual(['id:string:pk', 'email:string:uq', 'phone:varchar(20)', 'org_id:int:fk'])
    expect(r.tables[0].columns[1].note).toBe('login')
    expect(rels(r)).toEqual(['CUSTOMER.* 1-n ORDER.* opt', 'ORDER.* 1-n LINE_ITEM.*', 'Person.* n-1 CUSTOMER.* opt'])
    expect(r.relations[1].label).toBe('contains')
  })

  it.each([
    ['graph TD', 1, /erDiagram/],
    ['erDiagram\n  A {\n    string\n  }', 3, /Atribut/],
    ['erDiagram\n  A {\n    int id', 3, /belum ditutup/],
    ['erDiagram\n  A <-> B', 2, /tidak dikenali/],
  ])('error: %j', (src, line, msg) => {
    const r = parseMermaidEr(src)
    expect(r.ok).toBe(false)
    if (!r.ok) { expect(r.line).toBe(line); expect(r.error).toMatch(msg) }
  })
})

describe('utilitas', () => {
  it('ukuran tabel & pusat baris', () => {
    expect(tableSize({ name: 'x', columns: [] }).height).toBe(TABLE.HEAD + TABLE.ROW + TABLE.PAD_B)
    expect(tableSize({ name: 'x', columns: [{ id: 'a', name: 'a', type: 'int' }, { id: 'b', name: 'b', type: 'int' }] }, 300)).toEqual({ width: 300, height: 38 + 56 + 6 })
    expect(rowCenter(1)).toBe(38 + 28 + 14)
  })
  it('kardinalitas', () => {
    expect(isManyEnd('n-1', 'source')).toBe(true)
    expect(isManyEnd('n-1', 'target')).toBe(false)
    expect(flipCard('n-1')).toBe('1-n')
  })
})
