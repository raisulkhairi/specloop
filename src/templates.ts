import type { AppEdge, AppNode } from './types'
import { makeNode } from './lib/nodeFactory'
import { autoLayout, layoutPools } from './lib/layout'
import { buildErd } from './lib/erdCanvas'
import { parseSql } from '../shared/erd'

export type TemplateId = 'blank' | 'flowchart' | 'algorithm' | 'architecture' | 'sequence' | 'swimlane' | 'erd'

const e = (source: string, target: string, label?: string): AppEdge => ({ id: `e_${source}_${target}`, source, target, label, type: 'floating' })

const loginNodes: AppNode[] = [
  makeNode({ kind: 'shape', shape: 'terminal', label: 'Start' }, { x: 155, y: 0 }, 'start'),
  makeNode({ kind: 'shape', shape: 'io', label: 'Input email & password' }, { x: 135, y: 110 }, 'input'),
  makeNode({ kind: 'shape', shape: 'decision', label: 'Valid?' }, { x: 150, y: 230 }, 'valid'),
  makeNode({ kind: 'shape', shape: 'process', label: 'Tampilkan dashboard', color: '#10b981' }, { x: 380, y: 249 }, 'ok'),
  makeNode({ kind: 'shape', shape: 'process', label: 'Tampilkan error', color: '#ef4444' }, { x: 140, y: 410 }, 'err'),
  makeNode({ kind: 'shape', shape: 'terminal', label: 'End' }, { x: 395, y: 418 }, 'end'),
  makeNode(
    {
      kind: 'code', title: 'validateLogin.js', language: 'javascript',
      code: `async function validateLogin(email, password) {
  if (!email.includes('@')) {
    return { ok: false, error: 'Email tidak valid' }
  }
  const user = await db.users.findByEmail(email)
  const match = user && await bcrypt.compare(password, user.hash)
  return match
    ? { ok: true, user }
    : { ok: false, error: 'Email atau password salah' }
}
`,
    },
    { x: 660, y: 60 }, 'code',
  ),
]
const loginEdges = [e('start', 'input'), e('input', 'valid'), e('valid', 'ok', 'Ya'), e('valid', 'err', 'Tidak'), e('ok', 'end'), e('err', 'end')]

const algoNodes: AppNode[] = [
  makeNode({ kind: 'text', text: 'Binary Search', fontSize: 28 }, { x: 0, y: -80 }, 'title'),
  makeNode({ kind: 'shape', shape: 'terminal', label: 'Start' }, { x: 15, y: 0 }),
  makeNode({ kind: 'shape', shape: 'process', label: 'lo = 0, hi = n - 1' }, { x: 0, y: 100 }),
  makeNode({ kind: 'shape', shape: 'decision', label: 'lo ≤ hi ?' }, { x: 10, y: 220 }),
  makeNode({ kind: 'shape', shape: 'process', label: 'mid = (lo + hi) / 2' }, { x: 0, y: 380 }),
  makeNode({ kind: 'shape', shape: 'decision', label: 'a[mid] == x ?' }, { x: 10, y: 500 }),
  makeNode({ kind: 'shape', shape: 'terminal', label: 'return mid', color: '#10b981' }, { x: 260, y: 527 }),
  makeNode({ kind: 'shape', shape: 'terminal', label: 'return -1', color: '#ef4444' }, { x: 260, y: 247 }),
  makeNode(
    {
      kind: 'code', title: 'binary_search.py', language: 'python',
      code: `def binary_search(a, x):
    lo, hi = 0, len(a) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        if a[mid] == x:
            return mid
        if a[mid] < x:
            lo = mid + 1
        else:
            hi = mid - 1
    return -1
`,
    },
    { x: 520, y: 100 },
  ),
]
const algoEdges = (() => {
  const [, s, init, cond, mid, eq, found, notFound] = algoNodes.map((n) => n.id)
  return [e(s, init), e(init, cond), e(cond, mid, 'Ya'), e(cond, notFound, 'Tidak'), e(mid, eq), e(eq, found, 'Ya'), e(eq, cond, 'Tidak: geser lo/hi')]
})()

const archNodes: AppNode[] = [
  makeNode({ kind: 'shape', shape: 'terminal', label: 'Client (Web/Mobile)', color: '#3b82f6' }, { x: 220, y: 0 }, 'client'),
  makeNode({ kind: 'shape', shape: 'process', label: 'API Gateway', color: '#7c3aed' }, { x: 205, y: 110 }, 'gw'),
  makeNode({ kind: 'shape', shape: 'process', label: 'Auth Service' }, { x: 0, y: 240 }, 'auth'),
  makeNode({ kind: 'shape', shape: 'process', label: 'Order Service' }, { x: 205, y: 240 }, 'order'),
  makeNode({ kind: 'shape', shape: 'process', label: 'Payment Service' }, { x: 410, y: 240 }, 'pay'),
  makeNode({ kind: 'shape', shape: 'io', label: 'PostgreSQL', color: '#06b6d4' }, { x: 100, y: 380 }, 'db'),
  makeNode({ kind: 'shape', shape: 'io', label: 'Redis Cache', color: '#ef4444' }, { x: 330, y: 380 }, 'cache'),
  makeNode({ kind: 'sticky', text: 'Semua service ter-deploy di Kubernetes, komunikasi via gRPC.' }, { x: 640, y: 80 }),
]
const archEdges = [e('client', 'gw', 'HTTPS'), e('gw', 'auth'), e('gw', 'order'), e('gw', 'pay'), e('auth', 'db'), e('order', 'db'), e('order', 'cache'), e('pay', 'cache')]

const seqNodes: AppNode[] = [
  makeNode({ kind: 'sequence', source: `title: Login Sequence
autonumber
actor User
participant Web as Web App
participant Auth as Auth API
database DB
User->>Web: Isi email & password
Web->>Auth: POST /login
Auth->>DB: SELECT user WHERE email
DB-->>Auth: user + hash
Auth->>Auth: bcrypt.compare()
alt password cocok
  Auth-->>Web: 200 + JWT
  Web-->>User: Tampilkan dashboard
else salah
  Auth-->>Web: 401 Unauthorized
  Web-->>User: Tampilkan error
end` }, { x: 0, y: 0 }, 'seq'),
]

// Swimlane: proses pemesanan lintas Pelanggan / Sistem / Gudang (posisi dihitung oleh layout pool)
const laneEdges = [
  e('s_start', 's_pick'), e('s_pick', 's_checkout'), e('s_checkout', 's_pay'), e('s_pay', 's_order', 'Ya'), e('s_pay', 's_fail', 'Tidak'),
  e('s_fail', 's_checkout'), e('s_order', 's_prep'), e('s_order', 's_notif'), e('s_prep', 's_ship'), e('s_ship', 's_end'),
]
const laneShapes: AppNode[] = [
  makeNode({ kind: 'shape', shape: 'terminal', label: 'Mulai belanja' }, { x: 0, y: 0 }, 's_start'),
  makeNode({ kind: 'shape', shape: 'process', label: 'Pilih produk' }, { x: 0, y: 0 }, 's_pick'),
  makeNode({ kind: 'shape', shape: 'io', label: 'Checkout & bayar' }, { x: 0, y: 0 }, 's_checkout'),
  makeNode({ kind: 'shape', shape: 'decision', label: 'Pembayaran valid?' }, { x: 0, y: 0 }, 's_pay'),
  makeNode({ kind: 'shape', shape: 'process', label: 'Tampilkan gagal bayar', color: '#ef4444' }, { x: 0, y: 0 }, 's_fail'),
  makeNode({ kind: 'shape', shape: 'database', label: 'Buat pesanan' }, { x: 0, y: 0 }, 's_order'),
  makeNode({ kind: 'shape', shape: 'display', label: 'Kirim notifikasi' }, { x: 0, y: 0 }, 's_notif'),
  makeNode({ kind: 'shape', shape: 'manual_op', label: 'Siapkan barang' }, { x: 0, y: 0 }, 's_prep'),
  makeNode({ kind: 'shape', shape: 'process', label: 'Kirim barang', color: '#10b981' }, { x: 0, y: 0 }, 's_ship'),
  makeNode({ kind: 'shape', shape: 'terminal', label: 'Barang diterima', color: '#10b981' }, { x: 0, y: 0 }, 's_end'),
]
const lanePool = makeNode({ kind: 'swimlane', title: 'Proses Pemesanan', lanes: ['Pelanggan', 'Sistem', 'Gudang'] }, { x: 0, y: 0 }, 'pool')
if (lanePool.type === 'swimlane') {
  const [cust, sys, wh] = lanePool.data.lanes
  cust.members = ['s_start', 's_pick', 's_checkout', 's_end']
  sys.members = ['s_pay', 's_fail', 's_order', 's_notif']
  wh.members = ['s_prep', 's_ship']
}
const laneNodes = layoutPools([lanePool, ...laneShapes], laneEdges)

// ERD: skema toko online dari SQL (posisi dihitung auto layout kiri → kanan)
const shopSql = parseSql(`CREATE TABLE users (
  id bigserial PRIMARY KEY,
  email varchar(255) NOT NULL UNIQUE,
  name varchar(120) NOT NULL,
  created_at timestamptz NOT NULL
);
CREATE TABLE addresses (id bigserial PRIMARY KEY, user_id bigint NOT NULL REFERENCES users(id), city varchar(80) NOT NULL, detail text);
CREATE TABLE products (id bigserial PRIMARY KEY, sku varchar(40) NOT NULL UNIQUE, name varchar(200) NOT NULL, price numeric(12,2) NOT NULL, stock int NOT NULL);
CREATE TABLE orders (
  id bigserial PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users(id),
  address_id bigint REFERENCES addresses(id),
  status varchar(20) NOT NULL,
  total numeric(12,2) NOT NULL
);
CREATE TABLE order_items (
  order_id bigint NOT NULL REFERENCES orders(id),
  product_id bigint NOT NULL REFERENCES products(id),
  qty int NOT NULL,
  price numeric(12,2) NOT NULL,
  PRIMARY KEY (order_id, product_id)
);
CREATE TABLE payments (id bigserial PRIMARY KEY, order_id bigint NOT NULL UNIQUE REFERENCES orders(id), method varchar(30) NOT NULL, paid_at timestamptz);`)
const shop = shopSql.ok ? buildErd(shopSql.tables, shopSql.relations, new Set()) : { nodes: [], edges: [] }
const erdNodes = autoLayout(shop.nodes, shop.edges, 'LR')

export const TEMPLATES: Record<TemplateId, { docName: string; title: string; tag: string; desc: string; nodes: AppNode[]; edges: AppEdge[] }> = {
  blank: { docName: 'Desain tanpa judul', title: 'Blank canvas', tag: 'FREEFORM', desc: 'Kanvas grid kosong, mulai dari nol.', nodes: [], edges: [] },
  flowchart: { docName: 'Login Flow', title: 'Flowchart', tag: 'STANDARD', desc: 'Alur login dengan decision & code block.', nodes: loginNodes, edges: loginEdges },
  algorithm: { docName: 'Binary Search', title: 'Algorithm + Code', tag: 'CODE-SYNC', desc: 'Flowchart algoritma berdampingan dengan kodenya.', nodes: algoNodes, edges: algoEdges },
  sequence: { docName: 'Login Sequence', title: 'Sequence diagram', tag: 'UML', desc: 'Interaksi User → Web → API → DB dengan alt.', nodes: seqNodes, edges: [] },
  erd: { docName: 'Skema Toko Online', title: 'Database (ERD)', tag: 'SQL', desc: 'Tabel, kolom & relasi crow\'s foot.', nodes: erdNodes, edges: shop.edges },
  swimlane: { docName: 'Proses Pemesanan', title: 'Swimlane', tag: 'LAJUR', desc: 'Alur lintas Pelanggan, Sistem & Gudang.', nodes: laneNodes, edges: laneEdges },
  architecture: { docName: 'System Architecture', title: 'System architecture', tag: 'DEVOPS', desc: 'Microservices, gateway, database & cache.', nodes: archNodes, edges: archEdges },
}
