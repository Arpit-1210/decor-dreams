// Made-up designs drawn in code, only for showing the app before the real catalogue is added.
const rng=s=>()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const louver=(rgb,p,g,grain)=>(c,x,r)=>{const im=x.createImageData(300,300),col=[...Array(300)].map((_,i)=>{const u=(i%p)/p;return u<g?.38+.3*(u/g):.86+.2*Math.sin((u-g)/(1-g)*Math.PI)}),n=[...Array(300)].map(()=>(r()-.5)*grain);
 for(let y=0;y<300;y++)for(let i=0;i<300;i++){const k=col[i]*(1+n[i]*(.6+.4*Math.sin(y/38+i))+(r()-.5)*.04),o=(y*300+i)*4;for(let j=0;j<3;j++)im.data[o+j]=rgb[j]*k;im.data[o+3]=255}x.putImageData(im,0,0)};
const marble=(bg,vein,n,w,cloud)=>(c,x,r)=>{x.fillStyle=bg;x.fillRect(0,0,300,300);
 for(let i=0;i<26;i++){const X=r()*300,Y=r()*300,R=40+r()*70,g=x.createRadialGradient(X,Y,0,X,Y,R);g.addColorStop(0,cloud+'38');g.addColorStop(1,cloud+'00');x.fillStyle=g;x.fillRect(0,0,300,300)}
 x.strokeStyle=vein;x.lineCap='round';for(let i=0;i<n;i++){let X=r()*380-60,Y=-10,a=.7+r()*.6;for(let s=0;s<70;s++){const nx=X+Math.cos(a)*7,ny=Y+Math.sin(a)*7;x.globalAlpha=.25+r()*.55;x.lineWidth=w*(.3+r());x.beginPath();x.moveTo(X,Y);x.lineTo(nx,ny);x.stroke();X=nx;Y=ny;a+=(r()-.5)*.55;a=Math.max(.2,Math.min(1.9,a))}}x.globalAlpha=1};
const gyp=(bg,ink,f)=>(c,x)=>{x.fillStyle=bg;x.fillRect(0,0,300,300);x.strokeStyle=ink;x.fillStyle=ink;x.lineWidth=5;f(x)};
const ring=(x,X,Y,R)=>{x.beginPath();x.arc(X,Y,R,0,7);x.stroke()};
const SEED=[
['LV-201','Walnut fluted','Louver','9.5 ft × 6 in, 12 mm',10,louver([122,76,46],30,.2,.35)],
['LV-204','Teak slim rib','Louver','9.5 ft × 6 in, 12 mm',10,louver([181,122,66],18,.25,.3)],
['LV-207','Charcoal black','Louver','9.5 ft × 5 in, 10 mm',12,louver([58,58,62],24,.24,.12)],
['LV-215','Ash grey','Louver','9.5 ft × 6 in, 12 mm',10,louver([150,148,144],30,.2,.25)],
['LV-218','Forest green','Louver','9.5 ft × 5 in, 10 mm',12,louver([52,92,72],36,.16,.06)],
['LV-222','Rosewood','Louver','9.5 ft × 6 in, 12 mm',10,louver([112,42,36],22,.25,.35)],
['MS-101','Statuario white','Marble sheet','8 × 4 ft, 3 mm',5,marble('#f3f2ef','#75767c',6,3.5,'#c9cad0')],
['MS-104','Black gold vein','Marble sheet','8 × 4 ft, 3 mm',5,marble('#1b1a1c','#d2a24c',7,3,'#4a4648')],
['MS-108','Botticino beige','Marble sheet','8 × 4 ft, 3 mm',5,marble('#dcc8a6','#a4804f',9,2,'#f0e2c8')],
['MS-112','Emperador brown','Marble sheet','8 × 4 ft, 3 mm',5,marble('#5a3a2a','#d9c0a4',11,2,'#83583e')],
['GY-301','Plain board','Gypsum','6 × 4 ft, 12.5 mm',2,gyp('#e6e3dc','#d2cec4',x=>{x.lineWidth=3;x.strokeRect(-9,12,318,276)})],
['GY-310','Circle ceiling tile','Gypsum','2 × 2 ft, 8 mm',8,gyp('#f1f0ec','#c0bdb5',x=>{for(let i=0;i<4;i++)for(let j=0;j<4;j++){ring(x,37+i*75,37+j*75,28);ring(x,37+i*75,37+j*75,13)}})],
];
import { racks } from './store.js'
export function samples() {
  const R = racks()
  return SEED.map(([code, name, category, size, pcs, paint], i) => {
    const photo = document.createElement('canvas'); photo.width = photo.height = 300
    paint(photo, photo.getContext('2d', { willReadFrequently: true }), rng(i * 91 + 7))
    const stock = i === 6 ? [] : [[R[i % R.length], 18 + (i * 13) % 37]]
    if (i % 2 === 0 && stock.length && R.length > 1) stock.push([R[(i + 5) % R.length] === stock[0][0] ? R[(i + 1) % R.length] : R[(i + 5) % R.length], 6 + (i * 7) % 20])
    return { code, name, category, size, pcs, rate: [1450, 1600, 1500, 1750, 1550, 1650, 2400, 2650, 2200, 2550, 620, 980][i], photo, stock, sample: true }
  })
}
