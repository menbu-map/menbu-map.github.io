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
      const j=u===near+'?top=1'?o.top:u==='cards/cards.json'?o.cards||{}:/\?photos=1&key=/.test(u)&&o.photos?{photos:o.photos}:null;return j?Promise.resolve({ok:true,status:200,json:async()=>j}):Promise.reject(new Error('offline'))};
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
{const p=a.$('homepop');await zz(700);ok('点の地図は見えるまで札を出さない',p.hidden);const g=a.$('homedots');g.getBoundingClientRect=()=>({left:0,top:0,width:380,height:304});const c=a.q('#homedots circle')[0],ev=(x,y)=>g.dispatchEvent(new a.w.MouseEvent('click',{bubbles:true,clientX:x,clientY:y}));
ev(+c.getAttribute('cx')*2+3,(+c.getAttribute('cy')+5)*2);ok('点の近くを押すと店名の札',!p.hidden&&p.textContent.length>1&&!a.$('home').hidden,p.textContent);const nm=p.textContent;p.click();ok('札を押すと店の詳細',a.$('homeshop').open&&a.$('hsn').textContent===nm,a.$('hsn')?.textContent);a.$('homeshop').close();
ev(2,300);ok('点のない所を押すと地図',a.$('home').hidden);a.w.__home.show();a.$('homemap').click();ok('地図で店を見る',a.$('home').hidden);a.w.__home.show();await zz(260)}
await zz(4900);ok('4.5秒で次へ',a.$('homenum').textContent==='2／8',a.$('homenum').textContent);
a.$('homeplay').click();await zz(4900);ok('一時停止',a.$('homenum').textContent==='2／8');
for(let i=0;i<7;i++){a.$('homenext').click();await zz(260)}ok('最後の次は最初',a.$('homenum').textContent==='1／8'&&a.$('rail').scrollLeft===295);
a.$('homeprev').click();await zz(260);ok('最初の前は最後',a.$('homenum').textContent==='8／8');
a.q('#rail .card')[1].click();ok('カードで詳細',a.$('homeshop').open&&a.$('hsn').textContent==='勝盛軒');
a.$('hswant').click();ok('行きたいが付く',a.$('hswant').getAttribute('aria-pressed')==='true'&&!!JSON.parse(JSON.stringify(a.w.eval('STAMPS.want')))['m:勝盛軒']);
const D=(m,q)=>[...m.$('homeshop').querySelectorAll(q)];
ok('写真なしの店：写真求む・最初の1枚・ひとことを待つ',D(a,'.s-mo .stamp').length===1&&D(a,'.s-hot').length===2&&D(a,'.s-qt.s-only').length===1);
a.$('hst1').click();ok('口コミへ切り替え',a.$('hsp0').hidden&&!a.$('hsp1').hidden);a.$('hst1').dispatchEvent(new a.w.KeyboardEvent('keydown',{key:'ArrowRight'}));ok('矢印キーで写真へ',!a.$('hsp2').hidden);
D(a,'.s-mo .s-ti')[0].click();ok('写真を大きく見る',a.$('homelook').open&&/1／1/.test(a.$('homelook').textContent));a.$('hlx').click();ok('写真を閉じる',!a.$('homelook').open&&a.$('homeshop').open);
D(a,'[data-went]')[0].click();await zz(50);ok('行ったが付き、名前と投稿をすすめる',!!a.w.eval('STAMPS.went')['m:勝盛軒']&&a.$('homeshop').open&&a.$('hswant').hidden&&/お名前を入れる/.test(a.$('hsnud').textContent)&&/＋4/.test(a.$('hsnud').textContent));
D(a,'[data-went]')[1].click();ok('もう一度押すと取り消し',!a.w.eval('STAMPS.went')['m:勝盛軒']&&!a.$('hswant').hidden);D(a,'[data-went]')[0].click();D(a,'#hsnud button')[0].click();await zz(50);ok('名前の入力は地図の店のカードで',a.$('home').hidden&&!a.$('homeshop').open&&!!a.$('detail').querySelector('.nmrow'));ok('ここまでエラーなし',!a.errs.length,a.errs);
{const b0=[...a.$('detail').querySelectorAll('button')].find(b=>b.textContent==='写真と口コミを大きく見る');b0.click();ok('地図の店からも同じ詳細',a.$('homeshop').open&&a.$('hsn').textContent==='勝盛軒');a.$('hsx').click();a.w.eval("window.__openShop({name:'知らない麺屋',lat:43.2,lon:141.2,mi:-1})");ok('記録のない店',a.$('hsn').textContent==='知らない麺屋'&&/まだだれも/.test(a.$('homeshop').textContent)&&!!a.$('homeshop').querySelector('.stamp'));a.$('hsx').click()}
a.$('gohome').click();ok('ホームに戻る',!a.$('home').hidden&&!a.$('gohome').hidden);
for(const b of a.q('#home [data-to],#tabs [data-to]')){const t=b.dataset.to;if(!a.$('home').hidden)b.click();else{a.$('gohome').click();b.click()}await zz(20);const P={openstamp:'stamppanel',openevent:'eventpanel',openpoints:'pointspanel',openshop:'shoppanel',openinfo:'infopanel',aiopen:null}[t];if(t==='map')ok('地図へ',a.$('home').hidden);else ok('入口 '+t,P&&a.$(P)?!a.$(P).hidden:!!a.$(t),P)}
ok('入口でエラーなし',!a.errs.length,a.errs);
a.$('home').hidden&&a.$('gohome').click();a.q('#rail .card')[2].click();ok('麺部の店は町と種類が出る',D(a,'[data-went]').length===2&&D(a,'.s-meta p').length>=2);a.$('hsx').click();ok('閉じる',!a.$('homeshop').open);
a.$('gohome').click();{let hit=0;a.w.document.addEventListener('click',e=>{if(e.target.type==='file')hit++},true);a.q('#rail .card')[6].click();ok('写真求むの店に投稿ボタン',D(a,'.s-hot').length===2&&!!a.$('homeshop').querySelector('.stamp'));D(a,'.s-hot')[0].click();{const f=a.$('detail').textContent;ok('送る前に写真の使い方が出る',f.indexOf('トップのカードにも使う')>0&&f.indexOf('トップのカードにも使う')<f.indexOf('顔が写る写真'))}ok('そのまま写真を選べる',a.$('home').hidden&&hit===1&&!a.errs.length,[hit,a.errs]);a.$('gohome').click();a.q('#rail .card')[5].click();ok('投稿済みの店には出さない',!D(a,'.s-hot').length&&!a.$('homeshop').querySelector('.stamp'));a.$('hsx').click()}
for(const [to,id] of [['openstamp','stamppanel'],['openevent','eventpanel'],['aiopen','aipanel']]){const b=a.w.document.querySelector('#tabs [data-to='+to+']');b.click();await zz(20);ok('タブの色 '+to,!a.$(id).hidden&&b.getAttribute('aria-current')==='page'&&a.q('#tabs [aria-current]').length===1)}
a.$('hometop').click();await zz(20);ok('ホームのタブで窓が閉じて戻る',!a.$('home').hidden&&a.$('aipanel').hidden&&a.$('hometop').getAttribute('aria-current')==='page');
a.w.document.querySelector('#tabs [data-to=map]').click();await zz(20);ok('地図のタブ',a.$('home').hidden&&a.q('#tabs [aria-current]')[0].dataset.to==='map');a.$('gohome').click();
a.$('homefind').click();ok('検索へ',a.$('home').hidden&&a.w.document.activeElement===a.$('q'));
let b=await mk({top:{shops:[]}});ok('記録がないときは今の地図のまま',b.$('home').hidden&&b.$('gohome').hidden&&!b.errs.length,b.errs);
b=await mk({top:null});ok('受け口が古い・止まっているときも地図のまま',b.$('home').hidden&&!b.errs.length,b.errs);
b=await mk({top,cards,hash:'#s=43.06,141.35&n=x'});ok('共有リンクはその店の地図が先',b.$('home').hidden&&!b.$('gohome').hidden);
// Googleの地図が、共有の店を出すより先に来ても、あとに来ても、店のカードが残る（あとに来ると消えて一覧だけになっていた）
{const at='#s=43.07000,141.36000&n='+encodeURIComponent('送られた店'),name=x=>x.$('detail').hidden?'':x.$('detail').querySelector('h3').textContent,gmap=()=>new Proxy({},{get:(t,k)=>k==='getCenter'?()=>({lat:()=>43.07,lng:()=>141.36}):k==='getBounds'?()=>null:k==='getZoom'?()=>14:any()}),
  gm=x=>{x.w.google={maps:new Proxy({},{get:(t,k)=>k==='Map'?function(){return gmap()}:k==='importLibrary'?()=>Promise.reject(new Error('offline')):any()})};x.w.__gmReady()};
 const [late,slow,early,shut,form]=await Promise.all([1,2,3,4,5].map(()=>mk({top,cards,hash:at})));
 early.w.eval('useGoogle("k")');gm(early);await zz(400);ok('地図が先：店のカードが出る',name(early)==='送られた店');
 slow.w.eval('useGoogle("k")');
 await zz(2500);ok('地図を待たずにカードが出る',name(late)==='送られた店'&&name(slow)==='');
 shut.w.eval('closeDetail()');const pf=form.$('detail').querySelector('.photoform');pf.hidden=false;pf.querySelector('input').value='わたし';
 for(const x of [late,shut,form]){x.w.eval('useGoogle("k")');gm(x);}await zz(400);
 ok('地図があと：カードが残る',late.w.eval('M.kind')==='google'&&name(late)==='送られた店'&&late.$('list').hidden,name(late));
 ok('閉じたカードは勝手に開かない',name(shut)==='');ok('入れている途中の名前は消えない',name(form)==='送られた店'&&form.$('detail').querySelector('.photoform input').value==='わたし');
 await zz(3200);ok('地図が来ないときも6秒でカードが出る',name(slow)==='送られた店');gm(slow);await zz(400);ok('そのあと地図が来ても残る',name(slow)==='送られた店');
 late.w.gm_authFailure();await zz(400);ok('地図が使えず元に戻っても残る',late.w.eval('M.kind')!=='google'&&name(late)==='送られた店');
 ok('地図の差し替えでエラーなし',![late,slow,early,shut,form].some(x=>x.errs.length),late.errs);}
b=await mk({top,cards,hash:'#shop'});ok('SHOPのリンクはSHOPが先',b.$('home').hidden&&!b.$('shoppanel').hidden);
b=await mk({top:{shops:[S('m:場所なしの店',2,null,null)]}});b.q('#rail .card')[1].click();ok('場所の分からない店は「行った」を出さない',!D(b,'[data-went]').length&&!b.$('hswant'));D(b,'[data-map]')[0].click();ok('店名で探す',b.$('q').value==='場所なしの店'&&b.$('home').hidden);
b=await mk({top,cards,reduce:true});ok('動きを減らす設定では止まって始まる',b.$('homeplay').getAttribute('aria-label')==='自動で流す');
// 投稿の写真とGoogleの情報（どちらも作り物の返事）
{const own=n=>'https://uvdodybrxmllldazdtbu.supabase.co/storage/v1/object/public/menbu-photos/'+n+'.jpg';let calls=0;
b=await mk({top:{shops:[{...S('p:投稿の店@43.054,141.344',1,43.054,141.344),ph:1}]},ls:{menbu_name:'試し'},photos:[{name:'<i>甲</i>',url:own(1),comment:'<img src=x onerror=1>うまい',created_at:'2026-12-20T00:00:00Z'},{name:'乙',url:own(2),comment:'',created_at:'2026-12-21T00:00:00Z'},{name:'丙',url:'https://evil.example/x.jpg',comment:'だめ',created_at:''}]});
b.w.google={maps:{importLibrary:async()=>({Place:{searchByText:async()=>{calls++;return {places:[{displayName:'投稿の店',formattedAddress:'日本、〒060 札幌市見本町1',location:{lat:()=>43.054,lng:()=>141.344},rating:4.14,userRatingCount:1283,priceLevel:'INEXPENSIVE',googleMapsURI:'https://maps.google.com/?cid=1',regularOpeningHours:{weekdayDescriptions:['月','火','水','木','金','土','日'].map(d=>d+'曜日: 11:00～20:00')},photos:[{getURI:()=>'https://example.com/g.jpg',authorAttributions:[{displayName:'撮影者',uri:'https://example.com/u'}]}],reviews:[1,2,3,4].map(i=>({rating:4,text:'<b>口コミ'+i+'</b>',relativePublishTimeDescription:'1 か月前',authorAttribution:{displayName:'書いた人'+i,uri:'https://example.com/'+i}}))}]}}}})}};b.w.eval('M.kind="google"');
b.q('#rail .card')[1].click();await zz(120);const t=b.$('homeshop').textContent;
ok('投稿の写真だけが出る（よその画像は出さない）',D(b,'#hsown .s-kc').length===2&&!/evil/.test(b.$('homeshop').innerHTML),D(b,'#hsown .s-kc').length);ok('名前とひとことは文字のまま',!b.$('homeshop').querySelector('img[onerror]')&&t.includes('<i>甲</i>'));
ok('投稿があれば写真求むなし',!D(b,'.stamp').length&&!D(b,'.s-hot').length);ok('評価と価格帯',b.$('hsgl').textContent.includes('★ 4.1（1,283件）・￥')&&b.$('hsgl').textContent.includes('Google Maps'),b.$('hsgl').textContent);ok('住所と営業時間',t.includes('札幌市見本町1')&&t.includes('（今日）')&&D(b,'.s-hr li').length===7);
ok('口コミは3件まで、書いた人つき',D(b,'#hsgo .s-kc').length===3&&t.includes('書いた人1')&&!D(b,'#hsgo .s-kc p b').length);ok('Googleの写真に撮影者',t.includes('Google：撮影者'));
D(b,'.s-gr .s-ti:not(.s-add)').at(-1).click();ok('大きく見る：全部で3枚',b.$('homelook').querySelectorAll('.s-vr img').length===3);b.$('hlx').click();
D(b,'[data-went]')[0].click();await zz(80);ok('名前があればその場でポイント',/＋1ポイント/.test(b.$('hsnud').textContent)&&b.posts.some(p=>/"visit"/.test(p)&&/"on":true/.test(p)));b.$('hsx').click();b.q('#rail .card')[1].click();await zz(60);ok('Googleの読み込みは1店1回',calls===1,calls);ok('エラーなし（詳細）',!b.errs.length,b.errs);
b=await mk({top:{shops:[S('p:失敗の店@43.054,141.344',2,43.054,141.344)]}});b.w.google={maps:{importLibrary:async()=>{throw new Error('limit')}}};b.w.eval('M.kind="google"');b.q('#rail .card')[1].click();await zz(80);ok('Googleが読めない日も開ける',/上限に達した/.test(b.$('hsgo').textContent)&&!b.errs.length,b.errs);}
console.log(ng?ng+'件NG':'すべてok');process.exit(ng?1:0);
