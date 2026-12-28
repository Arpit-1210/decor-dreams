import { $, esc, opts, dialog, closeDialog, ask, toast } from './util.js'
import { S, db, ok, rpc, loadAll, avail, cover, photoUrl, racks, isOwner } from './store.js'
import { openPhoto, addPhoto, removeFiles } from './photo.js'

const flt = { q: '', c: '' }, CATS = ['Louver', 'Marble sheet', 'Gypsum']
let plan = null
const cats = () => [...new Set([...S.designs.map(d => d.category)])].sort()
const catList = () => `<datalist id="cats">${opts([...new Set([...CATS, ...cats()])])}</datalist>`

export function drawDesigns() {
  if (flt.c && !cats().includes(flt.c)) flt.c = ''
  $('v').innerHTML = `<div class="top"><h1>Designs</h1>${isOwner() ? '<div class="row"><button data-a="bulk">Add many</button><button class="go" data-a="new">Add design</button></div>' : ''}</div>` + (S.designs.length
    ? `<div class="row"><input id="cq" type="search" placeholder="Search code or name" aria-label="Search designs" value="${esc(flt.q)}" style="flex:1 1 220px"><div class="seg">${['', ...cats()].map(c => `<button data-a="cat" data-c="${esc(c)}" aria-pressed="${c === flt.c}">${esc(c || 'All')}</button>`).join('')}</div></div><div class="grid" id="cg"></div>`
    : `<div class="empty"><h2>No designs yet</h2><p class="mute">${isOwner() ? 'Add one design at a time, or add the whole catalogue together from photos and an Excel list.' : 'The owner adds designs here.'}</p></div>`)
  cards()
}
export function cards() {
  if (!$('cg')) return
  const q = ($('cq').value || '').toLowerCase(); flt.q = $('cq').value
  $('cg').innerHTML = S.designs.filter(d => (!flt.c || d.category === flt.c) && (d.code + ' ' + d.name).toLowerCase().includes(q)).map(d => { const a = avail(d.id); return `<button class="card" data-a="open" data-id="${d.id}"><img class="ph" loading="lazy" src="${cover(d.id)}" alt=""><div><b>${esc(d.name)}</b><strong class="${a ? '' : 'bad'}">${a}</strong><span class="mute">${esc(d.code)}</span><span class="mute" style="text-align:end">${a === 1 ? 'box' : 'boxes'}</span></div></button>` }).join('') || '<p>No design matches this search.</p>'
}
function form(d) {
  dialog(`<form data-f="design" data-id="${d?.id || ''}"><h1>${d ? 'Edit design' : 'Add design'}</h1>
   ${d ? `<div class="shots">${(S.shots.get(d.id) || []).map(p => `<div><img src="${photoUrl(p.path, true)}" alt=""><button type="button" data-a="delshot" data-id="${p.id}">Remove</button></div>`).join('')}</div>` : ''}
   <div class="form"><label>${d ? 'Add more photos' : 'Photos'}<input type="file" id="nfile" accept="image/*" multiple ${d ? '' : 'required'}></label><label>Code<input id="ncode" required maxlength="30" value="${esc(d?.code)}"></label><label>Name<input id="nname" required maxlength="60" value="${esc(d?.name)}"></label><label>Category<input id="ncat" list="cats" required maxlength="30" value="${esc(d?.category || 'Louver')}"></label>${catList()}<label>Size<input id="nsize" maxlength="60" value="${esc(d?.size)}"></label><label>Pieces per box<input id="npcs" type="number" min="1" value="${d?.pcs || 10}" required></label><label>Rate per box ₹<input id="nrate" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(d?.rate ?? '')}"></label><label>HSN code<input id="nhsn" maxlength="12" value="${esc(d?.hsn)}"></label>
   ${d ? '' : `<label>Opening boxes<input id="nbox" type="number" min="0" value="0" required></label><label>Rack<select id="nrack">${opts(racks())}</select></label>`}</div>
   <p class="mute">Two or three clear photos, straight on and in good light, give better matching.</p><p id="ferr" class="bad"></p><div class="row"><button class="go">Save design</button><button type="button" data-a="close">Cancel</button>${d ? `<button type="button" class="link bad" data-a="deldesign" data-id="${d.id}">Delete design</button>` : ''}</div></form>`, d ? 'Edit design' : 'Add design')
}

// rows copied from Excel: code, name, category, size, pieces per box, rack, boxes, rate, hsn
function rowsOf(text) {
  return text.split(/\r?\n/).filter(l => l.trim()).map(l => (l.includes('\t') ? l.split('\t') : l.split(',')).map(c => c.trim())).filter((r, i) => !(i === 0 && /code/i.test(r[0])))
}
const flat = s => s.toUpperCase().replace(/[^A-Z0-9]/g, '')
function makePlan() {
  const list = new Map(), bad = [], ok2 = new Set(racks()), have = new Map(S.designs.map(d => [flat(d.code), d]))
  rowsOf($('btext').value).forEach((r, i) => {
    const [code, name, category, size, pcs, rack, n, rate, hsn] = r, no = i + 1
    if (!code || !flat(code)) return bad.push(`Row ${no}: no code`)
    if (list.has(flat(code)) && !rack) return bad.push(`Row ${no}: ${code} is repeated`)
    if (pcs && !/^[1-9]\d*$/.test(pcs)) return bad.push(`Row ${no}: pieces per box "${pcs}" is not a whole number`)
    if (n && !/^\d+$/.test(n)) return bad.push(`Row ${no}: boxes "${n}" is not a whole number`)
    if (rate && !/^\d+(\.\d{1,2})?$/.test(rate)) return bad.push(`Row ${no}: rate "${rate}" is not a number`)
    if (+n && !ok2.has((rack || '').toUpperCase())) return bad.push(`Row ${no}: rack "${rack || ''}" does not exist`)
    const x = list.get(flat(code)) || { code: code.toUpperCase(), name: name || code, category: category || 'Louver', size: size || '', pcs: +pcs || 1, rate: rate ? +rate : null, hsn: hsn || '', stock: [], files: [], old: have.get(flat(code)) }
    if (+n) x.stock.push([rack.toUpperCase(), +n]); list.set(flat(code), x)
  })
  const lost = [], known = new Set([...list.keys(), ...have.keys()])
  for (const f of $('bfiles').files) {
    const base = f.name.replace(/\.[^.]+$/, ''), cut = base.replace(/[\s_-]*\(?\d{1,2}\)?$/, ''), k = known.has(flat(base)) ? flat(base) : known.has(flat(cut)) ? flat(cut) : null
    if (!k) { lost.push(f.name); continue }
    if (!list.has(k)) { const o = have.get(k); list.set(k, { code: o.code, stock: [], files: [], old: o }) }
    list.get(k).files.push(f)
  }
  plan = [...list.values()]
  const fresh = plan.filter(x => !x.old), bare = fresh.filter(x => !x.files.length)
  $('bsum').innerHTML = !plan.length && !lost.length && !bad.length ? '' : `<p><b>${fresh.length}</b> new designs, <b>${plan.reduce((t, x) => t + x.files.length, 0)}</b> photos matched, <b>${fresh.reduce((t, x) => t + x.stock.reduce((a, s) => a + s[1], 0), 0)}</b> boxes.</p>` +
    (plan.length > fresh.length ? `<p class="mute">${plan.length - fresh.length} already in the catalogue: only their photos will be added, stock stays as it is.</p>` : '') +
    (bare.length ? `<p class="mute">No photo for: ${esc(bare.slice(0, 12).map(x => x.code).join(', '))}${bare.length > 12 ? ` and ${bare.length - 12} more` : ''}</p>` : '') +
    (lost.length ? `<p class="bad">No code matches these photos, so they will be skipped: ${esc(lost.slice(0, 12).join(', '))}${lost.length > 12 ? ` and ${lost.length - 12} more` : ''}</p>` : '') +
    (bad.length ? `<p class="bad">${bad.slice(0, 8).map(esc).join('<br>')}${bad.length > 8 ? `<br>and ${bad.length - 8} more` : ''}</p>` : '')
  $('bgo').disabled = !plan.length || bad.length > 0
}
export const createDesign = async (x, photos) => {
  const d = ok(await db.from('dd_designs').insert({ code: x.code, name: x.name, category: x.category, size: x.size, pcs: x.pcs, rate: x.rate ?? null, hsn: x.hsn || '', sample: !!x.sample }).select().single())
  for (const c of photos) await addPhoto(d.id, c)
  for (const [r, n] of x.stock) ok(await db.rpc('dd_entry', { p_kind: 'In', p_design: d.id, p_rack: r, p_to: null, p_boxes: n, p_note: 'Opening stock' }))
}
export const acts = {
  new: () => form(null),
  edit: b => form(S.byId.get(b.dataset.id)),
  cat: b => { flt.c = b.dataset.c; drawDesigns() },
  bulk: () => { plan = null; dialog(`<form data-f="bulk"><h1>Add many designs</h1><label>Photos, each named by its code (LV-204.jpg, LV-204-2.jpg)<input type="file" id="bfiles" accept="image/*" multiple></label><label>Rows copied from Excel<textarea id="btext" placeholder="Code, Name, Category, Size, Pieces per box, Rack, Boxes, Rate, HSN" spellcheck="false"></textarea></label><p class="mute">Keep the columns in this order: code, name, category, size, pieces per box, rack, boxes, rate per box, HSN. Rate and HSN can be left out. If a design is in two racks, use two rows.</p><div id="bsum"></div><p id="ferr" class="bad"></p><div class="row"><button class="go" id="bgo" disabled>Add to catalogue</button><button type="button" data-a="close">Cancel</button></div></form>`, 'Add many designs'); $('bfiles').onchange = $('btext').oninput = makePlan },
  delshot: async b => { const p = S.photos.find(p => p.id === b.dataset.id); ok(await db.from('dd_photos').delete().eq('id', p.id)); await removeFiles([p.path]); await loadAll(); form(S.byId.get(p.design_id)) },
  deldesign: b => { const d = S.byId.get(b.dataset.id), paths = (S.shots.get(d.id) || []).map(p => p.path); ask('Delete ' + d.code + '?', 'The design, its photos and its stock will be removed. This cannot be undone.', 'Delete design', async () => { await rpc('dd_delete_design', { p_design: d.id }); await removeFiles(paths); await loadAll(); location.hash = 'designs'; toast(d.code + ' deleted') }) }
}
export const forms = {
  design: async f => {
    const v = i => $(i).value.trim(), id = f.dataset.id, x = { code: v('ncode').toUpperCase(), name: v('nname'), category: v('ncat'), size: v('nsize'), pcs: +v('npcs'), rate: v('nrate') === '' ? null : +v('nrate'), hsn: v('nhsn') }
    const photos = []; for (const p of $('nfile').files) photos.push(await openPhoto(p))
    if (id) { ok(await db.from('dd_designs').update(x).eq('id', id)); for (const c of photos) await addPhoto(id, c) }
    else await createDesign({ ...x, stock: +v('nbox') ? [[v('nrack'), +v('nbox')]] : [] }, photos)
    await loadAll(); closeDialog(); toast(x.code + ' saved'); return true
  },
  bulk: async () => {
    const todo = plan, failed = []
    for (let i = 0; i < todo.length; i++) {
      const x = todo[i]; $('bgo').textContent = `Adding ${i + 1} of ${todo.length}`
      try {
        const photos = []; for (const p of x.files) photos.push(await openPhoto(p))
        if (x.old) for (const c of photos) await addPhoto(x.old.id, c); else await createDesign(x, photos)
      } catch (e) { failed.push(`${x.code}: ${e.message}`) }
    }
    await loadAll()
    if (failed.length) { $('btext').value = ''; $('bfiles').value = ''; $('bgo').textContent = 'Add to catalogue'; $('bsum').innerHTML = ''; throw new Error(`${todo.length - failed.length} added. These need another try: ${failed.join('; ')}`) }
    closeDialog(); toast(`${todo.length} designs added`); return true
  }
}
