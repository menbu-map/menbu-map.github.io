// ランキングのプロフィール（profile.js と受け口 menbu-profile）の確認。使い方: JSDOM=<jsdomの場所> node tests/profile.mjs
// 受け口は、作り物のデータベース・LINE・保管場所をつないで、そのまま動かす。外には何も送らない。
import fs from 'fs';import path from 'path';import {fileURLToPath} from 'url';
const root=path.join(path.dirname(fileURLToPath(import.meta.url)),'..'),rd=f=>fs.readFileSync(path.join(root,f),'utf8');
let ng=0;const ok=(n,c,x)=>{console.log(c?'ok':'NG',n,c||x===undefined?'':JSON.stringify(x));if(!c)ng++;},zz=t=>new Promise(r=>setTimeout(r,t));
const SITE='https://menbu-map.github.io',BASE='https://db.test';
// ---- 作り物のまわり ----
const db={menbu_line_links:[],menbu_profiles:[],menbu_points:[],menbu_photos:[]},store=new Map(),err=[];let verifyCalls=0,failDb=false;
const U=c=>'U'+c.repeat(32),tok=(sub,aud='2013338562',good=true)=>'h.'+btoa(JSON.stringify({aud,sub:good?sub:'x'}))+'.'+(good?'good':'bad');
const R=(c,j)=>new Response(j===undefined?null:JSON.stringify(j),{status:c});
async function fake(u,o={}){
  u=String(u);const m=o.method||'GET';
  if(u==='https://api.line.me/oauth2/v2.1/verify'){verifyCalls++;const q=new URLSearchParams(o.body),t=q.get('id_token').split('.'),p=JSON.parse(atob(t[1]));return t[2]==='good'&&p.aud===q.get('client_id')?R(200,{sub:p.sub}):R(400,{});}
  if(u.startsWith(BASE+'/storage/v1/object/')){const k=u.split('/menbu-photos/')[1];if(m==='POST'){store.set(k,o.body);return R(200,{});}if(m==='DELETE'){store.delete(k);return R(200,{});}}
  const x=new URL(u),t=x.pathname.replace('/rest/v1/','');
  if(t==='rpc/menbu_line_link'){const b=JSON.parse(o.body);let l=db.menbu_line_links.find(l=>l.line_key===b.p_key);if(!l)db.menbu_line_links.push(l={line_key:b.p_key,devs:[],names:[],first_seen:new Date().toISOString()});if(b.p_dev&&!l.devs.includes(b.p_dev))l.devs.push(b.p_dev);if(b.p_name&&!l.names.includes(b.p_name))l.names.push(b.p_name);return R(200,null);}
  const T=db[t],hit=r=>[...x.searchParams].every(([k,v])=>['select','order','limit'].includes(k)||(v.startsWith('eq.')?String(r[k])===v.slice(3):v.startsWith('gte.')?r[k]&&r[k]>=v.slice(4):true));
  if(m==='GET')return R(200,T.filter(hit));
  if(failDb)return R(500,{});
  if(m==='POST'){const b=JSON.parse(o.body);if(T.some(r=>r.line_key===b.line_key||r.name_key===b.name_key))return R(409,{});T.push({hidden:false,locked:false,cleared_at:null,reported_at:null,reported_by:null,...b});return R(201);}
  if(m==='PATCH'){T.filter(hit).forEach(r=>Object.assign(r,JSON.parse(o.body)));return R(204);}
}
let serve;const src=rd('ops/menbu-profile.index.ts').replace(/^import .*$/m,'');
const S=new Function('Deno','fetch','console',src+';return {cleanJpeg,shopCount,nameKey}')({env:{get:k=>({SUPABASE_URL:BASE,SUPABASE_SERVICE_ROLE_KEY:'k'.repeat(40)})[k]},serve:f=>serve=f},fake,{error:(...a)=>err.push(a.join(' '))});
const call=async(m,q,b,origin=SITE)=>{const r=await serve(new Request('https://f.test/menbu-profile'+q,{method:m,headers:origin?{origin}:{},body:b?JSON.stringify(b):undefined}));return {s:r.status,j:await r.json()}};
const get=n=>call('GET','?name='+encodeURIComponent(n)).then(r=>r.j),post=b=>call('POST','',b),dev=c=>c.repeat(32);
// 小さなJPEGの形（印の並びだけ本物と同じ）。app1 に撮影場所のつもりの文字を入れる
const seg=(t,a)=>[0xff,t,(a.length+2)>>8,(a.length+2)&255,...a],txt=s=>[...Buffer.from(s)];
const jpg=(o={})=>'data:image/jpeg;base64,'+Buffer.from([0xff,0xd8,...seg(0xe0,txt('JFIF\0aaaaaaaaa')),...seg(0xe1,txt('Exif\0\0GPS-SECRET')),...seg(0xfe,txt('memo-SECRET')),...seg(0xc0,[8,(o.h||900)>>8,(o.h||900)&255,(o.w||720)>>8,(o.w||720)&255,1,1,17,0]),...seg(0xda,[1,1,0,0,63,0]),...Array(o.n||300).fill(o.c||7),0xff,0xd9,...txt('after-SECRET')]).toString('base64');
// ---- 写真の中身 ----
{const b=S.cleanJpeg(jpg()),t=Buffer.from(b).toString('latin1');ok('撮影場所・メモ・後ろに付いたものを落とす',!/SECRET/.test(t)&&/JFIF/.test(t)&&b.at(-1)===0xd9);
ok('大きすぎる・形の違う写真は断る',!S.cleanJpeg(jpg({w:4000}))&&!S.cleanJpeg(jpg({n:320*1024}))&&!S.cleanJpeg('data:image/png;base64,AAAA')&&!S.cleanJpeg('data:image/jpeg;base64,'+btoa('<html>'.repeat(60)))&&!S.cleanJpeg('https://evil.test/a.jpg'));}
ok('店の数：近くの同じ店は1軒',S.shopCount(['m:甲','m:甲','p:乙@43.061,141.354','p:乙@43.062,141.355','p:乙@43.900,141.354'])===3);
// ---- 見る ----
const v=(name,ref)=>({name,source:'visit',ref}),ph=(name,shop_key,shop_name,f)=>({id:1,name,shop_key,shop_name,url:BASE+'/storage/v1/object/public/menbu-photos/'+f});
db.menbu_points.push(v('甲野','m:一'),v('甲野','m:二'),v('KOUNO','m:二'),v('乙田','m:一'));db.menbu_photos.push(ph('甲野','m:三','三の店','a.jpg'),{...ph('甲野','m:四','四','b'),url:'https://evil.test/x.jpg'});
let g=await get('甲野');ok('件数と投稿した写真',g.shops===4&&g.photos===2&&g.shots.length===1&&g.shots[0].shop==='三の店',g);ok('行った店の名前・日付・IDは返さない',!/一|二|m:|line|_at/.test(JSON.stringify(g)),g);
ok('ほかのサイトからは使えない',(await call('GET','?name=x',null,'https://evil.test')).s===403&&(await call('GET','?name=x',null,null)).s===403);
// ---- 本人だけが変えられる ----
const A=U('a'),A2=U('b'),B=U('c'),C=U('d');
ok('トークンなし・偽物・よそのチャネルは断る',(await post({action:'save',name:'甲野',photo:jpg()})).s===401&&(await post({action:'save',name:'甲野',idToken:tok(A,undefined,false)})).s===401&&(await post({action:'save',name:'甲野',idToken:tok(A,'999')})).s===401&&!db.menbu_profiles.length&&!store.size);
let r=await post({action:'save',name:'甲野',dev:dev('1'),idToken:tok(A),answers:['<b>味噌</b>','x'.repeat(99),1,'','','',"多い"],photo:jpg()});
ok('本人は保存できる',r.s===200&&store.size===1&&r.j.photo.includes('/profile/'),r);ok('答えは文字だけ・長さと数をそろえる',r.j.answers.length===6&&!/[<>]/.test(r.j.answers[0])&&r.j.answers[1].length===40,r.j.answers);
ok('IDそのものは残さない',!JSON.stringify(db).includes(A));g=await get('甲 野');ok('書き方が違う名前でも開く',!!g.photo&&g.answers[0].includes('味噌'));
const p1=[...store.keys()][0];ok('ほかの人は同じ名前で書き換えられない',(await post({action:'save',name:'甲野',dev:dev('2'),idToken:tok(B),photo:jpg()})).s===409&&(await post({action:'delete',name:'甲野',dev:dev('2'),idToken:tok(B)})).s===409&&store.has(p1)&&store.size===1);
ok('断ったときは、その名前を相手につながない',!db.menbu_line_links.some(l=>l.names.includes('甲野')&&l.devs.length&&db.menbu_line_links.indexOf(l)>0));
ok('スマホの番号だけ同じでも、名前が違えば別の人',(await post({action:'save',name:'乙田',dev:dev('1'),idToken:tok(C),answers:['塩']})).s===200&&db.menbu_profiles.length===2);
r=await post({action:'save',name:'甲野',dev:dev('1'),idToken:tok(A2,'2013339184'),answers:['醤油']});ok('もう1つの入口でLINEの番号が違っても、同じスマホ・同じ名前なら本人とみなす',r.s===200&&db.menbu_profiles.length===2&&db.menbu_profiles[0].answers[0]==='醤油',r);
ok('写真を送らなければ今の写真のまま',db.menbu_profiles[0].photo===p1&&store.has(p1));
r=await post({action:'save',name:'甲野',dev:dev('1'),idToken:tok(A),answers:['醤油'],photo:jpg({c:9})});ok('差し替えると古い写真を消す',r.s===200&&store.size===1&&!store.has(p1));
failDb=true;const n0=store.size;r=await post({action:'save',name:'甲野',idToken:tok(A),answers:[],photo:jpg()});failDb=false;ok('途中で失敗したら新しい写真も残さない',r.s===502&&store.size===n0);
// 先に名前を使っていた人が優先
db.menbu_line_links.push({line_key:'0'.repeat(24),devs:[],names:['丙山'],first_seen:'2026-12-01'});ok('先にLINEでつないだ人の名前は、ほかの人が作れない',(await post({action:'save',name:'丙山',dev:dev('3'),idToken:tok(B),answers:['x']})).s===409);
// ---- 知らせる ----
ok('LINEで確かめていない人は知らせられない',(await post({action:'report',name:'甲野'})).s===401);r=await post({action:'report',name:'甲野',idToken:tok(B)});g=await get('甲野');ok('1回の知らせで写真と答えが隠れる',r.j.hidden&&g.hidden&&!g.photo&&!g.answers.length&&g.shops===4,g);
ok('ランキングの小さな写真からも消える',!Object.keys((await call('GET','?faces=1')).j.faces).length);r=await post({action:'save',name:'甲野',dev:dev('1'),idToken:tok(A),answers:['入れ直し']});ok('隠れている間に保存しても出ない',r.j.hidden&&!r.j.answers.length&&(await get('甲野')).hidden);
Object.assign(db.menbu_profiles[0],{hidden:false,cleared_at:new Date(Date.now()+5).toISOString()});r=await post({action:'report',name:'甲野',idToken:tok(C)});ok('運営が確かめた内容は、もう隠れない',!r.j.hidden&&!(await get('甲野')).hidden&&!!(await call('GET','?faces=1')).j.faces['甲野']);
db.menbu_profiles[0].locked=true;ok('運営が止めた人は変えられない',(await post({action:'save',name:'甲野',idToken:tok(A)})).s===403);db.menbu_profiles[0].locked=false;db.menbu_profiles[0].edits=20;db.menbu_profiles[0].edit_day=new Date(Date.now()+9*36e5).toISOString().slice(0,10);ok('1日の回数の上限',(await post({action:'save',name:'甲野',idToken:tok(A)})).s===429);db.menbu_profiles[0].edits=0;
r=await post({action:'delete',name:'甲野',idToken:tok(A)});ok('全部外すと写真のファイルも消える',r.s===200&&!store.size&&!(await get('甲野')).photo);
// ---- 画面 ----
const {JSDOM,VirtualConsole}=await import(process.env.JSDOM||'jsdom'),page=rd('index.html').replace(/<script src="https:[^>]*><\/script>/g,'').replace(/<link[^>]*>/g,'').replace(/<script src="home\.js[^>]*><\/script>/,()=>'<script>'+rd('home.js')+'</script>').replace(/<script src="profile\.js[^>]*><\/script>/,()=>'<script>'+rd('profile.js')+'</script>').replace(/<script src="measure\.js[^>]*><\/script>/,'');
const any=()=>new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>0:k==='then'?undefined:k==='getZoom'?()=>14:k==='distanceTo'?()=>0:k==='lat'||k==='lng'?43:any(),apply:()=>any(),construct:()=>any(),set:()=>true});
const OWN='https://uvdodybrxmllldazdtbu.supabase.co/storage/v1/object/public/menbu-photos/';
const pts=[{name:'<i>一番</i>',key:'x',keys:['<i>一番</i>'],points:50},{name:'試しの人',key:'y',keys:['試しの人'],points:9},{name:'Noodle',key:'z',keys:['noodle'],points:2}];
async function mk(o={}){
  const errs=[],posts=[],vc=new VirtualConsole();vc.on('jsdomError',e=>{if(!/Not implemented/.test(e.message))errs.push(e.detail?.stack||e.message)});
  const d=new JSDOM(page,{url:SITE+'/',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
    w.matchMedia=()=>({matches:false,addEventListener(){},addListener(){}});w.IntersectionObserver=class{observe(){}disconnect(){}};w.ResizeObserver=class{observe(){}disconnect(){}};w.L=any();w.scrollTo=()=>{};w.navigator.sendBeacon=()=>true;w.HTMLElement.prototype.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
    w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','')};w.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');this.dispatchEvent(new w.Event('close'))};
    w.HTMLCanvasElement.prototype.getContext=()=>({fillRect(){},drawImage(){}});w.HTMLCanvasElement.prototype.toDataURL=(t,q)=>'data:image/jpeg;base64,'+'A'.repeat(q>.8?500000:1000);
    w.URL.createObjectURL=()=>'blob:x';w.URL.revokeObjectURL=()=>{};w.Image=class{set src(v){this.naturalWidth=4000;this.naturalHeight=3000;setTimeout(()=>this.onload(),5)}};
    w.localStorage.setItem('menbu_seen','1');w.localStorage.setItem('menbu_name','試しの人');
    if(o.liff!==undefined)w.liff={getIDToken:()=>'T',getDecodedIDToken:()=>({exp:Date.now()/1000+o.liff})};
    w.fetch=(u,q)=>{u=String(u);if(q&&q.method==='POST'){const b=JSON.parse(q.body);posts.push(b);const x=o.post?o.post(b):[200,{ok:true,photo:b.photo?OWN+'profile/new.jpg':'',answers:b.answers||[]}];return Promise.resolve({ok:x[0]===200,status:x[0],json:async()=>x[1]})}
      const j=/points=1/.test(u)?{points:pts}:/faces=1/.test(u)?{faces:{'noodle':OWN+'profile/n.jpg'}}:/menbu-profile\?name=/.test(u)?(o.view?o.view(decodeURIComponent(u.split('name=')[1])):null):null;return j?Promise.resolve({ok:true,status:200,json:async()=>j}):Promise.reject(new Error('offline'))};
    w.addEventListener('unhandledrejection',e=>errs.push(String(e.reason)));
  }});await zz(150);const w=d.window,D=w.document,p=D.getElementById('profdlg');
  const row=async i=>{D.querySelectorAll('#pointlist .pkgo')[i].click();await zz(20)},press=async s=>{p.querySelector(s).click();await zz(20)};D.getElementById('openpoints').click();await zz(30);return {w,D,p,errs,posts,row,press};
}
const view=n=>({shops:4,photos:2,shots:[{url:OWN+'a.jpg',shop:'<b>三の店'},{url:'https://evil.test/x.jpg',shop:'悪い'}],photo:n==='試しの人'?'':OWN+'profile/p.jpg',answers:n==='試しの人'?[]:['<img src=x onerror=1>','','味玉'],hidden:false});
let a=await mk({view,liff:3000});ok('ランキングに小さな写真と1文字',a.D.querySelectorAll('#pointlist .pface').length===3&&!!a.D.querySelectorAll('#pointlist .pface')[2].querySelector('img')&&a.D.querySelectorAll('#pointlist .pface')[1].textContent==='試');
await a.row(0);ok('名前を押すと開く',a.p.open&&/50pt/.test(a.p.textContent)&&/1位/.test(a.p.textContent)&&/4軒/.test(a.p.textContent)&&/2枚/.test(a.p.textContent));ok('名前と答えは文字のまま・よその画像は出さない',!a.p.querySelector('img[onerror]')&&!a.p.querySelector('h2 i')&&a.p.querySelectorAll('.rail img').length===1&&!/evil/.test(a.p.innerHTML));ok('答えたものだけ',a.p.querySelectorAll('.qa div').length===2);ok('ほかの人には編集なし・知らせるあり',!a.p.querySelector('[data-edit]')&&!!a.p.querySelector('[data-tell]'));
await a.press('[data-tell]');await a.press('[data-no]');ok('やめられる',!a.posts.some(x=>x.action==='report'));await a.press('[data-tell]');await a.press('[data-yes]');ok('知らせると送る',a.posts.at(-1).action==='report'&&a.posts.at(-1).name==='<i>一番</i>');await a.press('[data-x]');ok('閉じるとランキングに戻る',!a.p.open&&!a.D.getElementById('pointpanel').hidden);
await a.row(1);ok('自分には編集',/写真と質問を入れる/.test(a.p.querySelector('[data-edit]').textContent)&&!a.p.querySelector('[data-tell]'));await a.press('[data-edit]');ok('写真なしなら大きさと外すは出ない',a.p.querySelector('.zoom').hidden&&a.p.querySelector('[data-off]').hidden);
{const f=a.p.querySelector('input[type=file]');Object.defineProperty(f,'files',{value:[{type:'image/heic',size:9e6}],configurable:true});Object.defineProperty(f,'value',{set(){},get(){return ''}});f.dispatchEvent(new a.w.Event('change'));await zz(30);ok('選ぶと位置を合わせられる',!a.p.querySelector('canvas').hidden&&!a.p.querySelector('.zoom').hidden);a.p.querySelectorAll('label.f input')[0].value=' 濃い味噌 ';await a.press('[data-save]');const s=a.posts.at(-1);ok('保存：小さくした写真・答え・番号を送る',s.action==='save'&&s.photo.length<2000&&s.answers[0]==='濃い味噌'&&s.answers.length===6&&/^[0-9a-f]{32}$/.test(s.dev)&&s.idToken==='T');ok('保存後すぐ出る',/濃い味噌/.test(a.p.querySelector('.qa').textContent)&&a.p.querySelector('.pic img').src.endsWith('new.jpg'));}
await a.press('[data-edit]');await a.press('[data-save]');ok('写真に触らなければ写真は送らない',!('photo' in a.posts.at(-1)));await a.press('[data-edit]');await a.press('[data-off]');await a.press('[data-save]');ok('外すと空を送る',a.posts.at(-1).photo===''&&!a.p.querySelector('.pic img'));ok('エラーなし',!a.errs.length,a.errs);
a=await mk({view,liff:3000,post:()=>[409,{error:'taken'}]});await a.row(1);await a.press('[data-edit]');a.p.querySelectorAll('label.f input')[0].value='残る';await a.press('[data-save]');ok('断られたら理由を出し、書いたものは残る',/別のLINEの方/.test(a.p.querySelector('.msg').textContent)&&a.p.querySelectorAll('label.f input')[0].value==='残る'&&!a.p.querySelector('[data-save]').disabled);
a=await mk({view,liff:-10});await a.row(1);ok('期限切れなら、書く前に開き直しを案内',!a.p.querySelector('[data-edit]')&&/開き直して/.test(a.p.textContent));a=await mk({view});await a.row(1);ok('LINEの外では、LINEから開く案内',!!a.p.querySelector('.hint a[href^="https://liff.line.me/"]'));await a.press('[data-x]');await a.row(0);ok('LINEの外では知らせるを出さない',!a.p.querySelector('[data-tell]'));
a=await mk({});await a.row(0);ok('受け口が止まっていても、順位とポイントは出る',/今は読み込めません/.test(a.p.textContent)&&/50pt/.test(a.p.textContent)&&!a.errs.length,a.errs);
console.log(ng?ng+'件NG':'すべてok');process.exit(ng?1:0);
