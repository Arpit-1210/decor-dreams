import { query, rank, grade, WEAK } from './match.js'

const boxes = n => n + (n === 1 ? ' box' : ' boxes')
const HELP = 'Send an order photo and I will reply with the closest designs, boxes available and racks.\n\nYou can also type a code, like LV-204.'

export function freeRacks(design, data) {
  const held = {}
  for (const o of data.orders) if (o.design_id === design.id) for (const [r, n] of o.picks) held[r] = (held[r] || 0) + n
  return data.stock.filter(s => s.design_id === design.id).map(s => [s.rack, s.boxes - (held[s.rack] || 0)]).filter(s => s[1] > 0).sort((a, b) => b[1] - a[1])
}
function card(design, data, note) {
  const racks = freeRacks(design, data), total = racks.reduce((t, r) => t + r[1], 0)
  return `*${design.code}, ${design.name}*${note ? ` (${note})` : ''}\n${total ? `${boxes(total)} available` : 'Out of stock'}${racks.map(([r, n]) => `\n${r}: ${n}`).join('')}`
}
export const allMessages = body => (body.entry || []).flatMap(e => e.changes || []).filter(c => c.field === 'messages').flatMap(c => c.value?.messages || [])

// deps: allowed(phone), first(id), load(), media(id) -> {data,width,height}, text(to, body), image(to, link, caption), photoUrl(path)
export async function handle(message, deps) {
  const to = message.from
  if (!await deps.allowed(to)) return 'ignored'
  if (!await deps.first(message.id)) return 'repeat'
  try {
    if (message.type === 'image') {
      const [im, data] = await Promise.all([deps.media(message.image.id), deps.load()])
      const byId = new Map(data.designs.map(d => [d.id, d]))
      const found = rank(query(im.data, im.width, im.height), data.photos).filter(r => byId.has(r.id))
      if (!found.length) { await deps.text(to, 'The catalogue has no design photos yet.'); return 'empty' }
      const top = found[0], others = found.slice(1, 4)
      if (top.d >= WEAK) {
        await deps.text(to, `No close match. Crop the photo to only the panel and send it again.\n\nNearest I found:\n\n${found.slice(0, 3).map(r => card(byId.get(r.id), data)).join('\n\n')}`)
        return 'weak'
      }
      const photo = data.photos.find(p => p.design_id === top.id)
      await deps.image(to, deps.photoUrl(photo.path), card(byId.get(top.id), data, grade(top.d).toLowerCase()))
      if (others.length) await deps.text(to, `Not the same? Next closest:\n\n${others.map(r => card(byId.get(r.id), data)).join('\n\n')}`)
      return 'matched'
    }
    if (message.type === 'text') {
      const data = await deps.load(), flat = s => s.toUpperCase().replace(/[^A-Z0-9]/g, ''), want = flat(message.text.body)
      const d = want && data.designs.find(x => flat(x.code) === want)
      await deps.text(to, d ? card(d, data) : HELP)
      return d ? 'code' : 'help'
    }
    await deps.text(to, HELP)
    return 'help'
  } catch (e) {
    await deps.text(to, 'Something went wrong reading that. Please send it again.')
    throw e
  }
}
