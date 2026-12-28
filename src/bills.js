import { $, esc, sum, boxes, when, toast, ask, dialog, closeDialog } from './util.js'
import { S, db, ok, rpc, cover, stockOf, held, avail, isOwner } from './store.js'
import { openPhoto, queryOf } from './photo.js'
import { rank, grade, WEAK } from '../supabase/functions/decor-whatsapp/match.js'
import { billPdf } from './billpdf.js'
import { money, inWords, nice, today } from './money.js'

const KEY = 'decor-dreams-bill', r2 = n => Math.round((n + 1e-9) * 100) / 100, num = v => Number(v) || 0
let draft = null, openId = null, q = '', shot = null, found = [], pickId = null
try { draft = JSON.parse(localStorage.getItem(KEY)) } catch {}
const keep = () => { try { draft ? localStorage.setItem(KEY, JSON.stringify(draft)) : localStorage.removeItem(KEY) } catch {} }
export const forget = () => { draft = null; keep() }
const blank = () => ({ id: crypto.randomUUID(), customer: '', phone: '', address: '', gstin: '', date: today(), items: [], discount: '', gst: S.firm.gst ?? '', igst: false, paid: '', edit: false, order: null, back: [] })
const go = h => { if (location.hash === '#' + h) dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = h }

export const tabs = on => `<div class="seg" style="margin-bottom:18px">${[['bills', 'Bills'], ['orders', 'Reserved orders']].map(([k, t]) => `<button data-a="tab" data-h="${k}" aria-pressed="${k === on}">${t}</button>`).join('')}</div>`
export function drawBills() {
  const live = S.bills.filter(b => b.status === 'Active' && b.bill_date === today())
  $('v').innerHTML = `<div class="top"><h1>Bills</h1><button class="go" data-a="newbill">${draft?.items.length || draft?.customer ? 'Continue bill' : 'New bill'}</button></div>${tabs('bills')}` + (S.bills.length
    ? `<p style="margin-bottom:14px">Today: <b>₹${money(sum(live.map(b => +b.total)))}</b> on ${live.length} ${live.length === 1 ? 'bill' : 'bills'}</p><input id="bq" type="search" placeholder="Search customer, phone or bill number" aria-label="Search bills" value="${esc(q)}"><div id="bl"></div>`
    : '<div class="empty"><h2>No bills yet</h2><p class="mute">Create a bill, add designs by photo, code or name, and the boxes are deducted from the racks you choose.</p></div>')
  list()
}
function list() {
  if (!$('bl')) return
  q = $('bq').value; const s = q.trim().toLowerCase()
  $('bl').innerHTML = S.bills.filter(b => !s || String(b.no) === s || (b.customer + ' ' + b.phone).toLowerCase().includes(s)).map(b => { const due = b.total - b.paid; return `<button class="bill" data-a="openbill" data-id="${b.id}"><span><b>${esc(b.customer)}</b><br><span class="mute">Bill ${b.no}, ${nice(b.bill_date)}, ${boxes(sum(b.items.map(i => i.boxes)))}</span></span><span style="text-align:end"><b class="${b.status === 'Active' ? '' : 'cut'}">₹${money(b.total)}</b><br>${b.status === 'Cancelled' ? '<span class="mute">Cancelled</span>' : due > 0 ? `<span class="pill">Due ₹${money(due)}</span>` : '<span class="mute">Paid</span>'}</span></button>` }).join('') || '<p style="margin-top:14px">No bill matches this search.</p>'
}

// ---------- new or edited bill ----------
// boxes of a design that this bill may still take from a rack
function room(id, rack) {
  const mine = l => sum(l.filter(i => i.design_id === id && i.rack === rack).map(i => i.boxes)), o = draft.order && S.orders.find(o => o.id === draft.order.id && o.status === 'Reserved')
  return (stockOf(id).find(s => s[0] === rack)?.[1] || 0) - held(id, rack) + (o?.design_id === id ? sum(o.picks.filter(p => p[0] === rack).map(p => p[1])) : 0) + mine(draft.back) - mine(draft.items)
}
const rooms = id => [...new Set([...stockOf(id).map(s => s[0]), ...draft.back.filter(i => i.design_id === id).map(i => i.rack)])].map(r => [r, room(id, r)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1])
function calc(d) {
  const sub = r2(sum(d.items.map(i => i.boxes * num(i.rate)))), disc = r2(num(d.discount)), base = r2(sub - disc), g = num(d.gst)
  const tax = d.igst ? r2(base * g / 100) : r2(2 * r2(base * g / 200)), total = Math.round(base + tax + 1e-9)
  return { sub, disc, base, tax, total, round: r2(total - base - tax), due: r2(total - num(d.paid)) }
}
export function drawEditor() {
  if (!draft) draft = blank()
  const d = draft, f = (k, label, x = '') => `<label>${label}<input id="b-${k}" data-d="${k}" value="${esc(d[k])}" ${x}></label>`
  $('v').innerHTML = `<div class="top"><h1>${d.edit ? 'Edit bill ' + d.no : 'New bill'}</h1><button data-a="dropbill">${d.edit ? 'Discard changes' : 'Clear bill'}</button></div>
   ${d.order ? `<p style="margin-bottom:14px"><span class="pill">From order ${d.order.no}</span></p>` : ''}
   <form data-f="bill" class="billform"><div><h2>Items</h2><div id="lines"></div><button type="button" class="add" data-a="additem">Add item</button>
    <h2 style="margin-top:30px">Customer</h2><div class="form" style="margin-top:12px">${f('customer', 'Name', 'required maxlength="80" autocomplete="off"')}${f('phone', 'Phone', 'type="tel" maxlength="20" autocomplete="off"')}${f('address', 'Address', 'maxlength="200" autocomplete="off"')}${f('gstin', 'GSTIN (if any)', 'maxlength="15" autocomplete="off"')}${f('date', 'Bill date', 'type="date" required')}</div></div>
    <div class="plan"><h2>Total</h2><div class="form">${f('discount', 'Discount ₹', 'type="number" min="0" step="0.01" inputmode="decimal" placeholder="0"')}${f('gst', 'GST %', 'type="number" min="0" max="100" step="0.01" inputmode="decimal" placeholder="0"')}</div><label class="check"><input id="b-igst" data-d="igst" type="checkbox" ${d.igst ? 'checked' : ''}> Customer is in another state (IGST)</label>${f('paid', 'Paid now ₹', 'type="number" min="0" step="0.01" inputmode="decimal" placeholder="0"')}<div id="tot"></div><p id="ferr" class="bad"></p><button class="go">${d.edit ? 'Save changes' : 'Save bill'}</button><p class="mute">Saving deducts the boxes from the racks shown.</p></div></form>`
  lines()
}
function lines() {
  $('lines').innerHTML = draft.items.map((i, n) => { const d = S.byId.get(i.design_id); return `<div class="ln"><img class="ph" src="${cover(i.design_id)}" alt=""><div><b>${esc(d?.name || i.name || 'Deleted design')}</b><br><span class="mute">${esc(d?.code || i.code)}</span> <span class="pill">${esc(i.rack)}: ${boxes(i.boxes)}</span></div><button type="button" class="link" data-a="delline" data-n="${n}">Remove</button><label>Rate per box ₹<input id="rate-${n}" data-n="${n}" type="number" min="0" step="0.01" inputmode="decimal" required value="${esc(i.rate)}"></label><strong id="amt-${n}"></strong></div>` }).join('') || '<p class="mute" style="padding:14px 0">No items yet.</p>'
  totals()
}
function totals() {
  const c = calc(draft), g = num(draft.gst); keep()
  draft.items.forEach((i, n) => { $('amt-' + n).textContent = '₹' + money(i.boxes * num(i.rate)) })
  $('tot').innerHTML = [['Items', c.sub], c.disc && ['Discount', -c.disc], c.tax && [draft.igst ? `IGST ${g}%` : `CGST ${g / 2}% + SGST ${g / 2}%`, c.tax], c.round && ['Round off', c.round]].filter(Boolean).map(([k, v]) => `<div class="tr"><span>${k}</span><span>${v < 0 ? '−' : ''}₹${money(Math.abs(v))}</span></div>`).join('') + `<div class="tr sumup"><span>Total</span><span>₹${money(c.total)}</span></div>${num(draft.paid) ? `<div class="tr"><span>Balance</span><span class="${c.due < 0 ? 'bad' : ''}">₹${money(c.due)}</span></div>` : ''}`
}

// ---------- add item: photo, code or name ----------
function chooser() {
  shot = null; found = []; pickId = null
  dialog(`<div style="display:grid;gap:14px"><div class="top" style="margin:0"><h1>Add item</h1><button data-a="close">Close</button></div><button class="go" data-a="itemphoto">Search by photo</button><input type="file" id="ifile" accept="image/*" hidden><input id="iq" type="search" placeholder="Or type code or name" aria-label="Search by code or name" autocomplete="off"><div id="ires" class="ires"></div></div>`, 'Add item')
  $('ifile').onchange = async e => { try { shot = await openPhoto(e.target.files[0]); found = rank(queryOf(shot), S.photos).filter(r => S.byId.has(r.id)).slice(0, 6); $('iq').value = ''; results() } catch (x) { toast(x.message) } }
  results()
}
function results() {
  const s = $('iq').value.trim().toLowerCase(), flat = t => t.toLowerCase().replace(/[^a-z0-9]/g, ''), byPhoto = shot && !s
  const l = byPhoto ? found : S.designs.filter(d => !s || (d.code + ' ' + d.name + ' ' + d.category).toLowerCase().includes(s) || (flat(s) && flat(d.code).includes(flat(s)))).slice(0, 40).map(d => ({ id: d.id }))
  const note = byPhoto ? `<div class="row"><img src="${shot.toDataURL('image/jpeg', .7)}" alt="Order photo" class="mini"><p>${found[0]?.d < WEAK ? 'Tap the design that matches this photo.' : 'No close match. Crop the photo to only the panel, or type the code.'}</p></div>` : ''
  $('ires').innerHTML = note + (l.map(r => { const d = S.byId.get(r.id), a = sum(rooms(r.id).map(x => x[1])); return `<button class="hit" data-a="choosehit" data-id="${r.id}"><img class="ph" src="${cover(r.id)}" alt=""><span><b>${esc(d.name)}</b><br><span class="mute">${esc(d.code)}${r.d === undefined ? '' : ', ' + grade(r.d).toLowerCase()}</span></span><span class="${a ? '' : 'bad'}" style="font-weight:600">${a ? boxes(a) : 'Out of stock'}</span></button>` }).join('') || '<p>No design matches this.</p>')
}
function rackForm(id) {
  pickId = id; const d = S.byId.get(id), l = rooms(id), last = [...draft.items].reverse().find(i => i.design_id === id)
  dialog(`<form data-f="additem" style="display:grid;gap:14px"><div class="cmp">${shot ? `<div style="height:170px"><img src="${shot.toDataURL('image/jpeg', .8)}" alt=""><span class="tag">Order photo</span></div>` : ''}<div style="height:170px;${shot ? '' : 'grid-column:1/-1'}"><img src="${cover(id, false)}" alt=""><span class="tag y">${esc(d.code)}</span></div></div><div><h1>${esc(d.name)}</h1><p class="mute">${esc([d.size, d.pcs + ' pcs per box'].filter(Boolean).join(', '))}</p></div>
   ${l.length ? `<h2>Boxes from each rack</h2>${l.map(([r, n], k) => `<div class="tr"><label for="r-${k}" style="display:block"><b style="font-size:18px">${esc(r)}</b> <span class="mute">${n} available</span></label><input id="r-${k}" data-rack="${esc(r)}" type="number" min="0" max="${n}" inputmode="numeric" placeholder="0" style="width:110px;text-align:center"></div>`).join('')}<label>Rate per box ₹<input id="irate" type="number" min="0" step="0.01" inputmode="decimal" required value="${esc(last?.rate ?? d.rate ?? '')}"></label>` : '<p class="bad">No free boxes in any rack.</p>'}
   <p id="ferr" class="bad"></p><div class="row">${l.length ? '<button class="go">Add to bill</button>' : ''}<button type="button" data-a="additem">Back to search</button></div></form>`, 'Add ' + d.code)
  $('r-0')?.focus()
}

// ---------- saved bill ----------
const grouped = b => { const m = new Map(); for (const i of b.items) { const k = i.design_id + '|' + i.rate, x = m.get(k); x ? x.boxes += i.boxes : m.set(k, { ...i }) } return [...m.values()] }
export function parts(b) {
  const g = +b.gst, f = S.firm, half = b.tax / 2
  return { f, title: f.gstin && g ? 'Tax invoice' : 'Bill', items: grouped(b), hsn: b.items.some(i => i.hsn), due: b.total - b.paid, words: inWords(+b.total),
    sums: [['Items total', +b.subtotal], +b.discount && ['Discount', -b.discount], ...(g ? b.igst ? [[`IGST ${g}%`, +b.tax]] : [[`CGST ${g / 2}%`, half], [`SGST ${g / 2}%`, half]] : []), +b.round_off && ['Round off', +b.round_off]].filter(Boolean) }
}
export function drawBill() {
  const b = S.bills.find(b => b.id === openId); if (!b) return go('bills')
  const p = parts(b), on = b.status === 'Active', signed = n => (n < 0 ? '−' : '') + '₹' + money(Math.abs(n))
  $('v').innerHTML = `<div class="top"><h1>Bill ${b.no}</h1><div class="row"><button class="go" data-a="sharepdf">Share PDF</button><button data-a="savepdf">Download</button></div></div>
   ${on ? '' : '<p class="bad" style="margin-bottom:12px"><b>Cancelled.</b> The boxes were put back in their racks.</p>'}
   <article class="paper"><div class="phead"><div><h2>${esc(p.f.name || 'Decor Dreams')}</h2><p>${esc(p.f.address)}</p><p>${esc(p.f.phone)}</p>${p.f.gstin ? `<p>GSTIN: ${esc(p.f.gstin)}</p>` : ''}</div><div style="text-align:end"><h2>${p.title}</h2><p>No. ${b.no}</p><p>${nice(b.bill_date)}</p></div></div>
   <div><p>Bill to</p><b>${esc(b.customer)}</b><p>${esc(b.address)}</p><p>${esc(b.phone)}</p>${b.gstin ? `<p>GSTIN: ${esc(b.gstin)}</p>` : ''}</div>
   <table><thead><tr><th>Item</th><th>Boxes</th><th>Rate</th><th>Amount</th></tr></thead><tbody>${p.items.map(i => `<tr><td>${esc(i.name)}<br><small>${esc([i.code, i.size, i.pcs + ' pcs per box', i.hsn && 'HSN ' + i.hsn].filter(Boolean).join(', '))}</small></td><td>${i.boxes}</td><td>${money(i.rate)}</td><td>${money(i.boxes * i.rate)}</td></tr>`).join('')}</tbody></table>
   <div class="ptot">${p.sums.map(([k, v]) => `<div class="tr"><span>${k}</span><span>${signed(v)}</span></div>`).join('')}<div class="tr sumup"><span>Total</span><span>₹${money(b.total)}</span></div>${+b.paid ? `<div class="tr"><span>Paid</span><span>₹${money(b.paid)}</span></div><div class="tr"><span>Balance</span><span>₹${money(p.due)}</span></div>` : ''}</div>
   <p>${p.words}</p>${p.f.bank ? `<div><b>Payment details</b><p>${esc(p.f.bank)}</p></div>` : ''}${p.f.terms ? `<div><b>Terms</b><p>${esc(p.f.terms)}</p></div>` : ''}</article>
   <div class="after"><div><h2>Taken from</h2><div class="row" style="margin-top:8px">${b.items.map(i => `<span class="pill">${esc(i.code)}, ${esc(i.rack)}: ${i.boxes}</span>`).join('')}</div><p class="mute" style="margin-top:8px">Not printed on the bill. Made by ${esc(b.by_email)}, ${when(b.created_at)}</p></div>
   ${on && p.due > 0 ? `<form data-f="pay"><label>Payment received ₹<input id="pay" type="number" min="0.01" max="${p.due}" step="0.01" inputmode="decimal" required value="${p.due}"></label><button class="go">Save payment</button></form>` : ''}
   ${on && isOwner() ? '<div class="row"><button data-a="editbill">Edit bill</button><button class="link bad" data-a="cancelbill">Cancel bill</button></div>' : ''}</div>`
}

const current = () => S.bills.find(b => b.id === openId)
export const acts = {
  tab: b => go(b.dataset.h),
  newbill: () => { if (draft?.edit) draft = null; go('newbill') },
  openbill: b => { openId = b.dataset.id; go('bill') },
  additem: chooser,
  itemphoto: () => $('ifile').click(),
  choosehit: b => rackForm(b.dataset.id),
  delline: b => { draft.items.splice(+b.dataset.n, 1); lines() },
  dropbill: () => { const back = draft?.edit; ask(back ? 'Discard changes?' : 'Clear this bill?', back ? 'The saved bill stays as it was.' : 'The items and customer details you entered will be removed.', back ? 'Discard' : 'Clear', async () => { forget(); go(back ? 'bill' : 'bills') }) },
  finditem: b => { if (!draft || draft.edit) draft = blank(); keep(); shot = null; location.hash = 'newbill'; setTimeout(() => rackForm(b.dataset.id), 60) },
  orderbill: b => {
    const o = S.orders.find(o => o.id === b.dataset.id), start = () => { draft = { ...blank(), customer: o.customer, order: { id: o.id, no: o.no }, items: o.picks.map(([rack, n]) => ({ design_id: o.design_id, rack, boxes: n, rate: S.byId.get(o.design_id)?.rate ?? '' })) }; keep(); go('newbill') }
    if (draft?.items.length) ask('Replace the unfinished bill?', 'You have an unfinished bill with items. It will be cleared.', 'Replace', async () => start()); else start()
  },
  editbill: () => { const b = current(), v = n => +n || ''; draft = { ...blank(), id: b.id, no: b.no, edit: true, customer: b.customer, phone: b.phone, address: b.address, gstin: b.gstin, date: b.bill_date, discount: v(b.discount), gst: v(b.gst), igst: b.igst, paid: v(b.paid), items: b.items.map(i => ({ ...i })), back: b.items }; keep(); go('newbill') },
  cancelbill: () => { const b = current(); ask(`Cancel bill ${b.no}?`, `${boxes(sum(b.items.map(i => i.boxes)))} will go back to the racks they came from. The bill stays in the list as cancelled.`, 'Cancel bill', async () => { await rpc('dd_cancel_bill', { p_id: b.id }); drawBill(); toast(`Bill ${b.no} cancelled`) }) },
  savepdf: async () => { const { blob, name } = await billPdf(current(), parts(current())); download(blob, name) },
  sharepdf: async () => {
    const { blob, name } = await billPdf(current(), parts(current())), file = new File([blob], name, { type: 'application/pdf' })
    if (!navigator.canShare?.({ files: [file] })) return download(blob, name)
    try { await navigator.share({ files: [file], title: name }) } catch (e) { if (e.name === 'NotAllowedError') toast('The PDF is ready. Tap Share PDF again.'); else if (e.name !== 'AbortError') download(blob, name) }
  }
}
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000) }
export const forms = {
  additem: async () => {
    const take = [...document.querySelectorAll('[data-rack]')].map(i => [i.dataset.rack, num(i.value)]).filter(x => x[1]), rate = $('irate').value
    if (!take.length) throw new Error('Enter the boxes for at least one rack.')
    if (take.some(x => x[1] % 1 || x[1] < 0)) throw new Error('Enter whole boxes only.')
    const over = take.find(([r, n]) => n > room(pickId, r)); if (over) throw new Error(`Only ${boxes(room(pickId, over[0]))} available in ${over[0]}.`)
    for (const [rack, n] of take) { const same = draft.items.find(i => i.design_id === pickId && i.rack === rack && +i.rate === +rate); same ? same.boxes += n : draft.items.push({ design_id: pickId, rack, boxes: n, rate }) }
    closeDialog(); lines(); toast(`${S.byId.get(pickId).code} added`)
  },
  bill: async () => {
    if (!draft.items.length) throw new Error('Add at least one item.')
    const c = calc(draft); if (c.disc > c.sub) throw new Error('Discount cannot be more than the items total.'); if (c.due < 0) throw new Error('Paid amount cannot be more than the bill total.')
    const { id, edit, order, items, back, no: _, ...d } = draft
    const no = await rpc('dd_save_bill', { p_id: id, p_order: order?.id || null, p_edit: edit, p_data: { ...d, discount: num(d.discount), gst: num(d.gst), paid: num(d.paid), items: items.map(i => ({ design_id: i.design_id, rack: i.rack, boxes: i.boxes, rate: num(i.rate) })) } })
    forget(); openId = id; go('bill'); scrollTo(0, 0); toast(`Bill ${no} saved. Stock updated.`)
  },
  pay: async () => { await rpc('dd_pay_bill', { p_id: openId, p_amount: num($('pay').value) }); drawBill(); toast('Payment saved') }
}
export function onInput(e) {
  const t = e.target
  if (t.id === 'bq') list()
  if (t.id === 'iq') results()
  if (t.dataset.d && draft) { draft[t.dataset.d] = t.type === 'checkbox' ? t.checked : t.value; totals() }
  if (t.id.startsWith('rate-') && draft) { draft.items[+t.dataset.n].rate = t.value; totals() }
}
