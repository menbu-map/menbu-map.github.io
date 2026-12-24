// @ts-nocheck
// 麺部マップのプロフィール。ランキングの名前から開く画面の受け口。
// ・見る：だれでも（ページから）。件数・投稿した写真・本人が入れた写真と答えを返す。行った店の名前と日付は返さない。
// ・変える・消す：LINEのIDトークンをLINEに確かめ、持ち主と分かった人だけ。ページから来た名前だけでは変えられない。
// ・知らせる：LINEで確かめた人だけ。1回でいったん隠し、運営が戻すか消す（ops/sql/profile_admin.sql）。
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

var SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
var SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
var ORIGIN_RE = /^https:\/\/menbu-map\.github\.io$/i;
var BUCKET = "menbu-photos";
var MAX_BYTES = 300*1024;  // 写真1枚の上限。ページ側で 720×900 のJPEGに描き直すので、ふつうは100〜200KB
var MAX_SIDE = 1000;
var EDIT_CAP = 20, REPORT_CAP = 3; // 1日に保存できる回数・知らせられる回数（同じLINEのアカウント）
var ANSWERS = 6, ANSWER_LEN = 40;
// トークンを受けるチャネル（menbu-ask と同じ：開発・審査・公開のミニアプリと、グループで使っている今の入口）
var CHANNELS = [Deno.env.get("LINE_CHANNEL_ID") ?? "2013339182"].concat((Deno.env.get("LINE_MINI_CHANNEL_IDS") ?? "2013339183,2013339184").split(","),[Deno.env.get("LINE_LOGIN_CHANNEL_ID") ?? "2013338562"]).map(function(x){ return x.trim(); }).filter(Boolean);

function cors(origin){
  return {"access-control-allow-origin":origin&&ORIGIN_RE.test(origin)?origin:"https://menbu-map.github.io","vary":"Origin","access-control-allow-headers":"authorization, x-client-info, apikey, content-type","access-control-allow-methods":"GET, POST, OPTIONS","content-type":"application/json; charset=utf-8","cache-control":"no-store"};
}
function reply(origin,code,obj){ return new Response(JSON.stringify(obj),{status:code,headers:cors(origin)}); }
function rest(path,init){
  init=init||{}; init.headers=Object.assign({apikey:SERVICE_KEY,Authorization:"Bearer "+SERVICE_KEY,"content-type":"application/json"},init.headers||{});
  return fetch(SUPABASE_URL+"/rest/v1/"+path,init);
}
async function rows(path){ var r=await rest(path); if(!r.ok){ throw new Error(path.split("?")[0]+" "+r.status); } return await r.json(); }
async function must(path,init){ var r=await rest(path,init); if(!r.ok){ throw new Error(path.split("?")[0]+" "+r.status+" "+(await r.text()).slice(0,200)); } return r; }
function clean(s,n){ return Array.from(String(s==null?"":s).replace(/[\u0000-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069<>]/g," ").trim()).slice(0,n).join(""); }
function jstToday(){ return new Date(Date.now()+9*3600*1000).toISOString().slice(0,10); }
// ここから3つは menbu-ask と同じもの（名前のそろえ方・同じLINEの名前のまとめ方・店の数え方）
function nameKey(s){ return String(s==null?"":s).normalize("NFKC").toLowerCase().replace(/[\s\u3000\u30fb\uff65]/g,""); }
function joinNames(groups){
  var parent={};
  function root(k){ while(parent[k]&&parent[k]!==k){ k=parent[k]; } return k; }
  groups.forEach(function(g){ var a=root(g[0]); parent[a]=a; g.slice(1).forEach(function(k){ var b=root(k); if(b!==a){ parent[b]=a; } }); });
  return root;
}
function shopCount(keys){
  var out=[], seen={};
  keys.slice().sort().forEach(function(k){
    if(!k||seen[k]){ return; } seen[k]=1;
    var t=/^p:(.+)@(-?\d+\.\d+),(-?\d+\.\d+)$/.exec(k); if(!t){ out.push({}); return; }
    var x={n:nameKey(t[1]),la:Number(t[2]),lo:Number(t[3])};
    if(!out.some(function(o){ return o.n===x.n&&Math.abs(o.la-x.la)<0.0031&&Math.abs(o.lo-x.lo)<0.0041; })){ out.push(x); }
  });
  return out.length;
}
// 「行った」の記録は受け口で30文字、LINEのつなぎ込みは20文字で切るので、長い名前は切った形でも比べる
function sameName(a,b){ return !!a&&!!b&&(nameKey(a)===nameKey(b)||nameKey(String(a).trim().slice(0,20))===nameKey(String(b).trim().slice(0,20))); }
async function hash24(s){
  var buf=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).slice(0,12).map(function(b){ return b.toString(16).padStart(2,"0"); }).join("");
}

// LINEのIDトークンを確かめる。トークンの中の宛先は、どのチャネルとして聞くかを選ぶ目印にだけ使い、正しいかはLINEが決める
async function lineUser(tok){
  tok=String(tok||""); if(!tok||tok.length>4096){ return null; }
  var aud=""; try{ aud=String(JSON.parse(atob(tok.split(".")[1].replace(/-/g,"+").replace(/_/g,"/"))).aud||""); }catch(e){ return null; }
  if(CHANNELS.indexOf(aud)<0){ return null; }
  var r=await fetch("https://api.line.me/oauth2/v2.1/verify",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({id_token:tok,client_id:aud}).toString()});
  if(!r.ok){ if(r.status>=500){ throw new Error("line "+r.status); } return null; }
  var sub=String(((await r.json())||{}).sub||"");
  return /^U[0-9a-f]{32}$/.test(sub)?await hash24("line|"+sub+"|"+SERVICE_KEY.slice(-16)):null;
}

// この名前のプロフィールを、このLINEのアカウントが変えてよいか。
// ・同じ名前のプロフィールがあれば、その持ち主だけ。
// ・なければ、その名前を先に使っていたLINEのアカウントのもの（最初に使った名前が一致する人を先に、同じなら先につないだ人）。
// ・入口が2つあり、同じ人でもLINEのIDが別になる。同じ名前で、同じスマホの番号を持つものは同じ人とみなす。
function owner(me,devs,name,links,profs){
  var mine=links.find(function(l){ return l.line_key===me; })||{line_key:me,devs:[],names:[],first_seen:"9999"};
  var own=(mine.devs||[]).concat(devs);
  function same(l){ return l.line_key===me||(l.devs||[]).some(function(d){ return own.indexOf(d)>=0; }); }
  function has(l){ return (l.names||[]).some(function(n){ return sameName(n,name); }); }
  function first(l){ return sameName((l.names||[])[0],name); }
  var k=nameKey(name), p=profs.find(function(x){ return x.name_key===k; });
  if(p){
    if(p.line_key===me){ return {ok:true,row:p}; }
    var l=links.find(function(x){ return x.line_key===p.line_key; });
    return l&&has(l)&&same(l)?{ok:true,row:p}:{ok:false};
  }
  var rivals=links.filter(function(l){ return l.line_key!==me&&has(l)&&!same(l); });
  var blocked=rivals.some(function(l){ return first(l)!==first(mine)?first(l):String(l.first_seen)<=String(mine.first_seen); });
  if(blocked){ return {ok:false}; }
  // 自分のプロフィールがほかの名前で残っていれば、それを今の名前に付け替える（1人に1つ）
  return {ok:true,row:profs.find(function(x){ return x.line_key===me; })||null};
}

// JPEGだけを受け、撮影場所などの付帯情報（APP1〜APP13・コメント）を落とす。大きさも確かめる
function cleanJpeg(data){
  var m=/^data:image\/jpeg;base64,([A-Za-z0-9+\/]+=*)$/.exec(String(data||"").slice(0,Math.ceil(MAX_BYTES*1.4)+40));
  if(!m){ return null; }
  var bin; try{ bin=atob(m[1]); }catch(e){ return null; }
  if(bin.length<200||bin.length>MAX_BYTES){ return null; }
  var b=new Uint8Array(bin.length), i; for(i=0;i<bin.length;i++){ b[i]=bin.charCodeAt(i); }
  if(b[0]!==0xFF||b[1]!==0xD8){ return null; }
  var keep=[b.subarray(0,2)], p=2, sized=false;
  while(p+4<=b.length){
    if(b[p]!==0xFF){ return null; }
    var t=b[p+1], len=(b[p+2]<<8)|b[p+3], end=p+2+len;
    if(t===0xFF){ p++; continue; }
    if(len<2||end>b.length){ return null; }
    if(t===0xDA){ // ここから先は絵そのもの。最後の印（EOI）より後ろに付いたものは捨てる
      if(!sized){ return null; }
      var z=b.length-1; while(z>end&&!(b[z-1]===0xFF&&b[z]===0xD9)){ z--; }
      if(z<=end){ return null; }
      keep.push(b.subarray(p,z+1));
      var n=keep.reduce(function(s,x){ return s+x.length; },0), out=new Uint8Array(n), o=0;
      keep.forEach(function(x){ out.set(x,o); o+=x.length; });
      return out;
    }
    if(t>=0xC0&&t<=0xCF&&t!==0xC4&&t!==0xC8&&t!==0xCC){
      var h=(b[p+5]<<8)|b[p+6], w=(b[p+7]<<8)|b[p+8];
      if(!h||!w||h>MAX_SIDE||w>MAX_SIDE){ return null; } sized=true;
    }
    if(!((t>=0xE1&&t<=0xED)||t===0xEF||t===0xFE)){ keep.push(b.subarray(p,end)); }
    p=end;
  }
  return null;
}
async function put(bytes){
  var path="profile/"+crypto.randomUUID()+".jpg";
  var r=await fetch(SUPABASE_URL+"/storage/v1/object/"+BUCKET+"/"+path,{method:"POST",headers:{apikey:SERVICE_KEY,Authorization:"Bearer "+SERVICE_KEY,"content-type":"image/jpeg","cache-control":"max-age=300"},body:bytes});
  if(!r.ok){ throw new Error("store "+r.status); }
  return path;
}
// 消すのに失敗しても、画面にはもう出ない。あとで消せるように記録だけ残す
async function drop(path){
  if(!path){ return; }
  try{ var r=await fetch(SUPABASE_URL+"/storage/v1/object/"+BUCKET+"/"+path,{method:"DELETE",headers:{apikey:SERVICE_KEY,Authorization:"Bearer "+SERVICE_KEY}}); if(!r.ok){ console.error("drop",path,r.status); } }catch(e){ console.error("drop",path); }
}
function photoUrl(path){ return path?SUPABASE_URL+"/storage/v1/object/public/"+BUCKET+"/"+path:""; }
var LINKS="menbu_line_links?select=line_key,devs,names,first_seen&order=first_seen.asc&limit=5000";
var PROFS="menbu_profiles?select=line_key,name_key,photo,answers,hidden,locked,updated_at,cleared_at,edit_day,edits&limit=5000";
async function roots(){ return joinNames((await rows(LINKS)).map(function(x){ return (x.names||[]).map(nameKey).filter(Boolean); }).filter(function(a){ return a.length>1; })); }
// ランキングの1人（LINEでつながった名前のまとまり）に出すプロフィール。その名前のものを先に選ぶ
function pickProf(profs,root,k){ var r=root(k); return profs.find(function(p){ return p.name_key===k; })||profs.find(function(p){ return root(p.name_key)===r; })||null; }

async function view(origin,name){
  var k=nameKey(name); if(!k){ return reply(origin,400,{error:"bad"}); }
  var got=await Promise.all([roots(),rows(PROFS),rows("menbu_points?source=eq.visit&select=name,ref&limit=10000"),rows("menbu_photos?select=name,shop_key,shop_name,url&order=id.desc&limit=5000")]);
  var root=got[0], r=root(k), is=function(x){ return root(nameKey(x.name))===r; };
  var shots=got[3].filter(is), visits=got[2].filter(is), p=pickProf(got[1],root,k), open=!!p&&!p.hidden;
  var own=SUPABASE_URL+"/storage/v1/object/public/"+BUCKET+"/";
  return reply(origin,200,{
    shops:shopCount(visits.map(function(x){ return x.ref; }).concat(shots.map(function(x){ return x.shop_key; }))),
    photos:shots.length,
    shots:shots.filter(function(x){ return String(x.url||"").indexOf(own)===0; }).slice(0,30).map(function(x){ return {url:x.url,shop:x.shop_name}; }),
    photo:open?photoUrl(p.photo):"", answers:open?p.answers:[], hidden:!!(p&&p.hidden)
  });
}
// ランキングの小さな写真。名前のまとまりごとではなく、プロフィールの名前だけを返す（ページがランキングの行と合わせる）
async function faces(origin){
  var m={}; (await rows(PROFS)).forEach(function(p){ if(p.photo&&!p.hidden){ m[p.name_key]=photoUrl(p.photo); } });
  return reply(origin,200,{faces:m});
}
async function save(origin,body){
  var name=clean(body.name,30); if(!nameKey(name)){ return reply(origin,400,{error:"name"}); }
  var me=await lineUser(body.idToken); if(!me){ return reply(origin,401,{error:"token"}); }
  var dev=/^[0-9a-f]{32}$/.test(String(body.dev||""))?await hash24("dev|"+body.dev+"|"+SERVICE_KEY.slice(-16)):null;
  var got=await Promise.all([rows(LINKS),rows(PROFS)]);
  var o=owner(me,dev?[dev]:[],name,got[0],got[1]); if(!o.ok){ return reply(origin,409,{error:"taken"}); }
  var row=o.row, today=jstToday(), edits=row&&row.edit_day===today?row.edits:0;
  if(row&&row.locked){ return reply(origin,403,{error:"locked"}); }
  if(edits>=EDIT_CAP){ return reply(origin,429,{error:"cap"}); }
  if(body.action==="delete"){
    if(row){ await must("menbu_profiles?line_key=eq."+row.line_key,{method:"PATCH",body:JSON.stringify({photo:null,answers:[],updated_at:new Date().toISOString(),edit_day:today,edits:edits+1})}); await drop(row.photo); }
    return reply(origin,200,{ok:true,photo:"",answers:[]});
  }
  var ans=(Array.isArray(body.answers)?body.answers:[]).slice(0,ANSWERS).map(function(x){ return clean(x,ANSWER_LEN); });
  // photo：なし＝今のまま／""＝外す／data:… ＝差し替え
  var path=row?row.photo:null, fresh=null;
  if(body.photo!==undefined){
    path=null;
    if(body.photo!==""){ var jpg=cleanJpeg(body.photo); if(!jpg){ return reply(origin,400,{error:"image"}); } fresh=path=await put(jpg); }
  }
  var v={name_key:nameKey(name).slice(0,60),photo:path,answers:ans,updated_at:new Date().toISOString(),edit_day:today,edits:edits+1};
  try{
    // LINEのつながりに、この名前とスマホの番号を足す（ランキングでも同じ人としてまとまる）
    await must("rpc/menbu_line_link",{method:"POST",body:JSON.stringify({p_key:me,p_dev:dev,p_name:name.slice(0,20)})});
    if(row){ await must("menbu_profiles?line_key=eq."+row.line_key,{method:"PATCH",body:JSON.stringify(v)}); }
    else{ await must("menbu_profiles",{method:"POST",body:JSON.stringify(Object.assign({line_key:me},v))}); }
  }catch(e){
    await drop(fresh);
    if(/ 409 /.test(String(e.message))){ return reply(origin,409,{error:"taken"}); } // 同じ名前がほぼ同時に作られた
    throw e;
  }
  if(row&&row.photo&&row.photo!==path){ await drop(row.photo); }
  var hid=!!(row&&row.hidden);
  return reply(origin,200,{ok:true,photo:hid?"":photoUrl(path),answers:hid?[]:ans,hidden:hid});
}
async function report(origin,body){
  var k=nameKey(clean(body.name,30)); if(!k){ return reply(origin,400,{error:"bad"}); }
  var me=await lineUser(body.idToken); if(!me){ return reply(origin,401,{error:"token"}); }
  var p=pickProf(await rows(PROFS),await roots(),k);
  if(!p||p.hidden||(!p.photo&&!p.answers.some(Boolean))){ return reply(origin,200,{ok:true,hidden:!!p}); }
  var day=new Date(Date.now()-24*3600*1000).toISOString();
  if((await rows("menbu_profiles?reported_by=eq."+me+"&reported_at=gte."+encodeURIComponent(day)+"&select=line_key")).length>=REPORT_CAP){ return reply(origin,429,{error:"cap"}); }
  var checked=!!p.cleared_at&&Date.parse(p.cleared_at)>=Date.parse(p.updated_at); // 運営が確かめたあと変わっていない
  await must("menbu_profiles?line_key=eq."+p.line_key,{method:"PATCH",body:JSON.stringify({hidden:!checked,reported_at:new Date().toISOString(),reported_by:me})});
  return reply(origin,200,{ok:true,hidden:!checked});
}

Deno.serve(async function(req){
  var origin=req.headers.get("origin");
  if(req.method==="OPTIONS"){ return new Response(null,{status:204,headers:cors(origin)}); }
  if(!origin||!ORIGIN_RE.test(origin)){ return reply(origin,403,{error:"origin"}); }
  try{
    if(req.method==="GET"){
      var sp=new URL(req.url).searchParams;
      if(sp.get("faces")){ return await faces(origin); }
      return await view(origin,clean(sp.get("name"),30));
    }
    if(req.method!=="POST"){ return reply(origin,405,{error:"method"}); }
    var body; try{ body=JSON.parse((await req.text()).slice(0,600000)); }catch(e){ return reply(origin,400,{error:"bad"}); }
    if(body&&(body.action==="save"||body.action==="delete")){ return await save(origin,body); }
    if(body&&body.action==="report"){ return await report(origin,body); }
    return reply(origin,400,{error:"bad"});
  }catch(e){ console.error("menbu-profile",String((e&&e.message)||e)); return reply(origin,502,{error:"upstream"}); }
});
