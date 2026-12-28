export const $ = id => document.getElementById(id)
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';')
export const sum = a => a.reduce((x, y) => x + y, 0)
export const boxes = n => n + (n === 1 ? ' box' : ' boxes')
export const when = t => new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
export const opts = (list, v) => list.map(x => { const [k, t] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(t)}</option>` }).join('')
let timer
export function toast(m) { const t = $('toast'); t.textContent = m; t.hidden = false; clearTimeout(timer); timer = setTimeout(() => { t.hidden = true }, 6000) }
export function dialog(html, label) { const d = $('dlg'); d.setAttribute('aria-label', label); d.innerHTML = html; if (!d.open) d.showModal() }
export const closeDialog = () => $('dlg').close()
export function ask(title, text, yes, run) {
  dialog(`<div style="display:grid;gap:16px"><h1>${esc(title)}</h1><p>${esc(text)}</p><p class="bad" id="askerr"></p><div class="row"><button class="go" id="askyes">${esc(yes)}</button><button data-a="close">Go back</button></div></div>`, title)
  $('askyes').onclick = async e => { e.target.disabled = true; try { await run(); closeDialog() } catch (x) { $('askerr').textContent = x.message; e.target.disabled = false } }
}
