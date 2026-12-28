import { $, esc, boxes, toast } from './util.js'
import { S, rpc, free, avail, held, cover, racksOf, loadStock, isOwner } from './store.js'
import { openPhoto, queryOf } from './photo.js'
import { rank, grade, WEAK } from '../supabase/functions/decor-whatsapp/match.js'

let cur = null, full = '', area = null, res = [], sel = null, start = null, picking = false

export async function takePhoto(file) {
  if (!file) return
  try {
    cur = await openPhoto(file); full = cur.toDataURL('image/jpeg', .9); area = null; picking = false; match()
    if (location.hash !== '#find') location.hash = 'find'; else if ($('v')) drawFind()
    loadStock().then(() => { if (location.hash === '#find') detail() }).catch(() => {})
  } catch (e) { toast(e.message) }
}
function match() { res = rank(queryOf(cur, area), S.photos).filter(r => S.byId.has(r.id)); sel = res[0]?.id || null }
export function openDesign(id) { cur = null; res = []; area = null; sel = id; if (location.hash === '#find') drawFind(); else location.hash = 'find' }

const upload = '<button class="go" data-a="choose">Upload order photo</button>'
export function drawFind() {
  if (sel && !S.byId.has(sel)) sel = null
  if (!S.designs.length) { $('v').innerHTML = `<div class="top"><h1>Find by photo</h1></div><div class="empty"><h2>The catalogue is empty</h2><p class="mute">${isOwner() ? 'Add your designs with photos first. To try the app before the real catalogue arrives, load sample designs from Settings.' : 'Ask the owner to add designs first.'}</p>${isOwner() ? '<div class="row"><a href="#designs"><button class="go" tabindex="-1">Add designs</button></a><a href="#settings"><button tabindex="-1">Open settings</button></a></div>' : ''}</div>`; return }
  $('v').innerHTML = `<div class="top"><h1>${cur || !sel ? 'Find by photo' : 'Design'}</h1>${cur || sel ? upload : ''}</div>` + (cur
    ? `<div class="cmp" id="cmp"><div id="drop"><img id="q" alt="Order photo" draggable="false"><div id="box" hidden></div><span class="tag" id="hint"></span><button id="area" data-a="area"></button></div><div id="right"></div></div><h2 id="mhead"></h2><div class="matches" id="matches"></div>`
    : sel ? `<div class="cmp" style="grid-template-columns:1fr"><div><img src="${cover(sel, false)}" alt=""></div></div>`
    : `<button class="drop0" data-a="choose"><svg class="ic" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.8"/><path d="m4 18 5.5-5 3.5 3 3.5-4 4 4.5"/></svg>Upload the order photo<span class="mute">Or share it here from WhatsApp, paste it, or drop it</span></button>`) + '<div id="detail"></div>'
  if (cur) { mode(picking); strip() }
  detail()
}
function mode(v) {
  picking = v; $('cmp').classList.toggle('pick', v); $('box').hidden = true
  $('area').textContent = v ? 'Cancel' : area ? 'Mark again' : 'Mark the panel'
  $('hint').textContent = v ? 'Drag a box over only the panel' : area ? 'Marked panel' : 'Order photo'
  let s = full
  if (!v && area) { const c = document.createElement('canvas'); c.width = c.height = 600; c.getContext('2d').drawImage(cur, area[0], area[1], area[2], area[2], 0, 0, 600, 600); s = c.toDataURL('image/jpeg', .9) }
  $('q').src = s
}
function strip() {
  const weak = !res.length || res[0].d >= WEAK, g = res.find(r => r.id === sel)
  $('mhead').textContent = !res.length ? 'No design photos to compare with yet' : weak ? 'No close match. Mark only the panel in the photo, or check these' : 'Not the same? Pick another'
  $('matches').innerHTML = res.slice(0, 5).map(r => { const d = S.byId.get(r.id); return `<button data-a="pick" data-id="${r.id}" aria-pressed="${r.id === sel}"><img src="${cover(r.id)}" alt=""><span>${esc(d.code)}</span><span class="mute">${grade(r.d)}</span></button>` }).join('')
  $('right').innerHTML = sel ? `<img src="${cover(sel, false)}" alt="Catalogue design"><span class="tag ${g && g.d < WEAK ? 'y' : ''}">${esc(S.byId.get(sel).code)}${g ? ', ' + grade(g.d).toLowerCase() : ''}</span>` : ''
}
function detail() {
  const box = $('detail'), d = S.byId.get(sel); if (!box) return
  if (!d) { box.innerHTML = ''; return }
  const f = Object.fromEntries(free(sel)), a = avail(sel), h = held(sel), who = $('who')?.value || '', need = $('need')?.value
  box.innerHTML = `<div><h2 style="font-size:24px">${esc(d.name)}</h2><p class="mute">${[d.code, d.category, d.size, d.pcs + ' pcs per box'].filter(Boolean).map(esc).join(', ')}</p>
   <p class="big ${a ? '' : 'bad'}">${a} <small>${a === 1 ? 'box' : 'boxes'} available</small></p>${h ? `<p class="mute">${boxes(h)} more held for orders</p>` : ''}${a ? '' : '<p>Nothing free in any rack. Offer the customer another close design.</p>'}
   <div class="map">${S.sections.map(s => `<div><p>${esc(s.code)}, ${esc(s.name)}</p><div class="cells">${racksOf(s).map(r => `<div class="cell ${f[r] ? 'on' : ''}">${esc(r)}${f[r] ? `<b>${f[r]}</b>` : ''}</div>`).join('')}</div></div>`).join('')}</div>
   ${isOwner() ? `<button data-a="edit" data-id="${d.id}" style="margin-top:22px">Edit design</button>` : ''}</div>
   <form class="plan" data-f="reserve"><h2>Reserve for an order</h2><label>Customer<input id="who" maxlength="80" value="${esc(who)}" placeholder="Name or phone"></label><label for="need">Boxes</label><div class="step" style="margin-top:-8px"><button type="button" data-a="step" data-by="-1" aria-label="One less">−</button><input id="need" type="number" min="1" inputmode="numeric" value="${esc(need || (a ? Math.min(10, a) : 0))}"><button type="button" data-a="step" data-by="1" aria-label="One more">+</button></div><p id="picks"></p><button class="go" ${a ? '' : 'disabled'}>Reserve boxes</button><button type="button" data-a="finditem" data-id="${d.id}" ${a ? '' : 'disabled'}>Add to bill</button><button type="button" data-a="copy">Copy reply for customer</button></form>`
  picks()
}
export function picks() {
  const n = +$('need').value, a = avail(sel), e = $('picks'); e.className = ''
  if (!a) { e.textContent = 'Out of stock.'; return false }
  if (n > a) { e.className = 'bad'; e.textContent = `Only ${boxes(a)} available.`; return false }
  if (!(n > 0) || n % 1) { e.textContent = 'Enter a whole number of boxes.'; return false }
  let left = n; const out = []
  for (const [r, k] of free(sel)) { if (!left) break; const t = Math.min(k, left); out.push(`${t} from ${r}`); left -= t }
  e.textContent = 'Take ' + out.join(', '); return true
}
export const acts = {
  choose: () => $('file').click(),
  area: () => mode(!picking),
  pick: b => { sel = b.dataset.id; if ($('need')) $('need').value = ''; strip(); detail() },
  open: b => { openDesign(b.dataset.id); scrollTo(0, 0) },
  step: b => { const n = $('need'); n.value = Math.max(1, Math.min(avail(sel), (+n.value || 0) + +b.dataset.by)); picks() },
  copy: async () => { const d = S.byId.get(sel), a = avail(sel), m = `${d.name} (${d.code}${d.size ? ', ' + d.size : ''}): ${a ? boxes(a) + ' available' : 'out of stock at the moment'}.`; try { await navigator.clipboard.writeText(m); toast('Copied: ' + m) } catch { toast(m) } }
}
export const forms = {
  reserve: async () => {
    if (!picks()) return
    const n = +$('need').value, no = await rpc('dd_reserve', { p_design: sel, p_boxes: n, p_customer: $('who').value })
    $('who').value = ''; $('need').value = ''; detail(); toast(`Order ${no} saved. ${boxes(n)} reserved.`)
  }
}

const at = e => { const b = $('drop').getBoundingClientRect(); return [Math.max(0, Math.min(b.width, e.clientX - b.left)), Math.max(0, Math.min(b.height, e.clientY - b.top))] }
addEventListener('pointerdown', e => { if (picking && e.target.closest('#drop') && !e.target.closest('button')) { start = at(e); $('drop').setPointerCapture(e.pointerId) } })
addEventListener('pointermove', e => {
  if (!start) return
  const p = at(e), b = $('box'); b.hidden = false
  Object.assign(b.style, { left: Math.min(p[0], start[0]) + 'px', top: Math.min(p[1], start[1]) + 'px', width: Math.abs(p[0] - start[0]) + 'px', height: Math.abs(p[1] - start[1]) + 'px' })
})
addEventListener('pointercancel', () => { start = null })
addEventListener('pointerup', e => {
  if (!start) return
  const p = at(e), s = start, W = $('drop').clientWidth, H = $('drop').clientHeight, k = Math.min(W / cur.width, H / cur.height); start = null
  const fit = (v, off, m) => Math.max(0, Math.min(m, (v - off) / k)), ox = (W - cur.width * k) / 2, oy = (H - cur.height * k) / 2
  const xs = [fit(p[0], ox, cur.width), fit(s[0], ox, cur.width)].sort((a, b) => a - b), ys = [fit(p[1], oy, cur.height), fit(s[1], oy, cur.height)].sort((a, b) => a - b)
  const side = Math.min(xs[1] - xs[0], ys[1] - ys[0])
  if (side * k < 20) { $('box').hidden = true; return }
  area = [(xs[0] + xs[1] - side) / 2, (ys[0] + ys[1] - side) / 2, side]; match(); mode(false); strip(); detail()
})
