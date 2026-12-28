// Photo matching shared by the website and the WhatsApp bot, so both always give the same answer.
// A photo becomes a small "fingerprint": shade, contrast, line directions and a tiny thumbnail.

const sum = a => { let t = 0; for (const v of a) t += v; return t }
const r2 = v => Math.round(v * 100) / 100

function lab(r, g, b) {
  const f = v => { v /= 255; return v > .04045 ? ((v + .055) / 1.055) ** 2.4 : v / 12.92 }
  const h = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + .138
  r = f(r); g = f(g); b = f(b)
  const X = h((.4124 * r + .3576 * g + .1805 * b) / .9505), Y = h(.2126 * r + .7152 * g + .0722 * b), Z = h((.0193 * r + .1192 * g + .9505 * b) / 1.089)
  return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)]
}

// average the square [x, y, side] of an RGBA image down to 64 x 64
function shrink(px, w, [x0, y0, side]) {
  const n = 64, out = new Float32Array(n * n * 3)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const xa = Math.floor(x0 + i * side / n), xb = Math.max(xa + 1, Math.floor(x0 + (i + 1) * side / n))
    const ya = Math.floor(y0 + j * side / n), yb = Math.max(ya + 1, Math.floor(y0 + (j + 1) * side / n))
    let r = 0, g = 0, b = 0, c = 0
    for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) { const k = (y * w + x) * 4; r += px[k]; g += px[k + 1]; b += px[k + 2]; c++ }
    const o = (j * n + i) * 3; out[o] = r / c; out[o + 1] = g / c; out[o + 2] = b / c
  }
  return out
}

function print(rgb) {
  const L = [], A = [], B = []
  for (let i = 0; i < rgb.length; i += 3) { const q = lab(rgb[i], rgb[i + 1], rgb[i + 2]); L.push(q[0]); A.push(q[1]); B.push(q[2]) }
  const mean = v => sum(v) / v.length, dev = (v, m) => Math.sqrt(sum(v.map(z => (z - m) ** 2)) / v.length)
  const l = mean(L), a = mean(A), b = mean(B), s = dev(L, l), o = Array(8).fill(0)
  let e = 0
  for (let y = 1; y < 63; y++) for (let x = 1; x < 63; x++) {
    const i = y * 64 + x, gx = L[i + 1] - L[i - 1], gy = L[i + 64] - L[i - 64], g = Math.hypot(gx, gy)
    let t = Math.atan2(gy, gx); if (t < 0) t += Math.PI
    o[Math.round(t / Math.PI * 8) % 8] += g; e += g
  }
  const S = [...L].sort((p, q) => p - q), t = []
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) t.push((L[(y * 2) * 64 + x * 2] + L[(y * 2) * 64 + x * 2 + 1] + L[(y * 2 + 1) * 64 + x * 2] + L[(y * 2 + 1) * 64 + x * 2 + 1]) / 4)
  const tm = mean(t), tn = Math.sqrt(sum(t.map(v => (v - tm) ** 2))) + .01
  return {
    m: [l, a, b, s, dev(A, a), dev(B, b), Math.log(1 + e / 3844)].map(r2),
    o: o.map(v => r2(v / (e + 400))), p: [.05, .25, .75, .95].map(k => r2(S[S.length * k | 0] - l)),
    t: t.map(v => Math.round((v - tm) / tn * 1000))
  }
}

const square = (w, h, k) => { const s = Math.min(w, h) * k; return [(w - s) / 2, (h - s) / 2, s] }

// catalogue photo: whole square plus two closer crops, because order photos are often zoomed in
export const fingerprint = (px, w, h) => [1, .75, .5].map(k => print(shrink(px, w, square(w, h, k))))
// order photo: the whole square, or only the part staff marked
export const query = (px, w, h, area) => print(shrink(px, w, area || square(w, h, 1)))

export function distance(q, c) {
  const [l, a, b, s, sa, sb, e] = q.m, [L, A, B, S, SA, SB, E] = c.m
  const d = 1.5 * Math.hypot(a - A, b - B) / 12 + .5 * Math.abs(l - L) / 25 + .8 * sum(q.o.map((v, i) => Math.abs(v - c.o[i]))) +
    .5 * Math.abs(s - S) / 12 + .3 * Math.abs(e - E) + .4 * Math.hypot(sa - SA, sb - SB) / 6 + .3 * sum(q.p.map((v, i) => Math.abs(v - c.p[i]))) / 40
  let n = 0
  for (let i = 0; i < q.t.length; i++) n += q.t[i] * c.t[i]
  return d * (1 - .8 * Math.min(1, Math.max(0, n / 1e6)) ** 4)
}

// photos: [{ design_id, feat }] gives [{ id, d }] with the closest design first
export function rank(q, photos) {
  const best = new Map()
  for (const p of photos) for (const f of p.feat) { const d = distance(q, f); if (d < (best.get(p.design_id) ?? Infinity)) best.set(p.design_id, d) }
  return [...best].map(([id, d]) => ({ id, d })).sort((x, y) => x.d - y.d)
}
export const WEAK = 1.7
export const grade = d => d < .45 ? 'Very close' : d < 1 ? 'Close' : d < WEAK ? 'Possible' : 'Weak'
