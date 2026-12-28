import { $, esc, sum, boxes, when, opts, toast, ask } from './util.js'
import { tabs } from './bills.js'
import { S, rpc, cover, racks, racksOf, stockOf, held } from './store.js'

let mode = 'In', pick = null
export function drawGodown() {
  $('v').innerHTML = `<div class="top"><h1>Godown</h1></div>${S.sections.map(s => `<h2>${esc(s.code)}, ${esc(s.name)}</h2><div class="racks">${racksOf(s).map(r => {
    const l = S.stock.filter(x => x.rack === r).map(x => [S.byId.get(x.design_id), x.boxes]).filter(x => x[0]).sort((a, b) => b[1] - a[1])
    return `<div><div class="rh"><b>${esc(r)}</b><span class="mute">${l.length ? boxes(sum(l.map(x => x[1]))) : 'Empty'}</span></div><div class="shelf">${l.map(([d, n]) => `<button data-a="open" data-id="${d.id}" aria-label="${esc(d.name)}, ${boxes(n)}" style="flex-grow:${n};background-image:url('${cover(d.id)}')"></button>`).join('')}</div>${l.map(([d, n]) => `<button class="it" data-a="open" data-id="${d.id}"><span>${esc(d.name)} <span class="mute">${esc(d.code)}</span></span><b>${n}</b></button>`).join('')}</div>`
  }).join('')}</div>`).join('')}<p class="mute">Counts include boxes held for orders.</p>`
}
export function drawOrders() {
  const one = o => `<div class="ord ${o.status === 'Reserved' ? '' : 'done'}"><img class="ph" src="${cover(o.design_id)}" alt=""><div><h3>${boxes(o.boxes)}, ${esc(o.name)}</h3><p>${esc(o.customer)}</p><p class="mute">Order ${o.no}, ${esc(o.code)}, ${when(o.created_at)}</p><div class="row" style="margin-top:6px;gap:5px">${o.status === 'Reserved' ? o.picks.map(p => `<span class="pill">${esc(p[0])}: ${p[1]}</span>`).join('') : `<span class="mute">${o.status} ${when(o.closed_at)}</span>`}</div></div>${o.status === 'Reserved' ? `<div class="row"><button class="go" data-a="orderbill" data-id="${o.id}">Make bill</button><button data-a="finish" data-id="${o.id}" data-s="Dispatched">Dispatch only</button><button data-a="finish" data-id="${o.id}" data-s="Cancelled">Cancel</button></div>` : ''}</div>`
  const a = S.orders.filter(o => o.status === 'Reserved'), b = S.orders.filter(o => o.status !== 'Reserved')
  $('v').innerHTML = `<div class="top"><h1>Bills</h1></div>${tabs('orders')}<h2>To dispatch</h2>${a.map(one).join('') || '<p class="mute" style="padding:14px 0">Nothing waiting. Reserve boxes from Find.</p>'}${b.length ? `<h2 style="margin-top:32px">Closed</h2>${b.map(one).join('')}` : ''}`
}
export function drawEntry() {
  const R = racks()
  $('v').innerHTML = `<div class="top"><h1>Stock entry</h1></div><div class="ent">${S.designs.length ? `<form data-f="entry"><div><div class="seg">${['In', 'Out', 'Move'].map(m => `<button type="button" data-a="mode" data-m="${m}" aria-pressed="${m === mode}">${{ In: 'Stock in', Out: 'Remove', Move: 'Move rack' }[m]}</button>`).join('')}</div>${mode === 'Out' ? '<p class="mute" style="margin-top:6px">For damage or count corrections. Orders deduct on dispatch.</p>' : ''}</div>
   <label>Design<select id="ed">${opts(S.designs.map(d => [d.id, d.code + ', ' + d.name]), pick)}</select></label><div class="now" id="now"></div><div class="form"><label>${mode === 'In' ? 'Rack' : 'From rack'}<select id="er">${opts(R)}</select></label>${mode === 'Move' ? `<label>To rack<select id="et">${opts(R, R[1])}</select></label>` : ''}<label>Boxes<input id="en" type="number" min="1" inputmode="numeric" required></label></div><label>Note (optional)<input id="eo" maxlength="80"></label><p id="ferr" class="bad"></p><button class="go">Save entry</button></form>` : '<p>Add designs first.</p>'}<div><h2>History</h2>${S.moves.map(l => `<div class="log">${esc(l.text)}<br><span class="mute">${when(l.at)}${l.by_email ? ', ' + esc(l.by_email) : ''}</span></div>`).join('') || '<p class="mute">No entries yet.</p>'}</div></div>`
  if ($('ed')) now()
}
export function now() {
  pick = $('ed').value; const l = stockOf(pick)
  $('now').innerHTML = `<img class="ph" src="${cover(pick)}" alt=""><p>${l.map(([r, n]) => { const h = held(pick, r); return `${esc(r)}: <b>${n}</b>${h ? ` <span class="mute">(${h} held)</span>` : ''}` }).join('<br>') || 'Not in any rack'}</p>`
  if (mode !== 'In' && l.length) $('er').value = l[0][0]
}
export const acts = {
  mode: b => { mode = b.dataset.m; drawEntry() },
  finish: b => { const o = S.orders.find(o => o.id === b.dataset.id), go = b.dataset.s === 'Dispatched'; ask(go ? `Dispatch order ${o.no}?` : `Cancel order ${o.no}?`, go ? `${boxes(o.boxes)} of ${o.code} will be deducted from ${o.picks.map(p => p[0]).join(', ')}.` : `${boxes(o.boxes)} of ${o.code} will be free to sell again.`, go ? 'Dispatch' : 'Cancel order', async () => { await rpc('dd_close', { p_order: o.id, p_status: b.dataset.s }); drawOrders(); toast(`Order ${o.no} ${b.dataset.s.toLowerCase()}`) }) }
}
export const forms = {
  entry: async () => {
    const n = +$('en').value, d = S.byId.get($('ed').value)
    await rpc('dd_entry', { p_kind: mode, p_design: d.id, p_rack: $('er').value, p_to: $('et')?.value || null, p_boxes: n, p_note: $('eo').value })
    drawEntry(); toast('Saved')
  }
}
