// トップ（流れるカード）の確認。使い方: jsdom を入れたフォルダで NODE_PATH を通すか、JSDOM=<jsdomの場所> node tests/home.mjs
import fs from 'fs';import path from 'path';import {createRequire} from 'module';import {fileURLToPath} from 'url';
const root=path.join(path.dirname(fileURLToPath(import.meta.url)),'..'),rd=f=>fs.readFileSync(path.join(root,f),'utf8');
let ng=0;const ok=(n,c,x)=>{console.log(c?'ok':'NG',n,c?'':x===undefined?'':JSON.stringify(x));if(!c)ng++;},zz=t=>new Promise(r=>setTimeout(r,t));
// ---- 受け口：人数の数え方 ----
const src=rd('ops/menbu-ask.index.ts'),fn=n=>{const i=src.indexOf('function '+n+'(');let d=0,j=src.indexOf('{',i);for(let k=j;;k++){if(src[k]==='{')d++;if(src[k]==='}'&&!--d)return src.slice(i,k+1);}};
const E=new Function(fn('nameKey')+fn('joinNames')+fn('countShops')+'return {nameKey,joinNames,countShops}')();
const T='2026-12-2',v=(name,ref,d)=>({name,ref,created_at:T+d+'T00:00:00Z'}),p=(name,shop_key,d)=>({name,shop_key,created_at:T+d+'T00:00:00Z'});
const res=E.countShops([v('A','m:甲',0),v('a','m:甲',1),v('B','m:甲',1),v('C','p:乙@43.061,141.354',2),v('D','p:乙@43.062,141.355',3),v('B','p:乙@43.900,141.354',1),v('','m:丙',1),v('E','m:丁',1)],[p('B','m:甲',3),p('Bee','m:丁',2)],E.joinNames([['b','bee']]));
const by=k=>res.find(x=>x.key===k);
ok('大文字小文字の違いは同じ人',by('m:甲').n===2,by('m:甲'));ok('写真だけの人も数える',by('m:丁').n===2);
ok('写真の有無を返す',by('m:甲').ph===1&&by('p:乙@43.061,141.354').ph===0);ok('近くの同じ店は1軒',by('p:乙@43.061,141.354').n===2&&by('p:乙@43.061,141.354').alt.length===1);ok('遠い同名の店は別',by('p:乙@43.900,141.354').n===1);
ok('名前なしは数えない',!by('m:丙'));ok('多い順',res.every((x,i)=>!i||res[i-1].n>=x.n));ok('名前を返さない',!/"(who|A|Bee)"/.test(JSON.stringify(res)));
ok('LINEでつながった名前は1人',E.countShops([v('B','m:甲',1),v('Bee','m:甲',1)],[],E.joinNames([['b','bee']]))[0].n===1);
// ---- 画面 ----
const {JSDOM,VirtualConsole}=await import(process.env.JSDOM||'jsdom');
const html=rd('index.html').replace(/<script src="https:[^>]*><\/script>/g,'').replace(/<link[^>]*>/g,'').replace(/<script src="home\.js[^>]*><\/script>/,()=>'<script>'+rd('home.js')+'</script>');
const near=/API_NEAR="([^"]+)"/.exec(html)[1];
const any=()=>new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>0:k==='then'?undefined:k==='getZoom'?()=>14:k==='distanceTo'?()=>0:k==='lat'||k==='lng'?43:any(),apply:()=>any(),construct:()=>any(),set:()=>true});
async function mk(o={}){
  const errs=[],posts=[],vc=new VirtualConsole();vc.on('jsdomError',e=>{if(!/Not implemented/.test(e.message))errs.push(e.detail?.stack||e.message)});
  const d=new JSDOM(html,{url:'https://menbu-map.github.io/'+(o.hash||''),runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
    w.matchMedia=()=>({matches:!!o.reduce,addEventListener(){},addListener(){}});w.IntersectionObserver=class{observe(){}disconnect(){}};w.ResizeObserver=class{observe(){}disconnect(){}};w.L=any();w.scrollTo=()=>{};
    w.navigator.sendBeacon=(u,b)=>(posts.push(b),true);
    w.HTMLElement.prototype.scrollTo=function(q){this.scrollLeft=q.left||0;setTimeout(()=>this.dispatchEvent(new w.Event('scroll')),5)};w.HTMLElement.prototype.scrollIntoView=()=>{};
    Object.defineProperty(w.HTMLElement.prototype,'offsetLeft',{get(){return this.parentElement?[...this.parentElement.children].indexOf(this)*295+16:0}});
    w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','')};w.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');this.dispatchEvent(new w.Event('close'))};
    w.localStorage.setItem('menbu-seen','1');if(o.ls)Object.entries(o.ls).forEach(e=>w.localStorage.setItem(...e));
    w.fetch=(u,q)=>{u=String(u);if(q&&q.method==='POST'){posts.push(q.body);return Promise.resolve({ok:true,status:200,json:async()=>({ok:true})})}
      const j=u===near+'?top=1'?o.top:u==='cards/cards.json'?o.cards||{}:null;return j?Promise.resolve({ok:true,status:200,json:async()=>j}):Promise.reject(new Error('offline'))};
    w.addEventListener('unhandledrejection',e=>errs.push(String(e.reason)));
  }});await zz(250);const w=d.window;return {w,errs,posts,$:i=>w.document.getElementById(i),q:s=>[...w.document.querySelectorAll(s)],d}}
const S=(key,n,la,lo,day)=>({key,alt:[],name:key.replace(/^[mp]:/,'').replace(/@.*/,''),la,lo,n,day});
const menbu=/var MENBU = \[\s*\["([^"]+)"/.exec(html)[1];
const top={shops:[S('p:勝盛軒@43.060,141.350',2,43.06,141.35),S('m:'+menbu,2,null,null),S('p:写真あり1@43.050,141.340',1,43.05,141.34),S('p:写真なし@43.051,141.341',1,43.051,141.341),{...S('p:投稿だけ@43.054,141.344',1,43.054,141.344),ph:1},S('p:写真あり@43.052,141.342',1,43.052,141.342),S('p:<b>x@43.053,141.343',1,43.053,141.343),S('m:場所なしの店',1,null,null)]};
const cards={'p:写真あり1@43.050,141.340':{img:'cards/a.webp',g:'#112233',i:'#fff'},'p:写真あり@43.052,141.342':{img:'cards/b.webp',g:'red;x:y',i:'#fff'}};
let a=await mk({top,cards});const names=()=>a.q('#rail .card').slice(1,-2).map(c=>c.querySelector('strong').textContent);
ok('エラーなし',!a.errs.length,a.errs);ok('最初にホームが出る',!a.$('home').hidden);
ok('並びは人数→写真あり→新しい順',names().join()===['勝盛軒',menbu,'写真あり1','写真あり','投稿だけ','写真なし','<b>x','場所なしの店'].join(),names());
ok('写しのカードが前1・後ろ2',a.q('#rail .card').length===11&&a.q('#rail [aria-hidden]').length===3);
{const c=a.q('#rail .card'),st=i=>[!!c[i].querySelector('.im'),!!c[i].querySelector('.stamp')].join();ok('写真なしはイメージと写真求む',st(1)==='true,true');ok('加工した写真の店は印なし',st(3)==='false,false');ok('投稿だけの店はイメージのみ',st(5)==='true,false');ok('絵がある',c.every(x=>{const s=x.querySelector('img').getAttribute('src');return /cards\/[ab]\.webp/.test(s)||fs.existsSync(path.join(root,s))}));ok('同じ絵が続かない',c.slice(1,-3).every((x,i)=>x.querySelector('img').src!==c[i+2].querySelector('img').src))}
ok('色に変な値を入れさせない',a.q('#rail .card')[4].getAttribute('style').startsWith('--g:#d9d0c0'));
ok('点の数',a.q('#homedots circle').length===7,a.q('#homedots circle').length);ok('番号',a.$('homenum').textContent==='1／8',a.$('homenum').textContent);
await zz(4900);ok('4.5秒で次へ',a.$('homenum').textContent==='2／8',a.$('homenum').textContent);
a.$('homeplay').click();await zz(4900);ok('一時停止',a.$('homenum').textContent==='2／8');
for(let i=0;i<7;i++){a.$('homenext').click();await zz(260)}ok('最後の次は最初',a.$('homenum').textContent==='1／8'&&a.$('rail').scrollLeft===295);
a.$('homeprev').click();await zz(260);ok('最初の前は最後',a.$('homenum').textContent==='8／8');
a.q('#rail .card')[1].click();ok('カードで詳細',a.$('homeshop').open&&a.$('hsn').textContent==='勝盛軒');
a.$('hswant').click();ok('行きたいが付く',a.$('hswant').getAttribute('aria-pressed')==='true'&&!!JSON.parse(JSON.stringify(a.w.eval('STAMPS.want')))['m:勝盛軒']);
a.$('hswent').click();await zz(50);ok('行ったが付き、地図の店へ',!!a.w.eval('STAMPS.went')['m:勝盛軒']&&a.$('home').hidden&&!a.$('homeshop').open);ok('ここまでエラーなし',!a.errs.length,a.errs);
a.$('gohome').click();ok('ホームに戻る',!a.$('home').hidden&&!a.$('gohome').hidden);
for(const b of a.q('#home [data-to]')){const t=b.dataset.to;if(!a.$('home').hidden)b.click();else{a.$('gohome').click();b.click()}await zz(20);const P={openstamp:'stamppanel',openevent:'eventpanel',openpoints:'pointspanel',openshop:'shoppanel',openinfo:'infopanel',aiopen:null}[t];if(t==='map')ok('地図へ',a.$('home').hidden);else ok('入口 '+t,P&&a.$(P)?!a.$(P).hidden:!!a.$(t),P)}
ok('入口でエラーなし',!a.errs.length,a.errs);
a.$('home').hidden&&a.$('gohome').click();a.q('#rail .card')[2].click();ok('麺部の店は町と種類が出る',a.$('hsmore')!=null&&a.$('hswent')!=null);a.$('hsx').click();ok('閉じる',!a.$('homeshop').open);
a.$('gohome').click();{let hit=0;a.w.document.addEventListener('click',e=>{if(e.target.type==='file')hit++},true);a.q('#rail .card')[6].click();ok('写真求むの店に投稿ボタン',!!a.$('hsphoto')&&!!a.$('homeshop').querySelector('.stamp'));a.$('hsphoto').click();{const f=a.$('detail').textContent;ok('送る前に写真の使い方が出る',f.indexOf('トップのカードにも使う')>0&&f.indexOf('トップのカードにも使う')<f.indexOf('顔が写る写真'))}ok('そのまま写真を選べる',a.$('home').hidden&&hit===1&&!a.errs.length,[hit,a.errs]);a.$('gohome').click();a.q('#rail .card')[5].click();ok('投稿済みの店には出さない',!a.$('hsphoto')&&!a.$('homeshop').querySelector('.stamp'));a.$('hsx').click()}
a.$('homefind').click();ok('検索へ',a.$('home').hidden&&a.w.document.activeElement===a.$('q'));
let b=await mk({top:{shops:[]}});ok('記録がないときは今の地図のまま',b.$('home').hidden&&b.$('gohome').hidden&&!b.errs.length,b.errs);
b=await mk({top:null});ok('受け口が古い・止まっているときも地図のまま',b.$('home').hidden&&!b.errs.length,b.errs);
b=await mk({top,cards,hash:'#s=43.06,141.35&n=x'});ok('共有リンクはその店の地図が先',b.$('home').hidden&&!b.$('gohome').hidden);
b=await mk({top,cards,hash:'#shop'});ok('SHOPのリンクはSHOPが先',b.$('home').hidden&&!b.$('shoppanel').hidden);
b=await mk({top:{shops:[S('m:場所なしの店',2,null,null)]}});b.q('#rail .card')[1].click();ok('場所の分からない店は「行った」を出さない',!b.$('hswent'));b.$('hsmore').click();ok('店名で探す',b.$('q').value==='場所なしの店'&&b.$('home').hidden);
b=await mk({top,cards,reduce:true});ok('動きを減らす設定では止まって始まる',b.$('homeplay').getAttribute('aria-label')==='自動で流す');
console.log(ng?ng+'件NG':'すべてok');process.exit(ng?1:0);
