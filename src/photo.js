import { db, ok } from './store.js'
import { fingerprint, query } from '../supabase/functions/decor-whatsapp/match.js'

export function canvas(src, w, h, max = 1000) {
  const k = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k))
  const x = c.getContext('2d', { willReadFrequently: true })
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height)
  return c
}
export async function openPhoto(file) {
  const url = URL.createObjectURL(file), im = new Image()
  try { im.src = url; await im.decode(); return canvas(im, im.naturalWidth, im.naturalHeight) }
  catch { throw new Error(`${file.name || 'That photo'} could not be opened. Use a JPG or PNG.`) }
  finally { URL.revokeObjectURL(url) }
}
const pixels = c => [c.getContext('2d').getImageData(0, 0, c.width, c.height).data, c.width, c.height]
export const queryOf = (c, area) => query(...pixels(c), area)
const jpg = (c, q) => new Promise(r => c.toBlob(r, 'image/jpeg', q))

export async function addPhoto(designId, c) {
  const path = `${designId}/${crypto.randomUUID()}.jpg`, box = db.storage.from('dd-photos'), o = { contentType: 'image/jpeg', cacheControl: '31536000' }
  const [big, small] = await Promise.all([jpg(c, .86), jpg(canvas(c, c.width, c.height, 420), .8)])
  ok(await box.upload(path, big, o)); ok(await box.upload(path.replace('.jpg', '-s.jpg'), small, o))
  ok(await db.from('dd_photos').insert({ design_id: designId, path, feat: fingerprint(...pixels(c)) }))
}
export async function removeFiles(paths) { if (paths.length) await db.storage.from('dd-photos').remove(paths.flatMap(p => [p, p.replace('.jpg', '-s.jpg')])) }
