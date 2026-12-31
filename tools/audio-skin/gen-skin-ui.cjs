// Sinh sprite tiếng Phòng Thay Đồ, tự tổng hợp (không dùng mẫu ngoài).
const fs=require('fs');const SR=22050;
const midi=m=>440*Math.pow(2,(m-69)/12);
function buf(d){return new Float32Array(Math.ceil(d*SR));}
function tone(b,t0,f,dur,g,{type='tri',att=0.005,dec=dur,vib=0,bend=0}={}){
  const s0=Math.floor(t0*SR),n=Math.floor(dur*SR);let ph=0;
  for(let i=0;i<n&&s0+i<b.length;i++){const t=i/SR;const ff=f*(1+bend*t/dur)*(1+vib*Math.sin(2*Math.PI*5.5*t));ph+=2*Math.PI*ff/SR;
    let w=type=='sin'?Math.sin(ph):type=='sq'?Math.sign(Math.sin(ph))*0.5:(2/Math.PI)*Math.asin(Math.sin(ph));
    w+=0.3*Math.sin(2*ph)*(type=='bell'?1:0)+(type=='bell'?0.15*Math.sin(3.01*ph):0);
    const env=Math.min(1,t/att)*Math.exp(-4*t/dec);b[s0+i]+=w*env*g;}}
function noise(b,t0,dur,g,lp=0.3){const s0=Math.floor(t0*SR),n=Math.floor(dur*SR);let y=0,prev=0;
  for(let i=0;i<n&&s0+i<b.length;i++){const t=i/SR;const x=Math.random()*2-1;y+=lp*(x-y);const hp=y-prev;prev=y;
    const env=Math.sin(Math.PI*t/dur);b[s0+i]+=hp*env*g;}}
const bell=(b,t,m,g,d=0.6)=>tone(b,t,midi(m),d,g,{type:'bell'});
const S={};
// mở Phòng Thay Đồ: rèm kéo + hai nốt chuông
{const b=buf(0.9);noise(b,0,0.45,1.2,0.25);bell(b,0.2,79,0.35);bell(b,0.32,84,0.3,0.7);S.open=b;}
// lướt thử áo: tiếng vải phất ngắn + nốt gỗ
{const b=buf(0.25);noise(b,0,0.14,1.4,0.5);tone(b,0.04,midi(86),0.12,0.18,{type:'sin'});S.browse=b;}
// mặc: phất áo + hợp âm đi lên
{const b=buf(0.8);noise(b,0,0.2,1.3,0.35);[72,76,79,84].forEach((m,k)=>bell(b,0.08+k*0.06,m,0.25,0.5));S.equip=b;}
// cởi: phất áo + hai nốt đi xuống
{const b=buf(0.6);noise(b,0,0.2,1.1,0.3);bell(b,0.08,79,0.25,0.4);bell(b,0.18,72,0.22,0.45);S.unequip=b;}
// mở skin mới: đoạn nhạc ngắn vui, ngũ cung, trống cơm
{const b=buf(2.2);const mel=[[0,72],[0.14,74],[0.28,76],[0.42,79],[0.62,81],[0.82,79],[1.0,84]];
 mel.forEach(([t,m])=>bell(b,t,m,0.3,t==1.0?1.2:0.4));
 [0,0.28,0.56,0.82,1.0].forEach(t=>tone(b,t,midi(48),0.18,0.35,{type:'sin',bend:-0.4}));
 [60,64,67,72].forEach(m=>tone(b,1.0,midi(m),1.1,0.08,{type:'tri'}));noise(b,0.95,0.4,0.6,0.6);S.unlock=b;}
// ghép sprite, chèn 0.1 s lặng
const order=['open','browse','equip','unequip','unlock'];let total=0;const at={};
for(const k of order){at[k]=+(total/SR).toFixed(3);total+=S[k].length+Math.floor(0.1*SR);}
const out=new Float32Array(total);let p=0;let peak=0;for(const k of order){out.set(S[k],p);p+=S[k].length+Math.floor(0.1*SR);}
for(const v of out)peak=Math.max(peak,Math.abs(v));const norm=0.8/peak;
const data=Buffer.alloc(44+total*2);data.write('RIFF',0);data.writeUInt32LE(36+total*2,4);data.write('WAVE',8);data.write('fmt ',12);
data.writeUInt32LE(16,16);data.writeUInt16LE(1,20);data.writeUInt16LE(1,22);data.writeUInt32LE(SR,24);data.writeUInt32LE(SR*2,28);data.writeUInt16LE(2,32);data.writeUInt16LE(16,34);data.write('data',36);data.writeUInt32LE(total*2,40);
for(let i=0;i<total;i++)data.writeInt16LE(Math.round(Math.max(-1,Math.min(1,out[i]*norm))*32767),44+i*2);
fs.mkdirSync(process.argv[2],{recursive:true});fs.writeFileSync(process.argv[2]+'/skin-ui.wav',data);
console.log(JSON.stringify(Object.fromEntries(order.map(k=>[k,{at:at[k],dur:+(S[k].length/SR).toFixed(3)}]))));
