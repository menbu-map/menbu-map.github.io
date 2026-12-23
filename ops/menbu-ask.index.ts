// @ts-nocheck
// 麺部AI：質問から場所と食べたい麺を読み取り、ホットペッパーの店と麺部の店から選んで答える。
// 鍵はこのプロジェクトに登録済みのものを実行時に読むだけで、コードには書かない。
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// 店の一覧は表 menbu_shops から読む（LINEの取り込みで増える）
var MENBU = [], SEEDS = [], AREA = {}, KEYS = [], loadedAt = 0;
function norm(s){
  return String(s||"").normalize("NFKC").toLowerCase().replace(/[\s　・･\-‐－―ー'’.．,，()（）「」]/g,"");
}
var PRE = ["らーめん専門店","らーめん小屋","鶏白湯ラーメン","仙台中華そば銘店","手打ち蕎麦","手打ちそば","ラーメン","らーめん","らぁめん","らぁ麺","中華そば","支那そば","そば処","つけ麺","つけめん","麺style","麺屋","麺や","麵や","麺処","麺","レストラン"].map(norm);
var SUF = ["ラーメン","らーめん","そば","蕎麦","うどん","食堂"].map(norm);
function cores(n){
  var out=[n], p=n, i;
  for(i=0;i<PRE.length;i++){ if(p.indexOf(PRE[i])===0 && p.length>PRE[i].length){ p=p.slice(PRE[i].length); break; } }
  out.push(p);
  var q=p.replace(/(総本店|本店)$/,"")||p;
  out.push(q);
  if(/店$/.test(p)){ for(var k=2;k<=8;k++){ if(p.length>k+1){ out.push(p.slice(0,p.length-k-1)); } } }
  for(i=0;i<SUF.length;i++){
    var s=SUF[i];
    if(q.length>s.length && q.lastIndexOf(s)===q.length-s.length){ out.push(q.slice(0,q.length-s.length)); }
    if(n.length>s.length && n.lastIndexOf(s)===n.length-s.length){ out.push(n.slice(0,n.length-s.length)); }
  }
  return out;
}
function inHokkaido(lat,lon){ return lat>41.3 && lat<45.6 && lon>139.3 && lon<145.9; }
function matchMenbu(name,lat,lon){
  var n=norm(name), cs=cores(n), h=inHokkaido(lat,lon), i, j;
  for(i=0;i<MENBU.length;i++){
    if((MENBU[i][4]==="h")!==h){ continue; }
    for(j=0;j<KEYS[i].length;j++){
      var k=KEYS[i][j];
      if(MENBU[i][3] ? cs.indexOf(k)>=0 : n.indexOf(k)>=0){ return i; }
    }
  }
  return -1;
}
function dist(a,b,c,d){
  var R=6371000, r=Math.PI/180, x=(c-a)*r, y=(d-b)*r;
  var h=Math.sin(x/2)*Math.sin(x/2)+Math.cos(a*r)*Math.cos(c*r)*Math.sin(y/2)*Math.sin(y/2);
  return 2*R*Math.asin(Math.sqrt(h));
}


var SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
var SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
var ANTHROPIC_KEY = Deno.env.get("ANTHROPIC_API_KEY") ?? "";
var OPENAI_KEY = Deno.env.get("OPENAI_API_KEY") ?? "";
var DAILY_CAP = 600;
var GMAPS_DAY_CAP = 300;
var GPLACES_DAY_CAP = 150; // Googleの近くの店検索（Nearby Search Pro。月5,000回まで無料）は1日150回まで
// GOOGLE_MAPS_BROWSER_KEY はブラウザ用の鍵（menbu-map.github.io からだけ使えるように制限して登録する）。ページに渡す前提の公開用の鍵で、ほかの鍵とは分ける
var ORIGIN_RE = /^https:\/\/menbu-map\.github\.io$/i;

function cors(origin){
  return {"access-control-allow-origin":origin&&ORIGIN_RE.test(origin)?origin:"https://menbu-map.github.io","vary":"Origin","access-control-allow-headers":"authorization, x-client-info, apikey, content-type","access-control-allow-methods":"GET, POST, OPTIONS","content-type":"application/json; charset=utf-8","cache-control":"no-store"};
}
function reply(origin,code,obj){ return new Response(JSON.stringify(obj),{status:code,headers:cors(origin)}); }
function rest(path,init){
  init=init||{}; init.headers=Object.assign({apikey:SERVICE_KEY,Authorization:"Bearer "+SERVICE_KEY,"content-type":"application/json"},init.headers||{});
  return fetch(SUPABASE_URL+"/rest/v1/"+path,init);
}
async function loadShops(){
  if(MENBU.length&&Date.now()-loadedAt<300000){ return; }
  var r=await rest("menbu_shops?select=idx,name,note,keys,exact,region,lat,lon,area&order=idx.asc");
  if(!r.ok){ return; }
  var rows=await r.json(); if(!Array.isArray(rows)||!rows.length){ return; }
  var m=[], s=[], ar={};
  rows.forEach(function(x,i){
    m.push([x.name,x.note||"",x.keys||[],x.exact?1:0,x.region||"h"]);
    if(x.lat!=null&&x.lon!=null){ s.push([i,x.lat,x.lon]); ar[i]=x.area||""; }
  });
  MENBU=m; SEEDS=s; AREA=ar; KEYS=m.map(function(v){ return v[2].map(norm); }); loadedAt=Date.now();
}
async function hotpepperKey(){
  var r=await rest("rpc/meal_map_provider_credentials_v1",{method:"POST",body:JSON.stringify({p_provider:"hotpepper"})});
  if(!r.ok){ return ""; }
  var j=await r.json(); return (j&&j.api_key)||"";
}
// 回数の制限：同じ相手は1日80回（約40問）、全体は1日600回まで。相手の識別は接続元を伏せ字にしたもの
var IP_CAP = 80;
async function clientKey(req){
  var ip=req.headers.get("cf-connecting-ip")||req.headers.get("x-real-ip")||String(req.headers.get("x-forwarded-for")||"").split(",").pop().trim()||"unknown";
  var buf=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(ip+"|"+SERVICE_KEY.slice(-16)));
  return Array.from(new Uint8Array(buf)).slice(0,12).map(function(b){ return b.toString(16).padStart(2,"0"); }).join("");
}
async function devKey(d){
  var buf=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("dev|"+d+"|"+SERVICE_KEY.slice(-16)));
  return Array.from(new Uint8Array(buf)).slice(0,12).map(function(b){ return b.toString(16).padStart(2,"0"); }).join("");
}
// LINEミニアプリのIDトークンをLINEに確かめ、利用者のID（sub）を元に戻せない値にしてから残す。
// IDそのもの・トークンは保存しない。ページから来たIDは信じず、必ずLINEの確認を通す。
var LINE_CHANNEL_ID = Deno.env.get("LINE_CHANNEL_ID") ?? "2013339182";
// グループで使っている今の入口（LINEログインのチャネル）。ここで openid を足すと、IDトークンが出るようになる
var LINE_LOGIN_CHANNEL_ID = Deno.env.get("LINE_LOGIN_CHANNEL_ID") ?? "2013338562";
// ミニアプリは段階ごとにチャネルが別（開発2013339182・審査2013339183・公開2013339184）。審査用と公開用のトークンも受ける
var LINE_MINI_CHANNEL_IDS = (Deno.env.get("LINE_MINI_CHANNEL_IDS") ?? "2013339183,2013339184").split(",").map(function(x){ return x.trim(); }).filter(Boolean);
async function lineKey(sub){
  var buf=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("line|"+sub+"|"+SERVICE_KEY.slice(-16)));
  return Array.from(new Uint8Array(buf)).slice(0,12).map(function(b){ return b.toString(16).padStart(2,"0"); }).join("");
}
async function lineLink(req,origin,body){
  var tok=String((body&&body.idToken)||"");
  if(!tok||tok.length>4096){ return reply(origin,400,{error:"bad"}); }
  // ミニアプリと今の入口のどちらのトークンも受ける。どちらのチャネルで出たものかはLINEが確かめる
  var v=null, ids=[LINE_CHANNEL_ID].concat(LINE_MINI_CHANNEL_IDS,[LINE_LOGIN_CHANNEL_ID]);
  for(var ci=0;ci<ids.length&&!v;ci++){
    var vr=await fetch("https://api.line.me/oauth2/v2.1/verify",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({id_token:tok,client_id:ids[ci]}).toString()});
    if(vr.ok){ v=await vr.json(); }
  }
  if(!v){ return reply(origin,401,{error:"token"}); }
  var sub=String((v&&v.sub)||"");
  if(!/^U[0-9a-f]{32}$/.test(sub)){ return reply(origin,401,{error:"token"}); }
  var d=String((body&&body.dev)||"");
  var dk=/^[0-9a-f]{32}$/.test(d)?await devKey(d):null;
  var name=String((body&&body.name)||"").trim().slice(0,20)||null;
  var r=await rest("rpc/menbu_line_link",{method:"POST",body:JSON.stringify({p_key:await lineKey(sub),p_dev:dk,p_name:name})});
  if(!r.ok){ return reply(origin,502,{error:"upstream"}); }
  return reply(origin,200,{linked:true});
}
async function underCap(req){
  var r=await rest("rpc/menbu_ai_hit",{method:"POST",body:JSON.stringify({p_ip:await clientKey(req),p_ip_cap:IP_CAP,p_day_cap:DAILY_CAP})});
  if(!r.ok){ throw new Error("limit "+r.status); }
  var v=await r.json();
  return v==="ok";
}
async function llm(system,user,maxTokens){
  if(ANTHROPIC_KEY){
    var r=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"content-type":"application/json","x-api-key":ANTHROPIC_KEY,"anthropic-version":"2023-06-01"},body:JSON.stringify({model:Deno.env.get("MENBU_ANTHROPIC_MODEL")||"claude-haiku-5-5",max_tokens:maxTokens,system:system,messages:[{role:"user",content:user}]})});
    if(!r.ok){ throw new Error("claude "+r.status); }
    var j=await r.json();
    return (j.content||[]).filter(function(b){ return b.type==="text"; }).map(function(b){ return b.text; }).join("");
  }
  var r2=await fetch("https://api.openai.com/v1/chat/completions",{method:"POST",headers:{"content-type":"application/json",Authorization:"Bearer "+OPENAI_KEY},body:JSON.stringify({model:Deno.env.get("MENBU_OPENAI_MODEL")||"gpt-4o-mini",messages:[{role:"system",content:system},{role:"user",content:user}]})});
  if(!r2.ok){ throw new Error("openai "+r2.status); }
  var j2=await r2.json();
  return (j2.choices&&j2.choices[0]&&j2.choices[0].message&&j2.choices[0].message.content)||"";
}
function pickJson(text){ var m=String(text||"").match(/\{[\s\S]*\}/); try{ return m?JSON.parse(m[0]):null; }catch(e){ return null; } }
async function geocode(q){
  try{
    var r=await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=jp&accept-language=ja&viewbox=139.3,45.6,145.9,41.3&q="+encodeURIComponent(q),{headers:{"user-agent":"menbu-map/1.0 (START RIGHT)"}});
    var j=r.ok?await r.json():[];
    if(j.length){ return {lat:+j[0].lat,lon:+j[0].lon}; }
  }catch(e){}
  try{
    var r2=await fetch("https://msearch.gsi.go.jp/address-search/AddressSearch?q="+encodeURIComponent(q));
    var j2=r2.ok?await r2.json():[];
    if(j2.length){ return {lat:j2[0].geometry.coordinates[1],lon:j2[0].geometry.coordinates[0]}; }
  }catch(e){}
  return null;
}
async function hotpepper(key,lat,lon,food,range){
  async function call(extra){
    var u=new URL("https://webservice.recruit.co.jp/hotpepper/gourmet/v1/");
    u.searchParams.set("key",key); u.searchParams.set("lat",String(lat)); u.searchParams.set("lng",String(lon));
    u.searchParams.set("range",String(range)); u.searchParams.set("count","20"); u.searchParams.set("format","json"); u.searchParams.set("order","4");
    Object.keys(extra).forEach(function(k){ u.searchParams.set(k,extra[k]); });
    var r=await fetch(u,{headers:{accept:"application/json","user-agent":"menbu-map/1.0"}});
    if(!r.ok){ throw new Error("hotpepper "+r.status); }
    var j=await r.json();
    return (j&&j.results&&Array.isArray(j.results.shop))?j.results.shop:[];
  }
  var shops=food?await call({keyword:food.slice(0,60)}):[];
  if(!shops.length){ shops=await call({genre:"G013"}); }
  return shops.map(function(s){
    var la=Number(s.lat), lo=Number(s.lng), mi=matchMenbu(s.name||"",la,lo);
    return {name:s.name||"",address:s.address||"",access:String(s.access||"").slice(0,60),hours:String(s.open||"").slice(0,70),genre:(s.genre&&s.genre.name)||"",catchcopy:String(s.catch||(s.genre&&s.genre.catch)||"").slice(0,60),budget:(s.budget&&(s.budget.average||s.budget.name))||"",uri:(s.urls&&s.urls.pc)||"",lat:la,lon:lo,menbu:mi>=0,mi:mi,note:mi>=0?MENBU[mi][1]:"",d:Math.round(dist(lat,lon,la,lo))};
  }).filter(function(s){ return Number.isFinite(s.lat)&&Number.isFinite(s.lon); });
}
function menbuCandidates(lat,lon,maxD){
  var out=[];
  SEEDS.forEach(function(s){
    var m=MENBU[s[0]], d=(lat!=null)?Math.round(dist(lat,lon,s[1],s[2])):null;
    if(maxD&&d!=null&&d>maxD){ return; }
    out.push({name:m[0],address:AREA[s[0]]||"",access:"",hours:"",genre:"",catchcopy:"",budget:"",uri:"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(m[0]+" "+(AREA[s[0]]||"")),lat:s[1],lon:s[2],menbu:true,mi:s[0],note:m[1],d:d});
  });
  if(lat!=null){ out.sort(function(a,b){ return a.d-b.d; }); }
  return out;
}
// ===== 近くの麺の店（地図の「ほかの麺の店」用。ホットペッパーから取る。AIは使わないので費用はかからない） =====
var NEAR_CACHE = new Map();
async function hpNear(key,lat,lon,r,kw){
  var range=r<=300?1:r<=500?2:r<=1000?3:r<=2000?4:5;
  var ck=lat.toFixed(3)+","+lon.toFixed(3)+","+range+","+(kw||"");
  var hit=NEAR_CACHE.get(ck);
  if(hit&&Date.now()-hit.t<600000){ return hit.v; }
  async function call(extra){
    var u=new URL("https://webservice.recruit.co.jp/hotpepper/gourmet/v1/");
    u.searchParams.set("key",key); u.searchParams.set("lat",String(lat)); u.searchParams.set("lng",String(lon));
    u.searchParams.set("range",String(range)); u.searchParams.set("count","100"); u.searchParams.set("format","json");
    Object.keys(extra).forEach(function(k){ u.searchParams.set(k,extra[k]); });
    var res=await fetch(u,{headers:{accept:"application/json","user-agent":"menbu-map/1.0"}});
    if(!res.ok){ throw new Error("hotpepper "+res.status); }
    var j=await res.json();
    return (j&&j.results&&Array.isArray(j.results.shop))?j.results.shop:[];
  }
  // 味の言葉（豚骨・味噌など）があれば、ラーメンの店をその言葉で探した結果を先に入れて「合う店」の印をつける
  // つけ麺はラーメンの一種だが、見た目も注文の仕方も違うので「ラーメン」ジャンル（G013）の中でキーワード検索し、別の種類として分けて出す
  // そば・うどんにはラーメンのような専用ジャンルコードが無いため、ホットペッパーのキーワード検索（店名・ジャンル・紹介文を横断）をそのまま使う。
  // パスタは「イタリアン・フレンチ」ジャンル（G006）を、ラーメン（G013）と同じく丸ごと検索する。
  // どの一覧も、店名だけで絞り込み直すと取りこぼすので、ホットペッパー自身の検索結果をそのまま信用する（Googleマップ並みに拾うため）
  var lists=await Promise.all([kw?call({genre:"G013",keyword:kw}).catch(function(){ return []; }):Promise.resolve([]),call({genre:"G013",keyword:"つけ麺"}).catch(function(){ return []; }),call({genre:"G013"}),call({keyword:"そば"}).catch(function(){ return []; }),call({keyword:"うどん"}).catch(function(){ return []; }),call({genre:"G006"}).catch(function(){ return []; })]);
  var KIND=["ラーメン","つけ麺","ラーメン","そば","うどん","パスタ"];
  var seen={}, out=[];
  lists.forEach(function(arr,li0){
    var hitKw=li0===0;
    arr.forEach(function(s){
      if(seen[s.id]){ return; }
      seen[s.id]=1;
      var la=Number(s.lat), lo=Number(s.lng);
      if(!Number.isFinite(la)||!Number.isFinite(lo)){ return; }
      out.push({name:String(s.name||"").slice(0,60),lat:la,lon:lo,kind:KIND[li0],genre:(s.genre&&s.genre.name)||"",uri:(s.urls&&s.urls.pc)||"",kwhit:hitKw||undefined});
    });
  });
  if(NEAR_CACHE.size>300){ NEAR_CACHE.clear(); }
  NEAR_CACHE.set(ck,{t:Date.now(),v:out});
  return out;
}
// ===== 麺部Tシャツの予約（部員向け。支払いは例会で手渡し） =====
var EV_OK = {home_card:1,home_map:1,home_photo:1,poll_make:1,poll_vote:1,poll_decide:1,poll_share:1,visit:1,search:1,card:1,route:1,share_line:1,share_copy:1,share_open:1,zero:1,went:1,want:1,stamps:1,ai:1,points:1,photo:1};
var REPORT_REASONS = ["閉店している","場所がちがう","麺の店ではない","その他"];
var TS_IP_CAP = 5; // 同じ相手からの予約は1日5件まで
var PHOTO_IP_CAP = 10; // 同じ相手からの写真投稿は1日10件まで
var PHOTO_URL_RE = /^https:\/\/(photos\.app\.goo\.gl\/|photos\.google\.com\/)/i; // Googleフォトのリンクだけ受け付ける
function jstToday(){ return new Date(Date.now()+9*3600*1000).toISOString().slice(0,10); }
async function tshirtConfig(){
  var r=await rest("menbu_tshirt_config?id=eq.1&select=open,title,price,deadline,sizes,colors,handover,note");
  var rows=r.ok?await r.json():[]; return rows[0]||null;
}
function tshirtOpen(c){ return !!(c&&c.open&&c.price&&c.deadline&&jstToday()<=c.deadline); }
async function tshirtTotal(){
  var r=await rest("menbu_tshirt_orders?status=neq.canceled&select=qty");
  var rows=r.ok?await r.json():[]; return rows.reduce(function(s,x){ return s+(x.qty||0); },0);
}
function clean(s,n){ return String(s==null?"":s).replace(/[\u0000-\u001f\u007f<>]/g," ").trim().slice(0,n); }
// 名前の書き方の違い（大文字小文字・全角半角・空白・中黒）は同じ人として数える。保存はそのまま、数えるときだけそろえる
function nameKey(s){ return String(s==null?"":s).normalize("NFKC").toLowerCase().replace(/[\s\u3000\u30fb\uff65]/g,""); }
// 同じ人の記録が複数あるときは、新しいほうだけを使う（並びは古い順で渡す）
function latestByName(rows){ var m={}; rows.forEach(function(x){ m[nameKey(x.name)]=x; }); return Object.keys(m).map(function(k){ return m[k]; }); }
async function tshirtOrder(req,origin,body){
  var c=await tshirtConfig();
  if(!tshirtOpen(c)){ return reply(origin,409,{error:"closed"}); }
  var name=clean(body.name,30), contact=clean(body.contact,40), size=clean(body.size,10), color=clean(body.color,20), note=clean(body.note,100);
  var qty=Number(body.qty);
  if(!name){ return reply(origin,400,{error:"name"}); }
  if((c.sizes||[]).indexOf(size)<0){ return reply(origin,400,{error:"size"}); }
  if((c.colors||[]).length&&(c.colors||[]).indexOf(color)<0){ return reply(origin,400,{error:"color"}); }
  if(!(Number.isInteger(qty)&&qty>=1&&qty<=5)){ return reply(origin,400,{error:"qty"}); }
  var ih=await clientKey(req);
  var since=new Date(Date.now()-24*3600*1000).toISOString();
  var cr=await rest("menbu_tshirt_orders?ip_hash=eq."+ih+"&created_at=gte."+encodeURIComponent(since)+"&select=id");
  var recent=cr.ok?await cr.json():[];
  if(recent.length>=TS_IP_CAP){ return reply(origin,429,{error:"cap"}); }
  var ir=await rest("menbu_tshirt_orders",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({name:name,contact:contact,size:size,color:color,qty:qty,note:note,ip_hash:ih})});
  if(!ir.ok){ return reply(origin,502,{error:"save"}); }
  var row=(await ir.json())[0]||{};
  return reply(origin,200,{ok:true,no:row.id,total:qty*c.price});
}
// ===== 麺部の予定・出欠（名前で参加／不参加を入れる） =====
async function meetupsList(){
  var since=new Date(Date.now()-7*24*3600*1000).toISOString().slice(0,10);
  var r=await rest("menbu_meetups?day=gte."+since+"&select=id,day,title,note&order=day.asc");
  var rows=r.ok?await r.json():[];
  if(!rows.length){ return []; }
  var ids=rows.map(function(x){ return x.id; }).join(",");
  var rr=await rest("menbu_rsvp?meetup_id=in.("+ids+")&select=meetup_id,name,status&order=updated_at.asc");
  var rsvps=rr.ok?await rr.json():[];
  return rows.map(function(m){
    // 公開ページには名前を出さない。人数だけ返す
    var mine=latestByName(rsvps.filter(function(x){ return x.meetup_id===m.id; }));
    var yes=mine.filter(function(x){ return x.status==="yes"; }).length;
    var no=mine.filter(function(x){ return x.status==="no"; }).length;
    return {id:m.id,day:m.day,title:m.title,note:m.note,yes:yes,no:no};
  });
}
async function rsvpSet(req,origin,body){
  var mid=Number(body.meetup_id), name=clean(body.name,30), status=String(body.status||"");
  if(!(Number.isInteger(mid)&&mid>0)){ return reply(origin,400,{error:"meetup"}); }
  if(!name){ return reply(origin,400,{error:"name"}); }
  if(status!=="yes"&&status!=="no"){ return reply(origin,400,{error:"status"}); }
  var ih=await clientKey(req);
  var ir=await rest("menbu_rsvp?on_conflict=meetup_id,name",{method:"POST",headers:{Prefer:"resolution=merge-duplicates"},body:JSON.stringify({meetup_id:mid,name:name,status:status,ip_hash:ih,updated_at:new Date().toISOString()})});
  if(!ir.ok){ return reply(origin,502,{error:"save"}); }
  if(status==="yes"){ await pointAward(name,"rsvp",String(mid)); } else { await pointRevoke(name,"rsvp",String(mid)); }
  return reply(origin,200,{ok:true});
}
// ===== 日程調整（幹事AI・第1段階）。幹事が候補日を出し、みんなが○△×で答え、幹事が1タップで決める =====
// 決める権限は、作った人のスマホに残る合言葉（key）で確かめる。表には合言葉を元に戻せない形でだけ残す。
// 画面に出すのは候補日ごとの人数だけで、名前は出さない（出欠と同じ）。
var POLL_IP_CAP = 3; // 同じ相手が作れる日程調整は1日3件まで
var MARKS = {o:1,t:1,x:1};
var DOW = ["日","月","火","水","木","金","土"];
async function adminHash(k){
  var buf=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("poll|"+k+"|"+SERVICE_KEY.slice(-16)));
  return Array.from(new Uint8Array(buf)).map(function(b){ return b.toString(16).padStart(2,"0"); }).join("");
}
function isDay(s){ return /^\d{4}-\d{2}-\d{2}$/.test(String(s||""))&&!isNaN(Date.parse(String(s)+"T00:00:00Z")); }
function addDays(day,n){ return new Date(Date.parse(day+"T00:00:00Z")+n*86400000).toISOString().slice(0,10); }
function dow(day){ return new Date(Date.parse(day+"T00:00:00Z")).getUTCDay(); }
function cleanDays(arr){
  var today=jstToday(), last=addDays(today,180), seen={}, out=[];
  (Array.isArray(arr)?arr:[]).forEach(function(d){ d=String(d||"").slice(0,10); if(isDay(d)&&d>today&&d<=last&&!seen[d]){ seen[d]=1; out.push(d); } });
  return out.sort().slice(0,12);
}
// 「1月末」「平日」などを、日付の範囲と曜日に直してから、受け口が候補日を数える（日付はAIに作らせない）
async function pollPlan(req,origin,body){
  var text=String((body&&body.text)||"").trim().slice(0,200);
  if(!text){ return reply(origin,400,{error:"empty"}); }
  if(!(ANTHROPIC_KEY||OPENAI_KEY)){ return reply(origin,503,{error:"setup",missing:"llm"}); }
  if(!(await underCap(req))){ return reply(origin,429,{error:"cap"}); }
  var today=jstToday();
  var p=pickJson(await llm("麺部（札幌の麺好きの集まり）の幹事の依頼から、日程調整の案を作ります。今日は"+today+"（日本時間）です。出力はJSONだけ：{\"title\":\"会の名前（20字以内。例：第11回 麺部 45名への挑戦）\",\"from\":\"候補の最初の日 YYYY-MM-DD\",\"to\":\"候補の最後の日 YYYY-MM-DD\",\"weekdays\":[候補にする曜日。0=日〜6=土。指定がなければ[1,2,3,4,5]],\"time\":\"開始時刻（例：19:00。指定がなければ空文字）\",\"people\":人数（指定がなければ0）,\"note\":\"参加者に伝える一言（60字以内。依頼に書かれていることだけ）\"}","依頼："+text,300))||{};
  var from=isDay(p.from)?String(p.from):addDays(today,7), to=isDay(p.to)?String(p.to):addDays(from,21);
  if(from<=today){ from=addDays(today,1); }
  if(to<from){ to=addDays(from,21); }
  if(to>addDays(from,60)){ to=addDays(from,60); }
  var wd=(Array.isArray(p.weekdays)?p.weekdays:[]).map(Number).filter(function(n){ return Number.isInteger(n)&&n>=0&&n<=6; });
  if(!wd.length){ wd=[1,2,3,4,5]; }
  var all=[]; for(var d=from; d<=to&&all.length<200; d=addDays(d,1)){ if(wd.indexOf(dow(d))>=0){ all.push(d); } }
  // 多すぎるときは、範囲全体から均等に10日まで選ぶ
  var days=all; if(all.length>10){ days=[]; for(var i=0;i<10;i++){ days.push(all[Math.round(i*(all.length-1)/9)]); } }
  days=cleanDays(days);
  var deadline=days.length?addDays(days[0],-7):addDays(today,7); if(deadline<=today){ deadline=addDays(today,Math.max(1,Math.min(3,Math.round((Date.parse(days[0]+"T00:00:00Z")-Date.parse(today+"T00:00:00Z"))/86400000)-1))); }
  var time=/^\d{1,2}:\d{2}$/.test(String(p.time||""))?String(p.time):"";
  var people=Number(p.people)>0?Math.min(200,Math.round(Number(p.people))):0;
  var note=clean(p.note,100); if(time&&note.indexOf(time)<0){ note=(time+"〜。"+note).slice(0,100); }
  return reply(origin,200,{title:clean(p.title,40)||"麺部 例会",days:days,deadline:deadline,note:note,people:people});
}
async function pollCreate(req,origin,body){
  var title=clean(body.title,40), note=clean(body.note,200), days=cleanDays(body.days), deadline=String(body.deadline||"").slice(0,10);
  if(!title){ return reply(origin,400,{error:"title"}); }
  if(!days.length){ return reply(origin,400,{error:"days"}); }
  if(!isDay(deadline)||deadline<jstToday()||deadline>days[days.length-1]){ return reply(origin,400,{error:"deadline"}); }
  var ih=await clientKey(req), since=new Date(Date.now()-24*3600*1000).toISOString();
  var cr=await rest("menbu_polls?ip_hash=eq."+ih+"&created_at=gte."+encodeURIComponent(since)+"&select=id");
  var recent=cr.ok?await cr.json():[];
  if(recent.length>=POLL_IP_CAP){ return reply(origin,429,{error:"cap"}); }
  var key=Array.from(crypto.getRandomValues(new Uint8Array(16))).map(function(b){ return b.toString(16).padStart(2,"0"); }).join("");
  var ir=await rest("menbu_polls",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({title:title,note:note,days:days,deadline:deadline,admin_hash:await adminHash(key),ip_hash:ih})});
  if(!ir.ok){ return reply(origin,502,{error:"save"}); }
  var row=(await ir.json())[0]||{};
  return reply(origin,200,{id:row.id,key:key});
}
async function pollGet(id){
  var r=await rest("menbu_polls?id=eq."+id+"&select=id,title,note,days,deadline,status,decided_day,meetup_id");
  var rows=r.ok?await r.json():[]; var p=rows[0]; if(!p){ return null; }
  var vr=await rest("menbu_poll_votes?poll_id=eq."+id+"&select=name,marks&order=updated_at.asc");
  var votes=latestByName(vr.ok?await vr.json():[]);
  var counts={}; p.days.forEach(function(d){ counts[d]={o:0,t:0,x:0}; });
  votes.forEach(function(v){ var m=v.marks||{}; p.days.forEach(function(d){ var k=m[d]; if(MARKS[k]){ counts[d][k]++; } }); });
  // おすすめ：○が多い→△が多い→×が少ない→早い日
  var best=p.days.slice().sort(function(a,b){ var A=counts[a],B=counts[b]; return (B.o-A.o)||(B.t-A.t)||(A.x-B.x)||(a<b?-1:1); })[0]||null;
  if(best&&!counts[best].o&&!counts[best].t){ best=null; }
  return {id:p.id,title:p.title,note:p.note,days:p.days,deadline:p.deadline,status:p.status,decided_day:p.decided_day,meetup_id:p.meetup_id,counts:counts,total:votes.length,best:best};
}
async function pollVote(req,origin,body){
  var id=Number(body.poll_id), name=clean(body.name,30);
  if(!(Number.isInteger(id)&&id>0)){ return reply(origin,400,{error:"poll"}); }
  if(!name){ return reply(origin,400,{error:"name"}); }
  var p=await pollGet(id); if(!p){ return reply(origin,404,{error:"poll"}); }
  if(p.status!=="open"){ return reply(origin,409,{error:"closed"}); }
  var marks={}, src=(body.marks&&typeof body.marks==="object")?body.marks:{};
  p.days.forEach(function(d){ var k=String(src[d]||""); if(MARKS[k]){ marks[d]=k; } });
  if(!Object.keys(marks).length){ return reply(origin,400,{error:"marks"}); }
  var ir=await rest("menbu_poll_votes?on_conflict=poll_id,name",{method:"POST",headers:{Prefer:"resolution=merge-duplicates"},body:JSON.stringify({poll_id:id,name:name,marks:marks,ip_hash:await clientKey(req),updated_at:new Date().toISOString()})});
  if(!ir.ok){ return reply(origin,502,{error:"save"}); }
  return reply(origin,200,{ok:true});
}
async function pollDecide(req,origin,body){
  var id=Number(body.poll_id), key=String(body.key||""), day=String(body.day||"").slice(0,10), note=clean(body.note,200);
  if(!(Number.isInteger(id)&&id>0)||!/^[0-9a-f]{32}$/.test(key)){ return reply(origin,400,{error:"bad"}); }
  var r=await rest("menbu_polls?id=eq."+id+"&select=id,title,note,days,status,admin_hash");
  var rows=r.ok?await r.json():[]; var p=rows[0];
  if(!p){ return reply(origin,404,{error:"poll"}); }
  if(p.admin_hash!==await adminHash(key)){ return reply(origin,403,{error:"key"}); }
  if(p.status!=="open"){ return reply(origin,409,{error:"closed"}); }
  if(p.days.indexOf(day)<0){ return reply(origin,400,{error:"day"}); }
  var mr=await rest("menbu_meetups",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({day:day,title:p.title,note:note||p.note||""})});
  if(!mr.ok){ return reply(origin,502,{error:"save"}); }
  var m=(await mr.json())[0]||{};
  // 決めるのは1回だけ。同時に押されても、まだ決まっていないときだけ書き換える
  var ur=await rest("menbu_polls?id=eq."+id+"&status=eq.open",{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({status:"decided",decided_day:day,meetup_id:m.id})});
  var upd=ur.ok?await ur.json():[];
  if(!upd.length){ await rest("menbu_meetups?id=eq."+m.id,{method:"DELETE"}); return reply(origin,409,{error:"closed"}); }
  return reply(origin,200,{ok:true,meetup_id:m.id,day:day,label:Number(day.slice(5,7))+"月"+Number(day.slice(8,10))+"日("+DOW[dow(day)]+")"});
}
// ===== 麺部ポイント（出欠の「参加」・巡礼の「行った」で貯まる） =====
async function pointAward(name,source,ref){
  try{ await rest("menbu_points?on_conflict=name,source,ref",{method:"POST",headers:{Prefer:"resolution=ignore-duplicates"},body:JSON.stringify({name:name,source:source,ref:ref,points:1})}); }catch(e){}
}
async function pointRevoke(name,source,ref){
  // 書き方が違っても同じ人の記録なら取り消す
  try{
    var r=await rest("menbu_points?source=eq."+encodeURIComponent(source)+"&ref=eq."+encodeURIComponent(ref)+"&select=name");
    var rows=r.ok?await r.json():[], k=nameKey(name), seen={};
    for(var i=0;i<rows.length;i++){ var n=rows[i].name; if(nameKey(n)===k&&!seen[n]){ seen[n]=1; await rest("menbu_points?name=eq."+encodeURIComponent(n)+"&source=eq."+encodeURIComponent(source)+"&ref=eq."+encodeURIComponent(ref),{method:"DELETE"}); } }
  }catch(e){}
}
// 同じLINEのアカウントで使われた名前どうしを、同じ人としてつなぐ（名前そのものが違っても1人になる）
async function linkedNames(){
  try{
    var r=await rest("menbu_line_links?select=names");
    var rows=r.ok?await r.json():[];
    return rows.map(function(x){ return (x.names||[]).map(nameKey).filter(Boolean); }).filter(function(a){ return a.length>1; });
  }catch(e){ return []; }
}
function joinNames(groups){
  var parent={};
  function root(k){ while(parent[k]&&parent[k]!==k){ k=parent[k]; } return k; }
  groups.forEach(function(g){ var a=root(g[0]); parent[a]=a; g.slice(1).forEach(function(k){ var b=root(k); if(b!==a){ parent[b]=a; } }); });
  return root;
}
async function pointsTotals(){
  var r=await rest("menbu_points?select=name,source,ref,points&order=created_at.asc");
  var rows=r.ok?await r.json():[];
  // まとめる先：書き方をそろえた名前（nameKey）を、同じLINEのアカウントの名前ごとに1つにする
  var root=joinNames(await linkedNames());
  // 書き方の違う同じ人は1人にまとめ、同じ記録（同じ店の「行った」など）は1回だけ数える。表示は最初に使った書き方
  var m={}, shown={}, seen={}, keys={};
  rows.forEach(function(x){
    var k0=nameKey(x.name); if(!k0){ return; }
    var k=root(k0);
    if(!(k in shown)){ shown[k]=x.name; m[k]=0; keys[k]={}; }
    keys[k][k0]=1;
    var once=k+"|"+x.source+"|"+x.ref; if(seen[once]){ return; } seen[once]=1;
    m[k]+=Number(x.points)||0;
  });
  return Object.keys(m).map(function(k){ return {name:shown[k],key:k,keys:Object.keys(keys[k]),points:m[k]}; }).sort(function(a,b){ return b.points-a.points; }).slice(0,50);
}
// ===== 巡礼の多い店（トップの流れるカード用。店ごとに「行った人の数」を数える。名前は返さない） =====
// 「行った」を押した人と、その店の写真を投稿した人を合わせ、同じ人は1人と数える
function countShops(visits,photos,root){
  var m={}, has={};
  function add(key,name,at){
    var k0=nameKey(name); if(!k0||!key){ return; }
    var o=m[key]||(m[key]={key:key,who:{},at:""}); o.who[root(k0)]=1; if(String(at||"")>o.at){ o.at=String(at||""); }
  }
  visits.forEach(function(x){ add(x.ref,x.name,x.created_at); });
  photos.forEach(function(x){ has[x.shop_key]=1; add(x.shop_key,x.name,x.created_at); });
  // 同じ名前で場所がほぼ同じ（約300m以内）の店は、地図の取り方の違いで目印が分かれただけなので1軒にまとめる
  var list=Object.keys(m).sort().map(function(k){ var t=/^p:(.+)@(-?\d+\.\d+),(-?\d+\.\d+)$/.exec(k), o=m[k]; return {key:k,name:t?t[1]:k.replace(/^m:/,""),la:t?Number(t[2]):null,lo:t?Number(t[3]):null,who:o.who,at:o.at}; }), out=[];
  list.forEach(function(x){
    var y=x.la==null?null:out.find(function(o){ return o.la!=null&&nameKey(o.name)===nameKey(x.name)&&Math.abs(o.la-x.la)<0.0031&&Math.abs(o.lo-x.lo)<0.0041; });
    if(y){ Object.assign(y.who,x.who); if(x.at>y.at){ y.at=x.at; } y.alt.push(x.key); } else { x.alt=[]; out.push(x); }
  });
  return out.map(function(x){ return {key:x.key,alt:x.alt,name:x.name,la:x.la,lo:x.lo,n:Object.keys(x.who).length,ph:[x.key].concat(x.alt).some(function(k){ return has[k]===1; })?1:0,day:x.at.slice(0,10)}; })
    .sort(function(a,b){ return b.n-a.n||(a.day<b.day?1:a.day>b.day?-1:0)||(a.key<b.key?-1:1); });
}
var TOP_CACHE=null, TOP_AT=0;
async function topShops(){
  if(TOP_CACHE&&Date.now()-TOP_AT<60000){ return TOP_CACHE; }
  var a=await rest("menbu_points?source=eq.visit&select=name,ref,created_at&order=id.desc&limit=5000"), b=await rest("menbu_photos?select=name,shop_key,created_at&order=id.desc&limit=5000");
  if(!a.ok||!b.ok){ throw new Error("top "+a.status+" "+b.status); }
  TOP_CACHE=countShops(await a.json(),await b.json(),joinNames(await linkedNames())); TOP_AT=Date.now();
  return TOP_CACHE;
}
// ===== 初開拓（黒い印だった店に、最初に写真を載せた人） =====
// 対象は目印が "p:" の店だけ（"m:" は LINE で上がった店で、もとから朱）。店ごとに番号のいちばん小さい写真の人にするので、同時に送られても1人に決まる。
// 写真を消したときは、次に古い写真の人に移る。同じ名前で場所がほぼ同じ（約300m以内）の店は1軒
function countFirsts(photos,root){
  var shops=[], who={}, order=[];
  photos.slice().sort(function(a,b){ return a.id-b.id; }).forEach(function(x){
    var t=/^p:(.+)@(-?\d+\.\d+),(-?\d+\.\d+)$/.exec(x.shop_key||""), k0=nameKey(x.name); if(!t||!k0){ return; }
    var la=Number(t[2]), lo=Number(t[3]), y=shops.find(function(o){ return nameKey(o.name)===nameKey(t[1])&&Math.abs(o.la-la)<0.0031&&Math.abs(o.lo-lo)<0.0041; });
    if(y){ if(y.key!==x.shop_key&&y.alt.indexOf(x.shop_key)<0){ y.alt.push(x.shop_key); } return; }
    var k=root(k0), p=who[k]; if(!p){ p=who[k]={name:x.name,keys:{},n:0}; order.push(p); }
    p.n++; p.keys[k0]=1;
    shops.push({key:x.shop_key,alt:[],name:t[1],la:la,lo:lo,who:p,url:PHOTO_OWN_RE.test(x.url||"")?x.url:"",day:new Date(Date.parse(x.created_at)+9*3600*1000).toISOString().slice(0,10)});
  });
  return {shops:shops.reverse().map(function(s){ s.who=s.who.name; return s; }),people:order.map(function(p){ return {name:p.name,keys:Object.keys(p.keys),n:p.n}; }).sort(function(a,b){ return b.n-a.n; })};
}
var PHOTO_OWN_RE=/^https:\/\/uvdodybrxmllldazdtbu\.supabase\.co\/storage\/v1\/object\/public\/menbu-photos\//;
var HATSU_CACHE=null, HATSU_AT=0;
async function hatsuList(){
  if(HATSU_CACHE&&Date.now()-HATSU_AT<60000){ return HATSU_CACHE; }
  var r=await rest("menbu_photos?select=id,name,shop_key,url,created_at&order=id.asc&limit=5000");
  if(!r.ok){ throw new Error("hatsu "+r.status); }
  HATSU_CACHE=countFirsts(await r.json(),joinNames(await linkedNames())); HATSU_AT=Date.now();
  return HATSU_CACHE;
}
async function visitSet(req,origin,body){
  var name=clean(body.name,30), key=clean(body.key,120), on=!!body.on;
  if(!name||!key){ return reply(origin,400,{error:"bad"}); }
  if(on){ await pointAward(name,"visit",key); } else { await pointRevoke(name,"visit",key); }
  return reply(origin,200,{ok:true});
}
// ===== 麺部ポイント（写真投稿。写真そのものは預からず、Googleフォトのリンクだけを受け取る） =====
async function photosList(shopKey){
  var r=await rest("menbu_photos?shop_key=eq."+encodeURIComponent(shopKey)+"&select=name,url,comment,created_at&order=created_at.desc&limit=20");
  return r.ok?await r.json():[];
}
async function photoAdd(req,origin,body){
  var name=clean(body.name,30), shopKey=clean(body.shopKey,120), shopName=clean(body.shopName,60), url=clean(body.url,300), comment=clean(body.comment,100);
  if(!name||!shopKey||!shopName){ return reply(origin,400,{error:"bad"}); }
  if(!PHOTO_URL_RE.test(url)){ return reply(origin,400,{error:"url"}); }
  var ih=await clientKey(req), since=new Date(Date.now()-24*3600*1000).toISOString();
  var cr=await rest("menbu_photos?ip_hash=eq."+ih+"&created_at=gte."+encodeURIComponent(since)+"&select=id");
  var recent=cr.ok?await cr.json():[];
  if(recent.length>=PHOTO_IP_CAP){ return reply(origin,429,{error:"cap"}); }
  var ir=await rest("menbu_photos",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({name:name,shop_key:shopKey,shop_name:shopName,url:url,comment:comment,ip_hash:ih})});
  if(!ir.ok){ return reply(origin,502,{error:"save"}); }
  var row=(await ir.json())[0]||{};
  if(row.id!=null){ await pointAward(name,"photo",String(row.id)); }
  return reply(origin,200,{ok:true});
}
Deno.serve(async function(req){
  var origin=req.headers.get("origin");
  if(req.method==="OPTIONS"){ return new Response(null,{status:204,headers:cors(origin)}); }
  var hasLlm=!!(ANTHROPIC_KEY||OPENAI_KEY);
  try{ await loadShops(); }catch(e){}
  if(req.method==="GET"){
    var sp=new URL(req.url).searchParams;
    if(sp.get("near")){
      if(!origin||!ORIGIN_RE.test(origin)){ return reply(origin,403,{error:"origin"}); }
      var nla=Number(sp.get("lat")), nlo=Number(sp.get("lon")), nr=Number(sp.get("r"))||1000;
      if(!(nla>20&&nla<46.5&&nlo>122&&nlo<154.5)){ return reply(origin,400,{error:"where"}); }
      try{
        var nk=await hotpepperKey();
        if(!nk){ return reply(origin,503,{error:"setup"}); }
        var nkw=String(sp.get("kw")||"").replace(/[\u0000-\u001f<>"'&]/g,"").trim().slice(0,20);
        return reply(origin,200,{shops:await hpNear(nk,nla,nlo,Math.min(Math.max(nr,300),5000),nkw)});
      }catch(e){ console.error("near",String((e&&e.message)||e)); return reply(origin,502,{error:"upstream"}); }
    }
    if(sp.get("gplaces")){
      // 近くの麺の店をGoogleで探してよいか（回数の札）。ページはokのときだけGoogleに聞く
      if(!origin||!ORIGIN_RE.test(origin)){ return reply(origin,403,{error:"origin"}); }
      var okp=false;
      try{ var pr=await rest("rpc/menbu_gplaces_hit",{method:"POST",body:JSON.stringify({p_cap:GPLACES_DAY_CAP})}); okp=pr.ok&&(await pr.json())===true; }catch(e){}
      return reply(origin,200,{ok:okp});
    }
    if(sp.get("poll")){
      var pid=Number(sp.get("poll"));
      if(!(Number.isInteger(pid)&&pid>0)){ return reply(origin,400,{error:"poll"}); }
      try{ var pg=await pollGet(pid); return pg?reply(origin,200,{poll:pg}):reply(origin,404,{error:"poll"}); }catch(e){ console.error("poll",String((e&&e.message)||e)); return reply(origin,502,{error:"upstream"}); }
    }
    if(sp.get("meetups")){
      try{ return reply(origin,200,{meetups:await meetupsList()}); }catch(e){ console.error("meetups",String((e&&e.message)||e)); return reply(origin,502,{error:"upstream"}); }
    }
    if(sp.get("points")){
      try{ return reply(origin,200,{points:await pointsTotals()}); }catch(e){ console.error("points",String((e&&e.message)||e)); return reply(origin,502,{error:"upstream"}); }
    }
    if(sp.get("top")){
      try{ return reply(origin,200,{shops:await topShops()}); }catch(e){ console.error("top",String((e&&e.message)||e)); return reply(origin,502,{error:"upstream"}); }
    }
    if(sp.get("hatsu")){
      try{ return reply(origin,200,await hatsuList()); }catch(e){ console.error("hatsu",String((e&&e.message)||e)); return reply(origin,502,{error:"upstream"}); }
    }
    if(sp.get("photos")){
      var pk=String(sp.get("key")||"").slice(0,120);
      if(!pk){ return reply(origin,400,{error:"key"}); }
      try{ return reply(origin,200,{photos:await photosList(pk)}); }catch(e){ console.error("photos",String((e&&e.message)||e)); return reply(origin,502,{error:"upstream"}); }
    }
    if(new URL(req.url).searchParams.get("tshirt")){
      try{
        var c=await tshirtConfig();
        if(!c){ return reply(origin,200,{open:false}); }
        return reply(origin,200,{open:tshirtOpen(c),title:c.title,price:c.price,deadline:c.deadline,sizes:c.sizes,colors:c.colors,handover:c.handover,note:c.note,total:await tshirtTotal()});
      }catch(e){ return reply(origin,200,{open:false}); }
    }
    if(new URL(req.url).searchParams.get("shops")){
      // Googleマップの読み込みは1日300回まで（月1万回の無料枠に収める）。超えた日は国土地理院の地図で動く
      var gk=(origin&&ORIGIN_RE.test(origin))?(Deno.env.get("GOOGLE_MAPS_BROWSER_KEY")||""):"";
      if(gk){ try{ var gr=await rest("rpc/menbu_gmaps_hit",{method:"POST",body:JSON.stringify({p_cap:GMAPS_DAY_CAP})}); if(!gr.ok||(await gr.json())!==true){ gk=""; } }catch(e){ gk=""; } }
      return reply(origin,200,{shops:MENBU,seeds:SEEDS,area:AREA,gmaps:gk});
    }
    var hk=""; try{ hk=await hotpepperKey(); }catch(e){}
    return reply(origin,200,{ok:true,llm:ANTHROPIC_KEY?"anthropic":(OPENAI_KEY?"openai":"none"),hotpepper:!!hk});
  }
  if(req.method!=="POST"){ return reply(origin,405,{error:"method"}); }
  if(!origin||!ORIGIN_RE.test(origin)){ return reply(origin,403,{error:"origin"}); }
  var body; try{ body=await req.json(); }catch(e){ return reply(origin,400,{error:"bad"}); }
  // 使われ方の数（名前なし・種類ごとに1日の回数だけ）と「情報がちがう」の報告
  if(body&&body.action==="ev"){
    var ev=String(body.ev||"");
    if(!EV_OK[ev]){ return reply(origin,400,{error:"ev"}); }
    try{ await rest("rpc/menbu_event_hit",{method:"POST",body:JSON.stringify({p_ev:ev})}); }catch(e){}
    // 何人が使っているか：ページの無作為の番号（32桁の16進）をそのまま置かず、伏せ字にして1日1件だけ残す（8週間で消える）
    if(ev==="visit"&&/^[0-9a-f]{32}$/.test(String(body.d||""))){ try{ await rest("rpc/menbu_device_hit",{method:"POST",body:JSON.stringify({p_dev:await devKey(String(body.d))})}); }catch(e){} }
    return reply(origin,200,{ok:true});
  }
  if(body&&body.action==="report"){
    try{
      var rname=clean(body.name,60), reason=clean(body.reason,20), rla=Number(body.lat), rlo=Number(body.lon);
      if(!rname||REPORT_REASONS.indexOf(reason)<0){ return reply(origin,400,{error:"bad"}); }
      var rih=await clientKey(req), rsince=new Date(Date.now()-24*3600*1000).toISOString();
      var rc=await rest("menbu_reports?ip_hash=eq."+rih+"&created_at=gte."+encodeURIComponent(rsince)+"&select=id");
      var rrows=rc.ok?await rc.json():[];
      if(rrows.length>=10){ return reply(origin,429,{error:"cap"}); }
      var ri=await rest("menbu_reports",{method:"POST",body:JSON.stringify({name:rname,lat:Number.isFinite(rla)?rla:null,lon:Number.isFinite(rlo)?rlo:null,reason:reason,ip_hash:rih})});
      if(!ri.ok){ return reply(origin,502,{error:"save"}); }
      try{ await rest("rpc/menbu_event_hit",{method:"POST",body:JSON.stringify({p_ev:"report"})}); }catch(e){}
      return reply(origin,200,{ok:true});
    }catch(e){ return reply(origin,502,{error:"upstream"}); }
  }
  if(body&&body.action==="tshirt"){ try{ return await tshirtOrder(req,origin,body); }catch(e){ console.error("tshirt",String((e&&e.message)||e)); return reply(origin,502,{error:"upstream"}); } }
  if(body&&body.action==="pollplan"){ try{ return await pollPlan(req,origin,body); }catch(e){ console.error("pollplan",String((e&&e.message)||e)); return reply(origin,502,{error:"upstream"}); } }
  if(body&&body.action==="pollcreate"){ try{ return await pollCreate(req,origin,body); }catch(e){ console.error("pollcreate",String((e&&e.message)||e)); return reply(origin,502,{error:"upstream"}); } }
  if(body&&body.action==="pollvote"){ try{ return await pollVote(req,origin,body); }catch(e){ console.error("pollvote",String((e&&e.message)||e)); return reply(origin,502,{error:"upstream"}); } }
  if(body&&body.action==="polldecide"){ try{ return await pollDecide(req,origin,body); }catch(e){ console.error("polldecide",String((e&&e.message)||e)); return reply(origin,502,{error:"upstream"}); } }
  if(body&&body.action==="rsvp"){ try{ return await rsvpSet(req,origin,body); }catch(e){ console.error("rsvp",String((e&&e.message)||e)); return reply(origin,502,{error:"upstream"}); } }
  if(body&&body.action==="link"){ try{ return await lineLink(req,origin,body); }catch(e){ console.error("link",String((e&&e.message)||e)); return reply(origin,502,{error:"upstream"}); } }
  if(body&&body.action==="visit"){ try{ return await visitSet(req,origin,body); }catch(e){ console.error("visit",String((e&&e.message)||e)); return reply(origin,502,{error:"upstream"}); } }
  if(body&&body.action==="photo"){ try{ return await photoAdd(req,origin,body); }catch(e){ console.error("photo",String((e&&e.message)||e)); return reply(origin,502,{error:"upstream"}); } }
  if(!hasLlm){ return reply(origin,503,{error:"setup",missing:"llm"}); }
  var q=String((body&&body.q)||"").trim().slice(0,200);
  if(!q){ return reply(origin,400,{error:"empty"}); }
  var only=!!body.only;
  var lat=Number(body.lat), lon=Number(body.lon);
  var here=(lat>20&&lat<50&&lon>120&&lon<150);
  if(!here){ lat=null; lon=null; }
  try{
    if(!(await underCap(req))){ return reply(origin,429,{error:"cap"}); }
    var place="", food="", fresh=false, haveParsed=(typeof body.place==="string"&&typeof body.food==="string");
    if(haveParsed){ place=body.place.slice(0,40); food=body.food.slice(0,40); fresh=body.fresh===true; }
    else{
      var parsed=pickJson(await llm("利用者の質問から、探したい場所と食べたいものを抜き出します。出力はJSONだけ：{\"place\":\"駅名・地名・施設名。現在地や近くとだけ言っている場合や、場所の指定がない場合は空文字\",\"food\":\"麺の種類や味（例：つけ麺、味噌ラーメン、そば）。指定がなければ空文字\",\"fresh\":まだ麺部が行っていない店・未開拓の店を探しているなら true、そうでなければ false}","質問："+q,200))||{};
      place=String(parsed.place||"").slice(0,40); food=String(parsed.food||"").slice(0,40); fresh=parsed.fresh===true;
    }
    if(only){ fresh=false; }
    if(body.stage==="parse"){ return reply(origin,200,{place:place,food:food,fresh:fresh}); }
    var point=null, usedPlace="";
    var plat=Number(body.plat), plon=Number(body.plon);
    if(place&&plat>20&&plat<50&&plon>120&&plon<150){ point={lat:plat,lon:plon}; usedPlace=place; }
    else if(place){ point=await geocode(place); if(point){ usedPlace=place; } }
    if(!point&&here){ point={lat:lat,lon:lon}; }
    var cands;
    if(only){
      cands=menbuCandidates(point?point.lat:null,point?point.lon:null,0);
    }else{
      if(!point){ return reply(origin,200,{lead:"場所が分かりませんでした。「札幌駅の近くで」のように場所を入れるか、「現在地から探す」を押してから聞いてください。",items:[],source:"none"}); }
      var key=await hotpepperKey();
      if(!key){ return reply(origin,503,{error:"setup",missing:"hotpepper"}); }
      var hp=await hotpepper(key,point.lat,point.lon,food,usedPlace?4:3);
      var used={}; hp.forEach(function(s){ if(s.mi>=0){ used[s.mi]=1; } });
      cands=menbuCandidates(point.lat,point.lon,2000).filter(function(c){ return !used[c.mi]; }).concat(hp).slice(0,28);
      if(fresh){ cands=cands.filter(function(c){ return !c.menbu; }); }
    }
    if(!cands.length){ return reply(origin,200,{lead:"条件に合う店が見つかりませんでした。場所や言葉を変えて聞いてみてください。",items:[],source:only?"menbu":"hotpepper"}); }
    var lines=cands.map(function(c,i){
      return i+": "+c.name+" / "+(c.address||"場所不明")+(c.d!=null?" / "+(usedPlace?usedPlace+"から":"質問者から")+c.d+"m":"")+(c.genre?" / "+c.genre:"")+(c.catchcopy?" / "+c.catchcopy:"")+(c.hours?" / 営業："+c.hours:"")+(c.budget?" / 予算"+c.budget:"")+(c.menbu?" / 麺部の投稿あり"+(c.note?"（"+c.note+"）":""):" / 麺部は未開拓");
    }).join("\n");
    var a=pickJson(await llm("あなたは札幌の麺好きの集まり「麺部」の案内役です。下の候補一覧だけを根拠に、質問に合う店を最大4軒、近い順を基本に選びます。麺の店でない候補は選びません。理由は、一覧に書いてあること（距離・ジャンル・紹介文・営業時間・麺部のメモ）だけで書きます。一覧にない味・名物・評判・人気は書きません。質問の麺を出す店かどうかが一覧から分からない店は、理由に「〜があるかは未確認」と書きます。麺部の投稿がある店は、条件に合うなら優先します。合う店がなければ picks を空にして lead でそう伝えます。出力はJSONだけ：{\"lead\":\"全体のひとこと（60字以内）\",\"picks\":[{\"i\":候補番号,\"why\":\"薦める理由（50字以内）\"}]}","質問："+q+"\n"+(only?"（麺部の投稿がある店だけから選ぶ）\n":"")+(fresh?"（まだ麺部が行っていない店だけから選ぶ）\n":"")+"候補一覧：\n"+lines,700))||{lead:"",picks:[]};
    var items=(a.picks||[]).filter(function(p){ return Number.isInteger(p.i)&&p.i>=0&&p.i<cands.length; }).slice(0,4).map(function(p){
      var c=cands[p.i];
      return {name:c.name,address:c.address,access:c.access,hours:c.hours,budget:c.budget,uri:c.uri,menbu:c.menbu,note:c.note,d:c.d,from:usedPlace,lat:c.lat,lon:c.lon,why:String(p.why||"").slice(0,120)};
    });
    return reply(origin,200,{lead:String(a.lead||"").slice(0,200),items:items,source:only?"menbu":"hotpepper",place:usedPlace,food:food,fresh:fresh});
  }catch(e){
    console.error("menbu-ask",String((e&&e.message)||e));
    return reply(origin,502,{error:"upstream"});
  }
});
