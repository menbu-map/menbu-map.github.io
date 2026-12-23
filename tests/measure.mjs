// 使われ方の集計（measure.js）の確認。使い方: JSDOM=<jsdomの場所> node tests/measure.mjs
// Googleのタグは読み込まず、タグに渡す中身（dataLayer）だけを調べる。外には何も送らない。
import fs from 'fs';import path from 'path';import {fileURLToPath} from 'url';
const root=path.join(path.dirname(fileURLToPath(import.meta.url)),'..'),rd=f=>fs.readFileSync(path.join(root,f),'utf8');
let ng=0;const ok=(n,c,x)=>{console.log(c?'ok':'NG',n,c||x===undefined?'':JSON.stringify(x));if(!c)ng++;},zz=t=>new Promise(r=>setTimeout(r,t));
const {JSDOM,VirtualConsole}=await import(process.env.JSDOM||'jsdom');
const page=(id)=>rd('index.html').replace(/<script src="https:[^>]*><\/script>/g,'').replace(/<link[^>]*>/g,'').replace(/<script src="home\.js[^>]*><\/script>/,()=>'<script>'+rd('home.js')+'</script>').replace(/<script src="measure\.js[^>]*><\/script>/,()=>'<script>'+rd('measure.js').replace(/var GA_ID="[^"]*"/,'var GA_ID="'+id+'"')+'</script>');
const any=()=>new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>0:k==='then'?undefined:k==='getZoom'?()=>14:k==='distanceTo'?()=>0:k==='lat'||k==='lng'?43:any(),apply:()=>any(),construct:()=>any(),set:()=>true});
async function mk(o={}){
  const errs=[],vc=new VirtualConsole();vc.on('jsdomError',e=>{if(!/Not implemented/.test(e.message))errs.push(e.detail?.stack||e.message)});
  const d=new JSDOM(page(o.id===undefined?'G-TEST':o.id),{url:(o.host||'https://menbu-map.github.io/')+(o.at||''),userAgent:o.ua,runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
    if(o.ua)Object.defineProperty(w.navigator,'userAgent',{value:o.ua});
    w.matchMedia=()=>({matches:false,addEventListener(){},addListener(){}});w.IntersectionObserver=class{observe(){}disconnect(){}};w.ResizeObserver=class{observe(){}disconnect(){}};w.L=any();w.scrollTo=()=>{};
    w.navigator.sendBeacon=()=>true;w.HTMLElement.prototype.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
    w.localStorage.setItem('menbu_name','山田 花子');if(!o.first)w.localStorage.setItem('menbu_seen','1');if(o.ans)w.localStorage.setItem('menbu_ga',o.ans);
    if(o.block)Object.defineProperty(w,'localStorage',{get(){throw new Error('blocked')}});
    if(o.liff)w.liff={ready:new Promise(r=>setTimeout(r,o.liff)),init:()=>Promise.resolve(),isLoggedIn:()=>false};
    w.fetch=()=>Promise.reject(new Error('offline'));w.addEventListener('unhandledrejection',e=>errs.push(String(e.reason)));
  }});
  const w=d.window,$=i=>w.document.getElementById(i);
  const sent=()=>[...(w.dataLayer||[])].map(a=>[...a]),views=()=>sent().filter(a=>a[0]==='event'&&a[1]==='page_view').map(a=>a[2].page_title),evs=()=>sent().filter(a=>a[0]==='event'&&a[1]!=='page_view').map(a=>a[1]);
  const tag=()=>!!w.document.querySelector('script[src*="googletagmanager"]'),press=v=>$('gabar').querySelector('[data-v="'+v+'"]').click();
  return {w,$,errs,sent,views,evs,tag,press};
}
const LINE='Mozilla/5.0 (iPhone) Safari Line/15.0.0 LIFF';
const [a,off,no,dev,rev,other,mini,cur,first,blocked,token,noliff]=await Promise.all([mk({at:'?poll=3#s=43.06123,141.35456&n='+encodeURIComponent('秘密の店')}),mk({id:''}),mk({ans:'0'}),mk({at:'?liff=dev',ans:'1',liff:50,ua:LINE}),mk({at:'?liff=review',ans:'1',liff:50,ua:LINE}),mk({host:'https://example.com/',ans:'1'}),mk({at:'?liff=mini',ans:'1',liff:50,ua:LINE}),mk({ans:'1',liff:50,ua:LINE}),mk({first:1}),mk({block:1}),mk({ans:'1',at:'#access_token=SECRET'}),mk({ans:'1',at:'?liff=mini',ua:LINE})]);
await zz(2600);
ok('答える前は何も読まない・送らない',!a.tag()&&!a.sent().length);ok('答える前はCookieなし',a.w.document.cookie==='');ok('確認の帯が出る',!!a.$('gabar')&&a.$('gabar').querySelectorAll('button').length===2);
a.press('1');await zz(1700);ok('押すと帯が消えて始まる',!a.$('gabar')&&a.tag()&&a.views().length===1,a.views());
a.w.eval('window.__closePanels()');a.$('openevent').click();await zz(500);a.$('openstamp').click();await zz(500);a.$('openpoints').click();await zz(500);a.$('openinfo').click();await zz(500);
ok('開いた画面が順に入る',a.views().slice(-4).join()==='予定,巡礼,ポイント,このマップについて',a.views());ok('画面は押したボタンに二重に入らない',!a.evs().some(e=>['stamps','points','visit'].includes(e)));
a.w.eval('track("search");track("went");track("route")');ok('押したボタンの種類が入る',a.evs().slice(-3).join()==='search,went,route',a.evs());
a.w.eval('track("山田 花子");track("a b")');ok('決まった形の名前だけ通す',a.evs().slice(-1)[0]==='route');
{const all=JSON.stringify(a.sent());ok('名前・店・場所・URLの中身が入らない',!/山田|花子|秘密|43\.06|141\.35|poll=|#s|menbu_dev/.test(all),all);ok('アドレスは画面の名前だけ',a.sent().filter(x=>x[0]==='event').every(x=>/^https:\/\/menbu-map\.github\.io\/[a-z]+$/.test(x[2].page_location)));ok('どの記録にも入口と参照元が付く',a.sent().filter(x=>x[0]==='event').every(x=>x[2].content_group==='ふつうのブラウザ'&&x[2].page_referrer==='https://menbu-map.github.io/'));
const c=a.sent().find(x=>x[0]==='config')[2];ok('広告向けは切る',c.allow_google_signals===false&&c.allow_ad_personalization_signals===false&&c.send_page_view===false);ok('参照元も渡さない',c.page_referrer==='https://menbu-map.github.io/');}
a.w.document.cookie='_ga=GA1.1.1.1; path=/';a.w.document.cookie='_ga_TEST=x; path=/';const n=a.sent().length;ok('変えるボタンが見える',!a.$('gachange').parentNode.hidden&&/使わないに/.test(a.$('gachange').textContent));
a.$('gachange').click();a.w.eval('track("search")');a.$('openevent').click();await zz(500);ok('「使わない」に変えると止まる',a.sent().length===n&&a.w['ga-disable-G-TEST']===true);ok('Cookieも消える',!/_ga/.test(a.w.document.cookie),a.w.document.cookie);
a.$('gachange').click();await zz(300);ok('戻すと再開',a.sent().length>n&&a.w['ga-disable-G-TEST']===false);
ok('測定IDが空なら帯も出ない',!off.$('gabar')&&!off.tag()&&off.$('gachange').parentNode.hidden);
ok('「使わない」の人には出さず送らない',!no.$('gabar')&&!no.tag()&&!no.sent().length&&/使ってよいに/.test(no.$('gachange').textContent));
ok('開発用・審査用・別の場所では数えない',!dev.tag()&&!rev.tag()&&!other.tag());
{const c=x=>x.sent().find(y=>y[0]==='config')[2];ok('公開のミニアプリと今の入口を分ける',c(mini).content_group==='公開のミニアプリ'&&c(mini).campaign_source==='miniapp'&&c(cur).content_group==='LINE（今の入口）'&&c(cur).campaign_source==='line'&&c(a).content_group==='ふつうのブラウザ');}
ok('LINEの処理が終わらないうちは始めない',!noliff.tag());ok('ログインの途中の値があるときは始めない',!token.tag());
ok('はじめての案内の上には出さない',!first.$('gabar'));first.$('wskip').click();await zz(1700);ok('案内を閉じてから出る',!!first.$('gabar'));first.press('0');ok('「使わない」で何も起きない',!first.tag()&&first.w.localStorage.getItem('menbu_ga')==='0');
ok('答えを覚えられないブラウザでは数えない',!blocked.tag()&&!blocked.$('gabar'));
// 失敗しても地図は動く
const x=await mk({ans:'1'});await zz(1700);x.w.dataLayer.push=()=>{throw new Error('boom')};x.w.eval('track("went")');x.$('openevent').click();await zz(500);ok('計測が壊れても画面は開く',!x.$('eventpanel').hidden&&!x.errs.length,x.errs);
ok('エラーなし',![a,off,no,dev,rev,other,mini,cur,first,token,noliff].some(m=>m.errs.length),[a,mini].map(m=>m.errs));
{const p=rd('privacy.html');ok('ポリシーに書いてある',/id="ga"/.test(p)&&/Google LLC/.test(p)&&/partner-sites/.test(p));}
console.log(ng?ng+'件NG':'すべてok');process.exit(ng?1:0);
