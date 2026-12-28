import { createClient } from 'npm:@supabase/supabase-js@2.45.4'
import jpeg from 'npm:jpeg-js@0.4.4'
import { allMessages, handle } from './bot.js'

const env = (k: string) => Deno.env.get(k) || ''
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))
const GRAPH = `https://graph.facebook.com/${env('WA_GRAPH_VERSION') || 'v24.0'}`
const auth = () => ({ Authorization: `Bearer ${env('WA_TOKEN')}` })

async function every(table: string, columns: string, order: string[], where?: [string, string]) {
  const rows: any[] = []
  for (let i = 0; ; i += 1000) {
    let q = db.from(table).select(columns)
    if (where) q = q.eq(where[0], where[1])
    for (const o of order) q = q.order(o)
    const { data, error } = await q.range(i, i + 999)
    if (error) throw error
    rows.push(...data)
    if (data.length < 1000) return rows
  }
}
async function send(to: string, body: Record<string, unknown>) {
  const r = await fetch(`${GRAPH}/${env('WA_PHONE_ID')}/messages`, {
    method: 'POST', headers: { ...auth(), 'content-type': 'application/json' }, body: JSON.stringify({ messaging_product: 'whatsapp', to, ...body })
  })
  if (!r.ok) throw new Error(`WhatsApp send failed: ${r.status} ${await r.text()}`)
}
const deps = {
  allowed: async (phone: string) => !!(await db.from('dd_bot_numbers').select('phone').eq('phone', phone).maybeSingle()).data,
  first: async (id: string) => !(await db.from('dd_bot_seen').insert({ id })).error,
  load: async () => {
    const [designs, photos, stock, orders] = await Promise.all([
      every('dd_designs', 'id,code,name', ['id']), every('dd_photos', 'id,design_id,path,feat', ['created_at', 'id']),
      every('dd_stock', 'design_id,rack,boxes', ['design_id', 'rack']), every('dd_orders', 'id,design_id,picks', ['id'], ['status', 'Reserved'])
    ])
    return { designs, photos, stock, orders }
  },
  media: async (id: string) => {
    const info = await fetch(`${GRAPH}/${encodeURIComponent(id)}`, { headers: auth() })
    if (!info.ok) throw new Error(`Media lookup failed: ${info.status}`)
    const file = await fetch((await info.json()).url, { headers: auth() })
    if (!file.ok) throw new Error(`Media download failed: ${file.status}`)
    return jpeg.decode(new Uint8Array(await file.arrayBuffer()), { useTArray: true, maxMemoryUsageInMB: 160 })
  },
  text: (to: string, body: string) => send(to, { type: 'text', text: { body } }),
  image: (to: string, link: string, caption: string) => send(to, { type: 'image', image: { link, caption } }),
  photoUrl: (path: string) => db.storage.from('dd-photos').getPublicUrl(path).data.publicUrl
}

// Meta signs every call with the app secret
async function signed(raw: Uint8Array, header: string) {
  const hex = header.replace('sha256=', '')
  if (!env('WA_APP_SECRET') || !/^[0-9a-f]{64}$/.test(hex)) return false
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env('WA_APP_SECRET')), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  return crypto.subtle.verify('HMAC', key, Uint8Array.from(hex.match(/../g)!, h => parseInt(h, 16)), raw)
}

Deno.serve(async req => {
  const url = new URL(req.url)
  if (req.method === 'GET') {
    const ok = env('WA_VERIFY_TOKEN') && url.searchParams.get('hub.verify_token') === env('WA_VERIFY_TOKEN')
    return ok ? new Response(url.searchParams.get('hub.challenge') || '', { headers: { 'content-type': 'text/plain' } }) : new Response('Not allowed', { status: 403 })
  }
  if (req.method !== 'POST') return new Response('Not allowed', { status: 405 })
  const raw = new Uint8Array(await req.arrayBuffer())
  if (!await signed(raw, req.headers.get('x-hub-signature-256') || '')) return new Response('Not allowed', { status: 401 })
  const messages = allMessages(JSON.parse(new TextDecoder().decode(raw)))
  // answer Meta at once, then do the work, or Meta sends the same message again
  // @ts-ignore EdgeRuntime exists on Supabase
  EdgeRuntime.waitUntil((async () => { for (const m of messages) await handle(m, deps).catch(e => console.error(e)) })())
  return new Response('ok')
})
