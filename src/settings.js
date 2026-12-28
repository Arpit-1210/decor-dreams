import { $, esc, opts, toast, ask } from './util.js'
import { S, db, ok, loadAll, isOwner } from './store.js'
import { createDesign } from './designs.js'
import { removeFiles } from './photo.js'
import { forget } from './bills.js'
import { samples } from './samples.js'

export async function drawSettings() {
  const v = $('v')
  if (!isOwner()) { v.innerHTML = `<div class="top"><h1>Settings</h1></div><p>${esc(S.email)}</p><button data-a="logout" style="margin-top:12px">Log out</button>`; return }
  v.innerHTML = '<div class="top"><h1>Settings</h1></div><p class="mute">Loading</p>'
  const [people, numbers] = [ok(await db.from('dd_users').select('*').order('email')), ok(await db.from('dd_bot_numbers').select('*').order('name'))]
  if (location.hash !== '#settings') return
  const has = S.designs.some(d => d.sample)
  v.innerHTML = `<div class="top"><h1>Settings</h1><button data-a="logout">Log out</button></div><div class="set">
   <div><h2>Business details on bills</h2><form data-f="firm" class="form" style="margin-top:12px"><label>Business name<input id="f-name" required maxlength="80" value="${esc(S.firm.name)}"></label><label>Phone<input id="f-phone" maxlength="40" value="${esc(S.firm.phone)}"></label><label>Address<input id="f-address" maxlength="200" value="${esc(S.firm.address)}"></label><label>GSTIN<input id="f-gstin" maxlength="15" value="${esc(S.firm.gstin)}"></label><label>Usual GST %<input id="f-gst" type="number" min="0" max="100" step="0.01" value="${esc(S.firm.gst)}"></label><label>Bank or UPI details<input id="f-bank" maxlength="200" value="${esc(S.firm.bank)}"></label><label>Terms<input id="f-terms" maxlength="300" value="${esc(S.firm.terms)}"></label><button class="go">Save details</button></form></div>
   <div><h2>Godown sections</h2>${S.sections.map(s => `<div class="line"><span><b>${esc(s.code)}</b>, ${esc(s.name)} <span class="mute">${s.racks} racks</span></span><button class="link" data-a="delsec" data-c="${esc(s.code)}">Delete</button></div>`).join('')}
    <form data-f="section" class="form" style="margin-top:14px"><label>Short code<input id="sid" required maxlength="4" pattern="[A-Za-z0-9]+"></label><label>Name<input id="sname" required maxlength="40"></label><label>Racks<input id="sn" type="number" min="1" max="99" value="4" required></label><button class="go">Save section</button></form><p class="mute" style="margin-top:6px">Use an existing code to rename it or change its racks.</p></div>
   <div><h2>People</h2>${people.map(p => `<div class="line"><span>${esc(p.email)} <span class="mute">${p.role}</span></span>${p.email === S.email ? '<span class="mute">You</span>' : `<button class="link" data-a="delperson" data-id="${p.user_id}">Remove</button>`}</div>`).join('')}
    <form data-f="person" class="form" style="margin-top:14px"><label>Email<input id="pmail" type="email" required></label><label>Access<select id="prole">${opts([['staff', 'Staff: search, bills, stock'], ['owner', 'Owner: everything']])}</select></label><button class="go">Give access</button></form><p class="mute" style="margin-top:6px">Create the login first in Supabase, under Authentication, Users.</p></div>
   <div><h2>Share from WhatsApp (Android)</h2><ol><li>Open this site in Chrome on the phone and log in.</li><li>Tap the three dots, then Add to Home screen, then Install.</li><li>In WhatsApp, open the photo, tap Share and choose Decor Dreams.</li></ol></div>
   <div><h2>WhatsApp bot numbers</h2><p class="mute">Only these numbers get stock replies from the bot.</p>${numbers.map(n => `<div class="line"><span>${esc(n.name)} <span class="mute">+${esc(n.phone)}</span></span><button class="link" data-a="delnum" data-id="${esc(n.phone)}">Remove</button></div>`).join('')}
    <form data-f="number" class="form" style="margin-top:14px"><label>Name<input id="bname" required maxlength="40"></label><label>WhatsApp number<input id="bphone" type="tel" required placeholder="98765 43210"></label><button class="go">Add number</button></form></div>
   <div><h2>Sample designs</h2><p class="mute">${has ? 'Remove these before you add the real catalogue.' : '12 made-up designs with stock, to show how the app works.'}</p><div class="row" style="margin-top:10px">${has ? '<button data-a="clearsamples">Remove samples</button>' : '<button id="ls" data-a="loadsamples">Load samples</button>'}</div></div></div>`
}
export const acts = {
  logout: async () => { forget(); await db.auth.signOut(); location.reload() },
  delsec: b => ask(`Delete section ${b.dataset.c}?`, 'Its racks will disappear from the godown map.', 'Delete section', async () => { ok(await db.rpc('dd_delete_section', { p_code: b.dataset.c })); await loadAll(); drawSettings() }),
  delperson: b => ask('Remove this person?', 'They will no longer be able to open Decor Dreams.', 'Remove', async () => { ok(await db.rpc('dd_remove_user', { p_user: b.dataset.id })); drawSettings() }),
  delnum: b => ask('Remove this number?', 'The bot will stop replying to it.', 'Remove', async () => { ok(await db.from('dd_bot_numbers').delete().eq('phone', b.dataset.id)); drawSettings() }),
  clearsamples: () => ask('Remove sample designs?', 'The samples and any orders and bills made only on them will be deleted. Real designs stay.', 'Remove samples', async () => { const paths = S.photos.filter(p => S.byId.get(p.design_id)?.sample).map(p => p.path); ok(await db.rpc('dd_clear_samples')); await removeFiles(paths); await loadAll(); drawSettings() }),
  loadsamples: async b => {
    const have = new Set(S.designs.map(d => d.code)), list = samples().filter(s => !have.has(s.code)); b.disabled = true
    for (let i = 0; i < list.length; i++) { b.textContent = `Adding ${i + 1} of ${list.length}`; await createDesign(list[i], [list[i].photo]) }
    await loadAll(); location.hash = 'designs'; toast('Sample designs loaded')
  }
}
export const forms = {
  firm: async () => { const data = {}; for (const k of ['name', 'phone', 'address', 'gstin', 'gst', 'bank', 'terms']) data[k] = $('f-' + k).value.trim(); data.gstin = data.gstin.toUpperCase(); ok(await db.from('dd_firm').upsert({ id: 1, data })); S.firm = data; toast('Business details saved') },
  section: async () => { ok(await db.rpc('dd_save_section', { p_code: $('sid').value, p_name: $('sname').value, p_racks: +$('sn').value })); await loadAll(); await drawSettings(); toast('Section saved') },
  person: async () => { ok(await db.rpc('dd_add_user', { p_email: $('pmail').value, p_role: $('prole').value })); await drawSettings(); toast('Access given') },
  number: async () => {
    let p = $('bphone').value.replace(/\D/g, '').replace(/^0+/, ''); if (p.length === 10) p = '91' + p
    if (p.length < 11 || p.length > 15) throw new Error('Enter the full WhatsApp number')
    ok(await db.from('dd_bot_numbers').upsert({ phone: p, name: $('bname').value.trim() })); await drawSettings(); toast('Number added')
  }
}
