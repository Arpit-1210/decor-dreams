import '@fontsource-variable/onest'
import './style.css'
import { $, esc, toast, closeDialog } from './util.js'
import { S, db, loadMe, loadAll, loadStock } from './store.js'
import * as find from './find.js'
import * as designs from './designs.js'
import * as stock from './stock.js'
import * as bills from './bills.js'
import * as settings from './settings.js'

const NAV = `<nav aria-label="Main">
<a href="#find"><svg viewBox="0 0 24 24"><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><circle cx="12.5" cy="12.5" r="4"/><path d="m15.5 15.5 4.5 4.5"/></svg>Find</a>
<a href="#designs"><svg viewBox="0 0 24 24"><rect x="4" y="4" width="7" height="10" rx="1.5"/><rect x="13" y="4" width="7" height="6" rx="1.5"/><rect x="4" y="16" width="7" height="4" rx="1.5"/><rect x="13" y="12" width="7" height="8" rx="1.5"/></svg>Designs</a>
<a href="#godown"><svg viewBox="0 0 24 24"><path d="M3 20V9l9-5 9 5v11M7 20v-8h10v8M7 16h10"/></svg>Godown</a>
<a href="#bills"><svg viewBox="0 0 24 24"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9.5 8h5M9.5 12h5"/></svg>Bills</a>
<a href="#stock"><svg viewBox="0 0 24 24"><path d="M7 4v13M3.5 13.5 7 17l3.5-3.5M17 20V7M13.5 10.5 17 7l3.5 3.5"/></svg>Stock</a>
<a href="#settings" class="gear"><svg viewBox="0 0 24 24"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>Settings</a></nav>`
const views = { find: find.drawFind, designs: designs.drawDesigns, godown: stock.drawGodown, orders: stock.drawOrders, bills: bills.drawBills, bill: bills.drawBill, newbill: bills.drawEditor, stock: stock.drawEntry, settings: settings.drawSettings }
const acts = { ...find.acts, ...designs.acts, ...stock.acts, ...settings.acts, ...bills.acts, close: closeDialog, retry: () => boot() }
const forms = { ...find.forms, ...designs.forms, ...stock.forms, ...settings.forms, ...bills.forms, login }
let ready = false

const view = () => views[location.hash.slice(1)] ? location.hash.slice(1) : 'find'
async function draw() {
  if (!ready) return
  const v = view()
  document.querySelectorAll('nav a').forEach(a => a.hash === '#' + (['orders', 'bill', 'newbill'].includes(v) ? 'bills' : v) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'))
  try { await views[v]() } catch (e) { toast(e.message) }
}
addEventListener('hashchange', () => { draw(); scrollTo(0, 0) })

function message(title, text, buttons) { $('root').innerHTML = `<div class="login"><form><img src="/icon-192.png" alt=""><h1>${esc(title)}</h1><p>${esc(text)}</p><div class="row">${buttons}</div></form></div>` }
async function login() {
  const { error } = await db.auth.signInWithPassword({ email: $('email').value.trim(), password: $('password').value })
  if (error) throw new Error(/invalid/i.test(error.message) ? 'Wrong email or password.' : error.message)
  await boot()
}
async function shared() {
  if (!new URLSearchParams(location.search).has('shared')) return
  history.replaceState(null, '', '/' + (location.hash || '#find'))
  const c = await caches.open('shared'), r = await c.match('/shared-photo')
  if (!r) return toast('The photo did not come through. Share it again.')
  await c.delete('/shared-photo'); await find.takePhoto(await r.blob())
}
async function boot() {
  try {
    if (!await loadMe()) {
      $('root').innerHTML = '<div class="login"><form data-f="login"><img src="/icon-192.png" alt=""><h1>Decor Dreams</h1><label>Email<input id="email" type="email" autocomplete="username" required></label><label>Password<input id="password" type="password" autocomplete="current-password" required></label><p id="ferr" class="bad"></p><button class="go">Log in</button></form></div>'; return
    }
    if (!S.role) return message('No access yet', `${S.email} is not added to Decor Dreams. Ask the owner to give access.`, '<button type="button" data-a="logout">Log out</button>')
    await loadAll()
    $('root').innerHTML = NAV + '<main><section id="v"></section></main><input type="file" id="file" accept="image/*" hidden>'
    $('file').onchange = e => { find.takePhoto(e.target.files[0]); e.target.value = '' }
    ready = true; await draw(); await shared()
  } catch (e) { message('Could not open the app', e.message, '<button type="button" class="go" data-a="retry">Try again</button>') }
}

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return
  try { await acts[b.dataset.a](b) } catch (x) { b.disabled = false; toast(x.message) }
})
document.addEventListener('submit', async e => {
  e.preventDefault()
  const f = e.target, run = forms[f.dataset.f]; if (!run || f.dataset.busy) return
  const b = f.querySelector('button.go'), err = f.querySelector('#ferr'); f.dataset.busy = 1; if (b) b.disabled = true; if (err) err.textContent = ''
  try { if (await run(f) === true) await draw() } catch (x) { if (err?.isConnected) err.textContent = x.message; else toast(x.message) }
  delete f.dataset.busy; if (b?.isConnected) b.disabled = false
})
document.addEventListener('input', e => { if (e.target.id === 'need') find.picks(); if (e.target.id === 'cq') designs.cards(); if (e.target.id === 'ed') stock.now(); if (ready) bills.onInput(e) })
const image = l => [...l].find(f => f.type.startsWith('image/'))
addEventListener('paste', e => { const f = ready && !$('dlg').open && image(e.clipboardData.files); if (f) { e.preventDefault(); find.takePhoto(f) } })
addEventListener('dragover', e => { if (ready) e.preventDefault() })
addEventListener('drop', e => { if (!ready || $('dlg').open) return; e.preventDefault(); find.takePhoto(image(e.dataTransfer.files)) })
// another person may have changed the stock while this phone was asleep
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !ready || $('dlg').open || view() === 'settings' || document.activeElement?.matches('input,select')) return
  try { await loadStock(); if (['godown', 'orders', 'bills', 'designs'].includes(view())) draw() } catch {}
})
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})
boot()
