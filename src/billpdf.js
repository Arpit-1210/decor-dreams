import { money, nice } from './money.js'

const pt = s => String(s ?? '').replace(/₹/g, 'Rs. ').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—−]/g, '-').replace(/×/g, 'x').replace(/…/g, '...')
export async function billPdf(b, p) {
  if (/[^\u0000-\u00ff]/.test(pt([p.f.name, p.f.address, p.f.bank, p.f.terms, b.customer, b.address, ...p.items.map(i => i.name + i.size)].join('')))) throw new Error('The PDF supports English letters only. Change the Hindi or special characters on this bill.')
  const [{ jsPDF }, { default: table }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const d = new jsPDF({ unit: 'mm', format: 'a4' }), L = 14, R = 196; let y = 20
  const font = (s, w) => { d.setFont('helvetica', w ? 'bold' : 'normal'); d.setFontSize(s) }
  const need = h => { if (y + h > 280) { d.addPage(); y = 18 } }
  const block = (s, size = 9.5, bold = false, w = 110) => { if (!s) return; font(size, bold); for (const l of d.splitTextToSize(pt(s), w)) { need(6); d.text(l, L, y); y += size * .47 } }
  font(17, true); d.text(p.title.toUpperCase(), R, y, { align: 'right' }); font(10); d.text(`No. ${b.no}`, R, y + 6, { align: 'right' }); d.text(nice(b.bill_date), R, y + 11, { align: 'right' })
  block(p.f.name || 'Decor Dreams', 16, true); block([p.f.address, p.f.phone, p.f.gstin && 'GSTIN: ' + p.f.gstin].filter(Boolean).join('\n'))
  y = Math.max(y, 34) + 1; d.setFillColor(255, 212, 38); d.rect(L, y, R - L, 1.6, 'F'); y += 9
  block('Bill to', 9); block(b.customer, 11.5, true, 180); block([b.address, b.phone, b.gstin && 'GSTIN: ' + b.gstin].filter(Boolean).join('\n'), 9.5, false, 180)
  const cols = [['#', (i, n) => n + 1], ['Item', i => pt([`${i.name} (${i.code})`, [i.size, `${i.pcs} pcs per box`].filter(Boolean).join(', ')].join('\n'))], ...(p.hsn ? [['HSN', i => pt(i.hsn)]] : []), ['Boxes', i => i.boxes], ['Rate (Rs.)', i => money(i.rate)], ['Amount (Rs.)', i => money(i.boxes * i.rate)]]
  const cs = { 0: { cellWidth: 9 } }; cols.forEach((c, n) => { if (/Boxes|Rs/.test(c[0])) cs[n] = { halign: 'right' } })
  table(d, { startY: y + 3, margin: { left: L, right: 14, bottom: 18 }, head: [cols.map(c => c[0])], body: p.items.map((i, n) => cols.map(c => c[1](i, n))), theme: 'grid', styles: { fontSize: 9.5, cellPadding: 2.4, textColor: 20, lineColor: 215, lineWidth: .15 }, headStyles: { fillColor: [20, 20, 20], textColor: 255 }, columnStyles: cs, rowPageBreak: 'avoid', didParseCell: h => { if (h.section === 'head' && cs[h.column.index]?.halign) h.cell.styles.halign = 'right' } })
  y = d.lastAutoTable.finalY + 8
  const line = (k, v, bold) => { need(7); font(bold ? 12.5 : 10, bold); d.text(k, 122, y); d.text((v < 0 ? '-' : '') + 'Rs. ' + money(Math.abs(v)), R - 2, y, { align: 'right' }); y += bold ? 9 : 5.6 }
  need(p.sums.length * 6 + 24); p.sums.forEach(([k, v]) => line(k, v)); d.setFillColor(255, 212, 38); d.rect(119, y - 2.4, R - 119, 9, 'F'); y += 3.8; line('Total', +b.total, true)
  if (+b.paid) { line('Paid', +b.paid); line('Balance', p.due) }
  y += 1; block(p.words, 9.5, true, 180)
  for (const [h, t] of [['Payment details', p.f.bank], ['Terms', p.f.terms]]) if (t) { y += 4; need(12); block(h, 10, true); block(t, 9.5, false, 180) }
  need(26); y += 8; font(9.5); d.text(pt('For ' + (p.f.name || 'Decor Dreams')), R, y, { align: 'right' }); d.text('Authorised signatory', R, y + 16, { align: 'right' })
  if (b.status === 'Cancelled') { const n = d.getNumberOfPages(); for (let i = 1; i <= n; i++) { d.setPage(i); d.setTextColor(200, 40, 30); font(46, true); d.text('CANCELLED', 105, 160, { align: 'center', angle: 30 }) } }
  return { blob: d.output('blob'), name: `Bill ${b.no} ${b.customer}`.replace(/[^\w -]+/g, ' ').replace(/\s+/g, ' ').trim() + '.pdf' }
}
