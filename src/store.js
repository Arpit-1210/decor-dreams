import { createClient } from '@supabase/supabase-js'
import { sum } from './util.js'

export const db = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, { auth: { storageKey: 'decor-dreams-auth' } })
export const S = { role: null, email: '', designs: [], photos: [], sections: [], stock: [], orders: [], moves: [], bills: [], firm: {}, byId: new Map(), shots: new Map() }
export const isOwner = () => S.role === 'owner'

const say = e => new Error(/fetch|network/i.test(e.message) ? 'No internet. Check the connection and try again.' : /duplicate key.*code/i.test(e.message) ? 'That code is already in the catalogue.' : e.message)
export const ok = ({ data, error }) => { if (error) throw say(error); return data }

// Supabase returns at most 1000 rows per call
async function all(table, order, up = true) {
  const rows = []
  for (let i = 0; ; i += 1000) {
    let q = db.from(table).select('*')
    for (const o of order) q = q.order(o, { ascending: up })
    const part = ok(await q.range(i, i + 999)); rows.push(...part)
    if (part.length < 1000) return rows
  }
}
function index() {
  S.byId = new Map(S.designs.map(d => [d.id, d])); S.shots = new Map()
  for (const p of S.photos) S.shots.has(p.design_id) ? S.shots.get(p.design_id).push(p) : S.shots.set(p.design_id, [p])
}
export async function loadStock() {
  const [stock, open, closed, moves, bills, firm] = await Promise.all([
    all('dd_stock', ['design_id', 'rack']),
    db.from('dd_orders').select('*').eq('status', 'Reserved').order('no', { ascending: false }).limit(1000),
    db.from('dd_orders').select('*').neq('status', 'Reserved').order('closed_at', { ascending: false }).limit(50),
    db.from('dd_moves').select('*').order('id', { ascending: false }).limit(80),
    db.from('dd_bills').select('*').order('no', { ascending: false }).limit(500),
    db.from('dd_firm').select('data')
  ])
  S.stock = stock; S.orders = [...ok(open), ...ok(closed)]; S.moves = ok(moves); S.bills = ok(bills); S.firm = ok(firm)[0]?.data || {}
}
export async function loadAll() {
  const [designs, photos, sections] = await Promise.all([all('dd_designs', ['code']), all('dd_photos', ['created_at', 'id']), all('dd_sections', ['code']), loadStock()])
  Object.assign(S, { designs, photos, sections }); index()
}
export async function loadMe() {
  const { data: { session } } = await db.auth.getSession()
  if (!session) return false
  const rows = ok(await db.from('dd_users').select('role').eq('user_id', session.user.id))
  S.email = session.user.email; S.role = rows[0]?.role || null
  return true
}
export const rpc = async (name, args) => { const r = ok(await db.rpc(name, args)); await loadStock(); return r }

export const photoUrl = (path, small) => db.storage.from('dd-photos').getPublicUrl(small ? path.replace('.jpg', '-s.jpg') : path).data.publicUrl
export const cover = (id, small = true) => { const p = S.shots.get(id)?.[0]; return p ? photoUrl(p.path, small) : 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"/%3E'.replace(/"/g, "'") }
export const racksOf = s => Array.from({ length: s.racks }, (_, i) => `${s.code}-${String(i + 1).padStart(2, '0')}`)
export const racks = () => S.sections.flatMap(racksOf)
export const held = (id, rack) => sum(S.orders.filter(o => o.status === 'Reserved' && o.design_id === id).flatMap(o => o.picks.filter(p => !rack || p[0] === rack).map(p => p[1])))
export const stockOf = id => S.stock.filter(s => s.design_id === id).map(s => [s.rack, s.boxes])
export const free = id => stockOf(id).map(([r, n]) => [r, n - held(id, r)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
export const avail = id => sum(free(id).map(x => x[1]))
