export const money = n => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-') }
export const nice = s => { const [y, m, d] = s.split('-').map(Number); return `${d} ${'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[m - 1]} ${y}` }
const ONE = ' One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen'.split(' '), TEN = '  Twenty Thirty Forty Fifty Sixty Seventy Eighty Ninety'.split(' ')
const words = n => n < 20 ? ONE[n] : n < 100 ? TEN[n / 10 | 0] + (n % 10 ? ' ' + ONE[n % 10] : '') : n < 1000 ? ONE[n / 100 | 0] + ' Hundred' + (n % 100 ? ' ' + words(n % 100) : '')
  : [[1e7, 'Crore'], [1e5, 'Lakh'], [1e3, 'Thousand']].filter(([v]) => n >= v).slice(0, 1).map(([v, t]) => words(Math.floor(n / v)) + ' ' + t + (n % v ? ' ' + words(n % v) : ''))[0]
export const inWords = n => `Rupees ${n ? words(Math.round(n)) : 'Zero'} only`
