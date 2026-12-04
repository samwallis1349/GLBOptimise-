// VectorForge thumbnail (3 Dec 2026, user: "change the vector forge thumbnail to a similar design" - match the
// Alpha Cutout / Line Studio cards: dark navy, a tilted glowing sheet, a hero character, the tool's prop).
//   node scripts/vault-models/vectorforge-thumb.mjs  ->  public/thumbnails/image-to-vector.webp (1024x1024)
// The Brass Knight is split down the middle: pixelated raster on the left, flat vector with an outline and
// bezier anchor points on the right, a pen nib drawing the line.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';

const src = path.resolve('public/vault/brass-knight-idle-pose.webp');
const knight = 'data:image/png;base64,' + (await sharp(src).png().toBuffer()).toString('base64');
const S = 1024;
const PAGE = `<!doctype html><html><body style="margin:0;background:#000"><canvas id="c" width="${S}" height="${S}"></canvas><script>
(async()=>{
const S=1024,c=document.getElementById('c'),x=c.getContext('2d');
const img=new Image();img.src='${knight}';await img.decode();
// background: deep navy with a soft centre glow, faint stars
let g=x.createRadialGradient(512,470,40,512,512,720);g.addColorStop(0,'#1c2a45');g.addColorStop(.55,'#0e1628');g.addColorStop(1,'#060a13');
x.fillStyle=g;x.fillRect(0,0,S,S);
let seed=7;const rnd=()=>((seed=(seed*16807)%2147483647)/2147483647);
for(let i=0;i<70;i++){x.fillStyle='rgba(170,200,255,'+(0.15+rnd()*0.45)+')';const r=rnd()*1.6+0.4;x.beginPath();x.arc(rnd()*S,rnd()*S,r,0,7);x.fill();}
// tilted sheet
x.save();x.translate(512,520);x.rotate(-0.07);
const W=600,H=700;
x.shadowColor='rgba(90,200,255,.55)';x.shadowBlur=40;
x.fillStyle='#101b2e';x.fillRect(-W/2,-H/2,W,H);x.shadowBlur=0;
// left half: pixel grid, right half: fine vector grid
x.save();x.beginPath();x.rect(-W/2,-H/2,W/2,H);x.clip();
for(let yy=-H/2;yy<H/2;yy+=24)for(let xx=-W/2;xx<0;xx+=24){x.fillStyle=((xx+yy)/24)%2?'#17233a':'#132036';x.fillRect(xx,yy,24,24);}
x.restore();
x.save();x.beginPath();x.rect(0,-H/2,W/2,H);x.clip();
x.strokeStyle='rgba(120,190,255,.10)';x.lineWidth=1;
for(let i=-H/2;i<H/2;i+=30){x.beginPath();x.moveTo(0,i);x.lineTo(W/2,i);x.stroke();}
for(let i=0;i<W/2;i+=30){x.beginPath();x.moveTo(i,-H/2);x.lineTo(i,H/2);x.stroke();}
x.restore();
x.strokeStyle='rgba(120,220,255,.85)';x.lineWidth=3;x.strokeRect(-W/2,-H/2,W,H);
x.restore();
// knight
const KW=600,KH=600,kx=512-KW/2,ky=225;
// raster half: pixelate
const px=document.createElement('canvas');px.width=56;px.height=56;const pc=px.getContext('2d');pc.drawImage(img,0,0,56,56);
const full=document.createElement('canvas');full.width=KW;full.height=KH;const fc=full.getContext('2d');
fc.imageSmoothingEnabled=false;fc.drawImage(px,0,0,KW,KH);
// vector half: posterize + outline
const vc=document.createElement('canvas');vc.width=KW;vc.height=KH;const v=vc.getContext('2d');v.drawImage(img,0,0,KW,KH);
const d=v.getImageData(0,0,KW,KH),p=d.data;
const pal=[[48,30,10],[122,82,20],[196,146,42],[246,206,96],[255,240,190],[40,120,130],[100,205,210],[180,245,245]];
for(let i=0;i<p.length;i+=4){if(p[i+3]<128){p[i+3]=0;continue;}p[i+3]=255;let best=0,bd=1e9;for(let k=0;k<pal.length;k++){const q=pal[k];const dd=(p[i]-q[0])**2+(p[i+1]-q[1])**2+(p[i+2]-q[2])**2;if(dd<bd){bd=dd;best=k;}}p[i]=pal[best][0];p[i+1]=pal[best][1];p[i+2]=pal[best][2];}
v.putImageData(d,0,0);
const ol=document.createElement('canvas');ol.width=KW;ol.height=KH;const o=ol.getContext('2d');
for(let a=0;a<16;a++){o.drawImage(vc,Math.cos(a/16*6.283)*5,Math.sin(a/16*6.283)*5);}
o.globalCompositeOperation='source-in';o.fillStyle='#0a1020';o.fillRect(0,0,KW,KH);o.globalCompositeOperation='source-over';o.drawImage(vc,0,0);
// shadow under feet
x.fillStyle='rgba(0,0,0,.45)';x.beginPath();x.ellipse(512,ky+KH-20,170,22,0,0,7);x.fill();
const split=512;
x.save();x.beginPath();x.rect(0,0,split,S);x.clip();x.drawImage(full,kx,ky);x.restore();
x.save();x.beginPath();x.rect(split,0,S-split,S);x.clip();x.shadowColor='rgba(110,220,255,.6)';x.shadowBlur=18;x.drawImage(ol,kx,ky);x.restore();
// anchor points along the right half's outline
const od=o.getImageData(0,0,KW,KH).data;const pts=[];
for(let yy=12;yy<KH;yy+=38){for(let xx=KW-1;xx>KW/2;xx--){if(od[(yy*KW+xx)*4+3]>128){pts.push([kx+xx,ky+yy]);break;}}}
x.strokeStyle='rgba(120,220,255,.8)';x.lineWidth=2;
pts.forEach(([a,b],i)=>{if(i%2)return;x.beginPath();x.moveTo(a-22,b-10);x.lineTo(a+22,b+10);x.stroke();x.fillStyle='#7fe3ff';x.beginPath();x.arc(a-22,b-10,4,0,7);x.arc(a+22,b+10,4,0,7);x.fill();});
pts.forEach(([a,b])=>{x.fillStyle='#ffffff';x.strokeStyle='#29b6f6';x.lineWidth=3;x.fillRect(a-7,b-7,14,14);x.strokeRect(a-7,b-7,14,14);});
// glowing split line
g=x.createLinearGradient(0,150,0,900);g.addColorStop(0,'rgba(120,220,255,0)');g.addColorStop(.5,'rgba(160,235,255,1)');g.addColorStop(1,'rgba(120,220,255,0)');
x.shadowColor='#5fd8ff';x.shadowBlur=24;x.fillStyle=g;x.fillRect(split-3,150,6,750);x.shadowBlur=0;
// pen nib (amber), top right
x.save();x.translate(790,250);x.rotate(0.7);x.shadowColor='rgba(255,170,40,.7)';x.shadowBlur=30;
g=x.createLinearGradient(-40,0,40,0);g.addColorStop(0,'#ffcf5a');g.addColorStop(1,'#e88a12');x.fillStyle=g;
x.beginPath();x.moveTo(0,-95);x.lineTo(46,-15);x.lineTo(24,55);x.lineTo(-24,55);x.lineTo(-46,-15);x.closePath();x.fill();x.shadowBlur=0;
x.fillStyle='#2a1a06';x.beginPath();x.arc(0,-5,10,0,7);x.fill();x.fillRect(-2,-95,4,88);
x.fillStyle='#3a2a14';x.fillRect(-30,55,60,22);x.fillStyle='#ffcf5a';x.fillRect(-30,62,60,4);
x.restore();
// labels
x.font='600 26px system-ui,Segoe UI,sans-serif';x.textAlign='center';
x.fillStyle='rgba(200,215,240,.8)';x.fillText('PNG',360,930);x.fillStyle='#7fe3ff';x.fillText('SVG',664,930);
window.done=c.toDataURL('image/png');
})();
</script></body></html>`;
const b = await chromium.launch();
try {
  const p = await b.newPage({ viewport: { width: S, height: S } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => errs.push(m.text()));
  await p.setContent(PAGE);
  await p.waitForFunction(() => window.done, null, { timeout: 60000 }).catch(() => { throw new Error(errs.join(' / ') || 'render timed out'); });
  const url = await p.evaluate(() => window.done);
  const out = path.resolve('public/thumbnails/image-to-vector.webp');
  await sharp(Buffer.from(url.split(',')[1], 'base64')).webp({ quality: 86 }).toFile(out);
  console.log(out, fs.statSync(out).size);
} finally { await b.close(); }
