// 初開拓の確認。使い方: JSDOM=<jsdomの場所> node tests/hatsu.mjs （受け口は作り物のデータベースと保管場所で動かす。本物には送らない）
import fs from 'fs';import path from 'path';import {fileURLToPath} from 'url';
const root=path.join(path.dirname(fileURLToPath(import.meta.url)),'..'),rd=f=>fs.readFileSync(path.join(root,f),'utf8');
let ng=0;const ok=(n,c,x)=>{console.log(c?'ok':'NG',n,c||x===undefined?'':JSON.stringify(x));if(!c)ng++;},zz=t=>new Promise(r=>setTimeout(r,t));
const OWN='https://uvdodybrxmllldazdtbu.supabase.co/storage/v1/object/public/menbu-photos/';
// ---- 受け口（一覧）：だれが初開拓か ----
const src=rd('ops/menbu-hatsu.index.ts'),fn=n=>{const i=src.indexOf('function '+n+'(');let d=0;for(let k=src.indexOf('{',i);;k++){if(src[k]==='{')d++;if(src[k]==='}'&&!--d)return src.slice(i,k+1);}};
const E=new Function(fn('nameKey')+fn('joinNames')+fn('countFirsts')+/var PHOTO_OWN_RE=.*;/.exec(src)[0]+'return {joinNames,countFirsts}')();
const P=(id,name,shop_key,at,url)=>({id,name,shop_key,created_at:at||'2026-12-20T00:00:00Z',url:url===undefined?OWN+id+'.jpg':url});
{const r=E.countFirsts([P(5,'乙','p:甲店@43.050,141.350'),P(2,'Aoi','p:甲店@43.051,141.351','2026-12-20T16:00:00Z'),P(3,'乙','m:もとから朱'),P(4,'AOI','p:丙店@43.060,141.350'),P(6,'乙','p:甲店@43.900,141.350'),P(7,'葵','p:丁店@43.070,141.350','','https://evil.example/x.jpg'),P(8,'','p:名なし@43.080,141.350'),P(9,'乙','p:壊れた目印')].map(x=>({...x,created_at:x.created_at||'2026-12-21T00:00:00Z'})),E.joinNames([['aoi','葵']]));
const s=n=>r.shops.filter(x=>x.name===n);
ok('番号のいちばん小さい写真の人になる',s('甲店').some(x=>x.who==='Aoi'&&x.key==='p:甲店@43.051,141.351'),r);ok('場所が少しずれた同じ店は1軒',s('甲店').length===2&&s('甲店').find(x=>x.la<43.1).alt.join()==='p:甲店@43.050,141.350');
ok('もとから朱の店・名前なし・壊れた目印は数えない',r.shops.length===4);ok('新しい順',r.shops[0].name==='丁店');ok('日付は日本時間',s('甲店').find(x=>x.la<43.1).day==='2026-12-21');ok('よその画像は出さない',s('丁店')[0].url==='');
ok('大文字小文字・同じLINEの名前は1人、多い順',r.people.length===2&&r.people[0].n===3&&r.people[0].name==='Aoi'&&r.people[0].keys.sort().join()==='aoi,葵',r.people);ok('空でも動く',E.countFirsts([],x=>x).shops.length===0);}
{let H,bad=0;const f=async u=>{u=String(u);if(bad)return new Response('x',{status:500});if(u.includes('menbu_line_links'))return new Response(JSON.stringify([{names:['甲','Kou']}]));return new Response(JSON.stringify([P(1,'甲','p:あ@43.050,141.350'),P(2,'KOU','p:い@43.060,141.350')]))};
const boot=()=>new Function('Deno','fetch',src.replace(/^import .*$/m,''))({env:{get:()=>'https://db.example'},serve:h=>{H=h}},f),go=(o='https://menbu-map.github.io',method='GET')=>H(new Request('https://x.example/',{method,headers:o?{origin:o}:{}}));
boot();let r=await go(),j=await r.json();ok('受け口：一覧を返す（同じLINEの名前は1人）',r.status===200&&j.shops.length===2&&j.people.length===1&&j.people[0].n===2&&r.headers.get('access-control-allow-origin')==='https://menbu-map.github.io',j);
ok('受け口：よそのページ・書き込みは断る',(await go('https://evil.example')).status===403&&(await go('')).status===403&&(await go(undefined,'POST')).status===405&&(await go(undefined,'OPTIONS')).status===204);bad=1;boot();ok('受け口：表が読めないときは502',(await go()).status===502);}
// ---- 受け口（写真）：作り物のデータベースで投稿する ----
{const db=[],pts=[];let id=0,H,slow=0;const jr=(j,s=200)=>new Response(JSON.stringify(j),{status:s});
const f=async(u,q={})=>{u=decodeURIComponent(String(u));const m=q.method||'GET';if(u.includes('/storage/'))return jr({});
 if(u.includes('menbu_points')){pts.push(JSON.parse(q.body));return jr([])}
 if(m==='POST'){const r={...JSON.parse(q.body),id:++id};db.push(r);if(slow)await zz(slow);return jr([r])}
 const lt=/id=lt\.(\d+)/.exec(u);if(lt)return db.fail?jr({},500):jr(db.filter(x=>x.id<+lt[1]).map(x=>({shop_key:x.shop_key})));return jr([])};
const code=rd('ops/menbu-photo.index.ts').replace(/^import .*$/m,'');
new Function('Deno','fetch',code)({env:{get:k=>k==='SUPABASE_URL'?'https://db.example':'k'.repeat(40)},serve:h=>{H=h}},f);
const img='data:image/jpeg;base64,'+Buffer.concat([Buffer.from([255,216,255]),Buffer.alloc(400,1)]).toString('base64');
const post=async(name,shopKey)=>(await H(new Request('https://x.example/',{method:'POST',headers:{origin:'https://menbu-map.github.io','content-type':'application/json'},body:JSON.stringify({name,shopKey,shopName:'店',image:img})}))).json();
let r=await post('A','p:甲@43.050,141.350');ok('黒い印の店の最初は初開拓＋4',r.first&&r.hatsu&&r.points===4,r);r=await post('B','p:甲@43.050,141.350');ok('2枚目は初開拓ではなく＋2',!r.first&&!r.hatsu&&r.points===2,r);
r=await post('B','p:甲@43.051,141.351');ok('目印がずれた同じ店は初開拓にしない',!r.hatsu,r);r=await post('B','m:朱の店');ok('もとから朱の店は最初の1枚の＋4だけ',r.first&&!r.hatsu&&r.points===4,r);
slow=30;const two=await Promise.all([post('C','p:乙@43.060,141.350'),post('D','p:乙@43.060,141.350')]);ok('同時に送っても1人だけ',two.filter(x=>x.hatsu).length===1&&two.filter(x=>x.points===4).length===1,two);
slow=0;db.fail=1;r=await post('E','p:丙@43.070,141.350');ok('確かめられないときは初開拓にしない（写真は残る）',r.ok&&!r.first&&!r.hatsu&&r.points===2,r);ok('点の記録は source が決まりの3つだけ',pts.every(p=>['photo','photofirst'].includes(p.source)));}
// ---- 画面 ----
const {JSDOM,VirtualConsole}=await import(process.env.JSDOM||'jsdom');
let html=rd('index.html').replace(/<script src="https:[^>]*><\/script>/g,'').replace(/<link[^>]*>/g,'');for(const f of['hatsu.js','home.js'])html=html.replace(new RegExp('<script src="'+f.replace('.','\\.')+'[^>]*></script>'),()=>'<script>'+rd(f)+'</script>');html=html.replace(/<script src="measure[^>]*><\/script>/,'');
const near=/API_NEAR="([^"]+)"/.exec(html)[1],photo=/API_PHOTO="([^"]+)"/.exec(html)[1];
const any=()=>new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>0:k==='then'?undefined:k==='getZoom'?()=>14:k==='distanceTo'?()=>0:k==='lat'||k==='lng'?43:any(),apply:()=>any(),construct:()=>any(),set:()=>true});
async function mk(o={}){const errs=[],vc=new VirtualConsole();vc.on('jsdomError',e=>{if(!/Not implemented/.test(e.message))errs.push(e.detail?.stack||e.message)});let photos=o.photos||{};
 const d=new JSDOM(html,{url:'https://menbu-map.github.io/',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){w.matchMedia=()=>({matches:false,addEventListener(){}});w.IntersectionObserver=w.ResizeObserver=class{observe(){}disconnect(){}};w.L=any();w.scrollTo=()=>{};w.navigator.sendBeacon=()=>true;
  w.HTMLElement.prototype.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','')};w.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');this.dispatchEvent(new w.Event('close'))};
  w.localStorage.setItem('menbu_seen','1');if(o.me)w.localStorage.setItem('menbu_name',o.me);
  w.fetch=(u,q)=>{u=String(u);const R=(j,s=200)=>Promise.resolve({ok:s<400,status:s,json:async()=>j});
   if(q&&q.method==='POST'&&u===photo){const b=JSON.parse(q.body);photos[b.shopKey]=[{name:b.name,url:OWN+'n.jpg',created_at:'2026-12-24T00:00:00Z'}];return R(o.posted||{ok:true,points:4,first:true,hatsu:true})}
   if(q&&q.method==='POST')return R({ok:true});if(u===photo)return R({keys:Object.keys(photos)});if(u===near.replace('menbu-ask','menbu-hatsu'))return o.hatsu?R(o.hatsu):R({code:'NOT_FOUND'},404);if(u===near+'?top=1')return R({shops:[{key:'p:載った店@43.050,141.350',alt:[],name:'載った店',la:43.05,lo:141.35,n:1,ph:1}]});if(u==='cards/cards.json')return R({});
   if(u.startsWith(near+'?photos=1&key='))return R({photos:photos[decodeURIComponent(u.split('key=')[1])]||[]});return Promise.reject(new Error('offline'))};w.addEventListener('unhandledrejection',e=>errs.push(String(e.reason)))}});
 await zz(200);const w=d.window;return {w,errs,$:i=>w.document.getElementById(i),q:s=>[...w.document.querySelectorAll(s)]}}
const H1=()=>({shops:[{key:'p:載った店@43.050,141.350',alt:[],name:'載った店',la:43.05,lo:141.35,who:'<b>甲',day:'2026-12-03',url:OWN+'1.jpg'}],people:[{name:'<b>甲',keys:['<b>甲'],n:1}]}),ph=()=>({'p:載った店@43.050,141.350':[{name:'<b>甲',url:OWN+'1.jpg',created_at:'2026-12-03T00:00:00Z'}]});
const open=async(a,n,la,lo)=>{a.w.eval(`openFromStamp(${JSON.stringify(n)},${la},${lo})`);await zz(60)};
let a=await mk({hatsu:H1(),photos:ph(),me:'わたし'});ok('エラーなし',!a.errs.length,a.errs);ok('ホームに軒数',!a.$('homehatsu').hidden&&a.$('hatsun').textContent==='1');
await open(a,'黒い店',43.07,141.36);let t=a.$('detail').textContent;ok('黒い店：まだいません・未開拓・＋4',/初開拓した人は、まだいません/.test(t)&&/未開拓/.test(t)&&/写真を載せて初開拓（＋4ポイント）/.test(t),t);ok('一覧に出ることを送る前に知らせる',/お名前・日付・写真が一覧にも出ます/.test(t));
{const g=a.q('#detail .hgo');ok('黒い店：写真のボタンが大きく、経路や共有より上にある',g.length===1&&g[0].previousElementSibling.className.includes('hline')&&!!(g[0].compareDocumentPosition(a.$('detail').querySelector('.acts'))&4)&&!a.$('detail').querySelector('.dmore').textContent.includes('写真'));g[0].click();await zz(60);ok('押すと、すぐ下に入力欄が開く',g[0].nextElementSibling.className==='photoform'&&!g[0].nextElementSibling.hidden&&a.q('#detail .hgo').length===1);}
await open(a,'載った店',43.05,141.35);t=a.$('detail');ok('載った店：初開拓した人の名前（文字のまま）',/この店を初開拓した人<b>甲2026年12月3日/.test(t.textContent)&&t.querySelectorAll('.hplate').length===1,t.textContent);
await open(a,'載った店',43.052,141.352);ok('場所が少しずれても朱のまま',a.$('detail').querySelector('.tag').textContent==='麺部の投稿あり'&&a.q('#detail .hplate').length===1);
await open(a,a.w.eval('MENBU[0][0]'),43.062504,141.353851);ok('もとから朱の店には出さない',!/初開拓/.test(a.$('detail').textContent));
// 投稿 → お祝い → 地図 → 一覧
await open(a,'黒い店',43.07,141.36);a.w.eval(`(function(){var R=window.Image;window.Image=function(){var o={};Object.defineProperty(o,"src",{set:function(){o.naturalWidth=10;o.naturalHeight=10;setTimeout(o.onload,0)}});return o};URL.createObjectURL=function(){return "x"};URL.revokeObjectURL=function(){};HTMLCanvasElement.prototype.getContext=function(){return {drawImage:function(){}}};HTMLCanvasElement.prototype.toDataURL=function(){return "data:image/jpeg;base64,AAAA"}})()`);
{const f=a.$('detail').querySelector('input[type=file]');Object.defineProperty(f,'files',{value:[{}]});f.dispatchEvent(new a.w.Event('change'));await zz(40);const go=[...a.q('#detail .photoform button')].find(b=>b.textContent==='送る');ok('送れる',!go.disabled);go.click();await zz(80);}
{const m=a.$('detail').querySelector('.dmore');ok('載せたあとは小さい並びに戻る',!a.q('#detail .hgo').length&&/リンクをコピー📷 写真を投稿（＋2ポイント）情報がちがう/.test(m.textContent),m.textContent);}
const W=a.$('hatsuwin');ok('お祝いの画面',W.open&&/初開拓！/.test(W.textContent)&&/黒い店/.test(W.textContent)&&/あなたの初開拓1軒/.test(W.textContent)&&/＋4/.test(W.textContent),W.textContent);ok('載せた写真とはんこ',W.querySelector('.f').src.startsWith('data:image/jpeg')&&!!W.querySelector('.st'));
{const h=decodeURIComponent(W.querySelector('a').href);ok('LINEの文面に店名とリンク',h.startsWith('https://line.me/R/share?text=')&&/「黒い店」を初開拓/.test(h)&&/#s=43\.07000,141\.36000/.test(h),h);}
[...W.querySelectorAll('button')].pop().click();await zz(20);ok('閉じて地図へ、朱がにじむ',!W.open&&a.$('detail').hidden&&a.q('.hink').length===1);ok('ホームの軒数が増える',a.$('hatsun').textContent==='2');ok('黒い印が朱になる',a.w.eval('explored({name:"黒い店",lat:43.07,lon:141.36,mi:-1})'));
a.$('openhatsu').click();await zz(40);ok('一覧：自分に色、軒数、最近の先頭',!a.$('hatsupanel').hidden&&a.q('#hatsurank li').length===2&&a.q('#hatsurank .me b')[0].textContent==='わたし'&&/あなたの初開拓：1軒/.test(a.$('hatsumine').textContent)&&/黒い店/.test(a.$('hatsunew').firstChild.textContent));ok('名前は文字のまま',a.$('hatsurank').textContent.includes('<b>甲'));
a.q('#hatsunew button')[1].click();await zz(60);ok('一覧から店のカードへ',a.$('hatsupanel').hidden&&a.$('home').hidden&&/載った店/.test(a.$('detail').textContent));ok('通してエラーなし',!a.errs.length,a.errs);
// ホームの店の詳細
a.w.eval('__openShop({name:"別の黒い店",lat:43.08,lon:141.36,mi:-1})');await zz(40);ok('詳細：黒い店の案内',/初開拓した人は、まだいません/.test(a.$('homeshop').textContent));a.$('hsx').click();a.w.eval('__openShop({name:"載った店",lat:43.05,lon:141.35,mi:-1})');await zz(60);ok('詳細：初開拓した人',a.q('#homeshop .hplate').length===1);
// 初開拓でない投稿・受け口が古いとき
a=await mk({hatsu:H1(),posted:{ok:true,points:2,first:false,hatsu:false}});a.w.eval('__hatsu');ok('まだ名前を入れていない人の一覧',(a.$('openhatsu').click(),await zz(40),a.$('hatsumine').textContent===''&&a.q('#hatsurank .me').length===0));
a=await mk({photos:ph()});ok('受け口が古いときはホームに出さない',a.$('homehatsu').hidden&&!a.errs.length,a.errs);await open(a,'載った店',43.05,141.35);ok('店のカードは今までどおり',!a.q('#detail .hplate').length&&/麺部の投稿あり/.test(a.$('detail').textContent));a.$('openhatsu').click();await zz(40);ok('一覧は読み込めなかったと出す',/読み込めませんでした/.test(a.$('hatsunone').textContent));
// 言葉と断り書き
const all=rd('hatsu.js').replace(/\/\/.*/g,'')+html.split('<script>')[0];ok('割引・クーポンと読める言葉がない',!/クーポン|割引|無料サービス/.test(all));ok('ポリシーとデータの扱いに書いてある',/「初開拓」として、お名前、日付、店の名前、写真/.test(rd('privacy.html'))&&/「初開拓」として、お名前・日付・店の名前・写真/.test(html));ok('集計の画面名に入っている',/hatsupanel/.test(rd('measure.js'))&&/hatsuwin/.test(rd('measure.js')));
console.log(ng?ng+'件NG':'すべてok');process.exit(ng?1:0);
