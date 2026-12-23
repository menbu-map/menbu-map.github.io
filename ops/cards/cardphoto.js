// 実際の一杯の写真を、流れるカード（720×1080）に合わせて整える。
// するのは切り抜き・明るさ・色の調整と、まわりを地の色へなじませることだけ。具や盛りは足さない・変えない。
// mk(w,h) は canvas を作る関数。opt: x,y=中心のずれ（-1〜1）、zoom=大きさ（0.6〜1.8）
function cardPhoto(img,iw,ih,mk,opt){
  opt=opt||{};
  const W=720,H=1080,CY=430,k=Math.min(1,1600/Math.max(iw,ih)),w=Math.round(iw*k),h=Math.round(ih*k);
  const src=mk(w,h),sx=src.getContext('2d',{willReadFrequently:true});sx.drawImage(img,0,0,w,h);
  const D=sx.getImageData(0,0,w,h),d=D.data,lum=(r,g,b)=>.2126*r+.7152*g+.0722*b;
  // 1. 明るさと色：暗すぎ・色かぶりを半分ほど戻す
  const hist=[0,1,2].map(()=>new Uint32Array(256)),mean=[0,0,0];let n=0;
  for(let i=0;i<d.length;i+=16){for(let c=0;c<3;c++){hist[c][d[i+c]]++;mean[c]+=d[i+c]}n++}
  const pct=(c,p)=>{let s=0;for(let v=0;v<256;v++){s+=hist[c][v];if(s>=n*p)return v}return 255};
  const lo0=Math.min(pct(0,.005),pct(1,.005),pct(2,.005)),hi0=Math.max(pct(0,.995),pct(1,.995),pct(2,.995)),g=(mean[0]+mean[1]+mean[2])/3||1,lut=[0,1,2].map(c=>{
    const a=lo0*.6,b=255-(255-hi0)*.6,wb=1+Math.max(-.06,Math.min(.06,(g/(mean[c]||1)-1)*.12)),t=[];
    const m=lum(mean[0],mean[1],mean[2])/n/255,gm=Math.max(.72,Math.min(1.2,Math.log(.46)/Math.log(Math.max(.05,Math.min(.95,m)))))**.7;
    for(let v=0;v<256;v++){let q=Math.max(0,Math.min(1,(v-a)/(b-a)*wb));q=q**gm;q=q+(q*q*(3-2*q)-q)*.18;t.push(q*255)}return t});
  for(let i=0;i<d.length;i+=4){let r=lut[0][d[i]],G=lut[1][d[i+1]],b=lut[2][d[i+2]];const l=lum(r,G,b),s=1.07;d[i]=l+(r-l)*s;d[i+1]=l+(G-l)*s;d[i+2]=l+(b-l)*s}
  sx.putImageData(D,0,0);
  // 2. 一杯の位置：色が濃く細かいところの重心と広がりを、まん中寄りに見る
  const tw=96,th=Math.max(8,Math.round(96*h/w)),T=mk(tw,th),tx=T.getContext('2d',{willReadFrequently:true});tx.drawImage(src,0,0,tw,th);
  const t=tx.getImageData(0,0,tw,th).data,L=(x,y)=>{const i=(y*tw+x)*4;return lum(t[i],t[i+1],t[i+2])},R=Math.min(tw,th);
  let S=0,mx=0,my=0;const wt=new Float32Array(tw*th);
  for(let y=1;y<th-1;y++)for(let x=1;x<tw-1;x++){const i=(y*tw+x)*4,hi=Math.max(t[i],t[i+1],t[i+2]),lo=Math.min(t[i],t[i+1],t[i+2]);
    const e=Math.abs(L(x+1,y)-L(x-1,y))+Math.abs(L(x,y+1)-L(x,y-1)),dx=(x-tw/2)/R,dy=(y-th/2)/R,v=((hi?(hi-lo)/hi:0)*70+Math.min(e,120)*.7)*Math.exp(-(dx*dx+dy*dy)*3.2);
    wt[y*tw+x]=v;S+=v;mx+=v*x;my+=v*y}
  S=S||1;mx/=S;my/=S;let sd=0;for(let y=0;y<th;y++)for(let x=0;x<tw;x++)sd+=wt[y*tw+x]*((x-mx)**2+(y-my)**2);sd=Math.sqrt(sd/S);
  const span=Math.max(R*.72,Math.min(R*1.15,sd*3.9)),q=w/tw,scale=Math.max(W/(span*q),W/w)*(opt.zoom||1);
  const cx=(mx+.5)*q+(opt.x||0)*w*.35,cy=(my+.5)*q+(opt.y||0)*h*.35;
  const cl=(v,len,full)=>len>=full?Math.max(full-len,Math.min(0,v)):v; // 写真が足りていれば、すき間を作らない
  const x0=cl(W/2-cx*scale,w*scale,W),y0=cl(CY-cy*scale,h*scale,H),x1=x0+w*scale,y1=y0+h*scale;
  // 3. 地の色：一杯のまわりの色から決め、文字が読めるよう明るめか暗めに寄せる
  let a=[0,0,0],c=0;for(let y=0;y<th;y++)for(let x=0;x<tw;x++)if(Math.hypot(x-mx,y-my)>span*.5){const i=(y*tw+x)*4;a[0]+=t[i];a[1]+=t[i+1];a[2]+=t[i+2];c++}
  if(!c){a=[200,190,175];c=1}a=a.map(v=>v/c);const al=lum(...a),dark=al<165,tl=dark?Math.min(al*.55,56):Math.max(al,178);
  const gr=a.map(v=>Math.round(Math.max(0,Math.min(255,tl+(v-al)*(dark?1.15:.8)*Math.min(1.3,tl/(al||1))))));
  const rgba=(p,o)=>`rgba(${p.join(',')},${o})`,sh=(p,f)=>p.map(v=>Math.round(Math.max(0,Math.min(255,v*f))));
  // 4. 重ねる：写真の上下と端を、少しずつ地の色へ消す
  const lay=mk(W,H),lx=lay.getContext('2d');lx.imageSmoothingQuality='high';lx.drawImage(src,x0,y0,w*scale,h*scale);
  lx.globalCompositeOperation='destination-in';
  const fade=(X0,Y0,X1,Y1,st)=>{const f=lx.createLinearGradient(X0,Y0,X1,Y1);st.forEach(([p,o])=>f.addColorStop(Math.max(0,Math.min(1,p)),`rgba(0,0,0,${o})`));lx.fillStyle=f;lx.fillRect(0,0,W,H)};
  const top=Math.max(40,y0),bot=Math.min(900,y1),ease=[[0,0],[.25,.1],[.5,.5],[.75,.9],[1,1]];
  const tl2=y0>0?110:190,bl=y1<900?150:300;
  fade(0,top,0,bot,[...ease.map(([p,o])=>[p*tl2/(bot-top),o]),...ease.map(([p,o])=>[1-p*bl/(bot-top),o]).reverse()]);
  if(x0>0)fade(x0,0,x0+140,0,ease);if(x1<W)fade(x1-140,0,x1,0,ease.map(([p,o])=>[1-p,o]).reverse());
  const out=mk(W,H),ox=out.getContext('2d'),bg=ox.createLinearGradient(0,0,W*.35,H);
  bg.addColorStop(0,rgba(sh(gr,dark?1.18:1.05),1));bg.addColorStop(.5,rgba(gr,1));bg.addColorStop(1,rgba(sh(gr,dark?.72:.9),1));
  ox.fillStyle=bg;ox.fillRect(0,0,W,H);ox.drawImage(lay,0,0);
  return {canvas:out,ground:'#'+gr.map(v=>v.toString(16).padStart(2,'0')).join(''),ink:dark?'#fff':'#141414'};
}
if(typeof module!=='undefined')module.exports=cardPhoto;
